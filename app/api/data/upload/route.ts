import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { executeCsvAudit } from "@/lib/execute-csv-audit";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, validateCustomerScreeningPolicies } from "@/lib/intelligence/customer-screening-policies";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 10 * 1024 * 1024;
const VALID_PACKAGES = new Set(["core-ops-controls", "finance-data-governance", "enterprise-suite"]);
const safeName = (name: string) =>
  name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "upload.csv";

export async function POST(request: Request) {
  let storagePath: string | undefined;
  let assetId: string | undefined;
  let auditCompleted = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Sign in to upload your audit data." }, { status: 401 });
    }

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,package_id,workflow_ids")
      .eq("user_id", user.id)
      .maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.package_id || !VALID_PACKAGES.has(subscription.package_id) || !subscription.workflow_ids?.includes("csv-data-screening")) {
      return NextResponse.json({ error: "An active Run Audit subscription is required before uploading customer data." }, { status: 403 });
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a CSV file to upload." }, { status: 400 });
    if (file.size < 1 || file.size > MAX_BYTES) {
      return NextResponse.json({ error: "CSV files must be between 1 byte and 10 MB." }, { status: 413 });
    }
    if (!file.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json({ error: "This initial data-screening workflow accepts CSV exports only. Other formats and direct connectors are not enabled in this release." }, { status: 415 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const csvText = bytes.toString("utf8");
    const admin = createSupabaseAdminClient();
    const id = randomUUID();
    storagePath = `${user.id}/${id}-${safeName(file.name)}`;

    const { data: asset, error: assetError } = await admin.from("customer_data_assets").insert({
      id,
      user_id: user.id,
      storage_path: storagePath,
      original_filename: safeName(file.name),
      content_type: "text/csv",
      size_bytes: file.size,
      source_type: "csv_upload",
      status: "processing",
      processing_started_at: new Date().toISOString()
    }).select("id").single();
    if (assetError || !asset) throw assetError || new Error("Could not register the uploaded file.");
    assetId = asset.id;

    const { error: storageError } = await admin.storage.from("customer-data").upload(storagePath, bytes, {
      contentType: "text/csv",
      upsert: false
    });
    if (storageError) throw new Error("Unable to store the uploaded CSV securely.");

    const { data: policyRow } = await admin.from("customer_screening_policies").select("policy_values").eq("user_id", user.id).maybeSingle();
    const customerPolicies = validateCustomerScreeningPolicies(policyRow?.policy_values) || DEFAULT_CUSTOMER_SCREENING_POLICIES;
    const audit = await executeCsvAudit({
      admin,
      userId: user.id,
      assetId: asset.id,
      csvText,
      policies: customerPolicies,
      siteUrl: new URL(request.url).origin,
      customerOrganization: typeof user.user_metadata?.organization_name === "string"
        ? user.user_metadata.organization_name
        : typeof user.user_metadata?.company_name === "string"
          ? user.user_metadata.company_name
          : "Customer organization"
    });
    auditCompleted = true;
    const completedAt = new Date().toISOString();
    const nextOptimizationAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { error: scheduleError } = await admin.from("optimization_programs").upsert({
      user_id: user.id, status: "active", cadence_days: 7,
      last_run_at: completedAt, next_run_at: nextOptimizationAt, updated_at: completedAt
    }, { onConflict: "user_id" });
    if (scheduleError) {
      await admin.from("automation_events").insert({
        user_id: user.id, event_type: "optimization.schedule_failed",
        payload: { audit_run_id: audit.auditRunId, message: "Initial screening completed; scheduled optimization needs repair." }
      });
    }


    const { error: finalizeError } = await admin.from("customer_data_assets").update({
      status: "ready",
      processing_started_at: null
    }).eq("id", asset.id).eq("user_id", user.id).eq("status", "processing");

    return NextResponse.json({
      ok: true,
      assetId: asset.id,
      ...audit,
      assetFinalizationPending: Boolean(finalizeError),
      optimizationScheduled: !scheduleError,
      nextOptimizationAt: scheduleError ? null : nextOptimizationAt
    }, { status: finalizeError ? 202 : 200 });
  } catch (error) {
    console.error("Customer CSV upload failed", error instanceof Error ? error.message : "unknown error");
    if (auditCompleted) {
      return NextResponse.json({
        error: "Your audit report was created, but the source-file status needs reconciliation. Refresh your workspace or contact support."
      }, { status: 202 });
    }

    if (storagePath) {
      try {
        const admin = createSupabaseAdminClient();
        const { error: removeError } = await admin.storage.from("customer-data").remove([storagePath]);
        if (assetId) {
          if (!removeError) {
            const { error: deleteError } = await admin.from("customer_data_assets").delete().eq("id", assetId);
            if (deleteError) {
              await admin.from("customer_data_assets").update({ status: "failed", processing_started_at: null }).eq("id", assetId);
            }
          } else {
            await admin.from("customer_data_assets").update({ status: "failed", processing_started_at: null }).eq("id", assetId);
          }
        }
      } catch {
        if (assetId) {
          try {
            await createSupabaseAdminClient().from("customer_data_assets").update({ status: "failed", processing_started_at: null }).eq("id", assetId);
          } catch {
            // Keep the upload non-ready when cleanup cannot be confirmed.
          }
        }
      }
    }

    const message = error instanceof Error ? error.message : "";
    const isInvalidCsv = /CSV|no data rows|header|column|record size/i.test(message);
    return NextResponse.json({
      error: isInvalidCsv
        ? "The CSV could not be processed. Check its header row, column count, row count, and data formatting."
        : "The audit upload could not be processed. Please try again."
    }, { status: isInvalidCsv ? 422 : 500 });
  }
}
