import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { executeCsvAudit } from "@/lib/execute-csv-audit";
import { generateExecutivePdf } from "@/lib/reports/pdf";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_BYTES = 10 * 1024 * 1024;
const safeName = (name: string) => name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "upload.csv";

export async function POST(request: Request) {
  let storagePath: string | undefined;
  let assetId: string | undefined;
  let reportPath: string | undefined;
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to upload your audit data." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active") {
      return NextResponse.json({ error: "An active paid subscription is required before uploading customer data." }, { status: 403 });
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a CSV file to upload." }, { status: 400 });
    if (file.size < 1 || file.size > MAX_BYTES) return NextResponse.json({ error: "CSV files must be between 1 byte and 10 MB." }, { status: 413 });
    if (!file.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json({ error: "For this initial release, upload a CSV export. Other formats and direct connectors are not enabled." }, { status: 415 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const csvText = bytes.toString("utf8");
    const admin = createSupabaseAdminClient();
    const id = randomUUID();
    storagePath = `${user.id}/${id}-${safeName(file.name)}`;
    const startedAt = new Date().toISOString();

    const { data: existingProgram, error: programLookupError } = await admin.from("optimization_programs")
      .select("id").eq("user_id", user.id).maybeSingle();
    if (programLookupError) throw new Error("Unable to register CSV processing recovery.");
    const recovery = existingProgram
      ? await admin.from("optimization_programs").update({ status: "active", next_run_at: startedAt, updated_at: startedAt }).eq("user_id", user.id)
      : await admin.from("optimization_programs").insert({ user_id: user.id, status: "active", cadence_days: 7, next_run_at: startedAt, updated_at: startedAt });
    if (recovery.error) throw new Error("Unable to register CSV processing recovery.");

    const { data: asset, error: assetError } = await admin.from("customer_data_assets").insert({
      id, user_id: user.id, storage_path: storagePath, original_filename: safeName(file.name),
      content_type: "text/csv", size_bytes: file.size, source_type: "csv_upload",
      status: "processing", processing_started_at: startedAt
    }).select("id").single();
    if (assetError || !asset) throw assetError || new Error("Could not register the uploaded file.");
    assetId = asset.id;

    const { error: storageError } = await admin.storage.from("customer-data")
      .upload(storagePath, bytes, { contentType: "text/csv", upsert: false });
    if (storageError) throw storageError;

    const audit = await executeCsvAudit({ admin, userId: user.id, assetId: asset.id, csvText, sourceType: "csv_upload" });
    const [{ data: findings, error: findingsError }, { data: recommendations, error: recommendationsError }] = await Promise.all([
      admin.from("audit_findings").select("severity,title,description").eq("audit_run_id", audit.auditRunId).eq("user_id", user.id).order("created_at", { ascending: true }),
      admin.from("audit_recommendations").select("priority,title,description,expected_outcome").eq("audit_run_id", audit.auditRunId).eq("user_id", user.id).order("created_at", { ascending: true })
    ]);
    if (findingsError || recommendationsError) throw new Error("Audit completed, but its report content could not be loaded.");

    const summary = audit.summary as Record<string, unknown>;
    const pdf = generateExecutivePdf({
      title: "Run Audit Executive Screening Report",
      subtitle: `CSV screening · ${audit.rowCount.toLocaleString()} rows · ${new Date().toISOString().slice(0, 10)}`,
      sections: [
        { heading: "Screening summary", lines: [
          `Rows reviewed: ${audit.rowCount}`,
          `Columns reviewed: ${String(summary.columns ?? "Not available")}`,
          `Missing cells: ${String(summary.missingCells ?? 0)}`,
          `Exact duplicate rows: ${String(summary.duplicateRows ?? 0)}`,
          `Findings generated: ${audit.findingsCount}`
        ]},
        { heading: "Findings", lines: (findings || []).map((f) => `[${f.severity}] ${f.title}: ${f.description}`) },
        { heading: "Recommendations", lines: (recommendations || []).map((r) => `[${r.priority}] ${r.title}: ${r.description} Expected outcome: ${r.expected_outcome}`) },
        { heading: "Scope and limitations", lines: [
          "This is a deterministic screening of the uploaded CSV only.",
          "Findings are signals for customer review and do not constitute assurance, compliance certification, legal advice, or verified financial savings.",
          "No external accounting or enterprise system was connected or modified."
        ]}
      ]
    });

    reportPath = `${user.id}/${audit.auditRunId}-${randomUUID()}.pdf`;
    const { error: reportUploadError } = await admin.storage.from("executive-reports")
      .upload(reportPath, pdf, { contentType: "application/pdf", upsert: false });
    if (reportUploadError) throw new Error("The audit completed, but the private PDF report could not be stored.");

    const { data: report, error: reportRowError } = await admin.from("executive_reports").insert({
      user_id: user.id, audit_run_id: audit.auditRunId, storage_path: reportPath,
      status: "ready", report_format: "application/pdf",
      metadata: { source_type: "csv_upload", row_count: audit.rowCount, findings_count: audit.findingsCount }
    }).select("id").single();
    if (reportRowError || !report) throw reportRowError || new Error("The private PDF report could not be registered.");

    await admin.from("customer_data_assets").update({ status: "ready", processing_started_at: null })
      .eq("id", asset.id).eq("user_id", user.id).eq("status", "processing");
    await admin.from("automation_events").insert({
      user_id: user.id, event_type: "report.generated",
      payload: { audit_run_id: audit.auditRunId, report_id: report.id, source_type: "csv_upload" }
    });

    return NextResponse.json({
      ok: true, assetId: asset.id, auditRunId: audit.auditRunId, reportId: report.id,
      reportUrl: `/api/reports/${report.id}`, rowCount: audit.rowCount,
      findingsCount: audit.findingsCount, summary: audit.summary,
      optimizationScheduled: audit.optimizationScheduled
    });
  } catch (error) {
    if (reportPath) {
      try { await createSupabaseAdminClient().storage.from("executive-reports").remove([reportPath]); } catch {}
    }
    if (storagePath) {
      try {
        const admin = createSupabaseAdminClient();
        await admin.storage.from("customer-data").remove([storagePath]);
        if (assetId) await admin.from("customer_data_assets").update({ status: "failed", processing_started_at: null }).eq("id", assetId);
      } catch {}
    }
    const message = error instanceof Error ? error.message : "";
    const invalidCsv = /CSV|no data rows|header|column/i.test(message);
    return NextResponse.json({
      error: invalidCsv ? "The CSV could not be processed. Check that it has a valid header row and at least one data row." : "The audit or private report could not be completed. Please retry or contact Run Audit support."
    }, { status: invalidCsv ? 422 : 500 });
  }
}
