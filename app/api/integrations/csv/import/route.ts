import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ingestOperationalCsv } from "@/lib/integrations/csv/operations";

export const runtime = "nodejs";
export const maxDuration = 60;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Sign in to import operational data." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    const payload = await request.json().catch(() => null) as { assetId?: unknown } | null;
    const assetId = typeof payload?.assetId === "string" ? payload.assetId : "";
    if (!uuid.test(assetId)) {
      return NextResponse.json({ error: "A valid uploaded asset reference is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids")
      .eq("user_id", user.id)
      .maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("csv-data-screening")) {
      return NextResponse.json({ error: "An active RunAudit subscription is required for operational CSV import." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }

    const admin = createSupabaseAdminClient();
    const { data: asset, error: assetError } = await admin.from("customer_data_assets")
      .select("id,user_id,storage_path,original_filename,size_bytes,status,source_type")
      .eq("id", assetId)
      .eq("user_id", user.id)
      .eq("status", "ready")
      .maybeSingle();
    if (assetError) throw assetError;
    if (!asset || asset.source_type !== "csv_upload" || !asset.storage_path?.startsWith(user.id + "/")) {
      return NextResponse.json({ error: "The uploaded source file was not found for this account." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    const { data: file, error: downloadError } = await admin.storage.from("customer-data").download(asset.storage_path);
    if (downloadError || !file) {
      return NextResponse.json({ error: "The private source file could not be retrieved for processing." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const result = await ingestOperationalCsv({
      admin,
      userId: user.id,
      assetId: asset.id,
      fileName: asset.original_filename,
      csvText: await file.text(),
    });

    if (result.status === "unsupported_schema") {
      return NextResponse.json({
        ok: true,
        status: result.status,
        message: "The CSV screening report is ready, but this file does not match the supported RunAudit 5.0 operational-feed columns.",
        requiredColumns: result.requiredColumns,
        rowCount: result.rowCount,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (result.status === "quarantined") {
      return NextResponse.json({
        ok: false,
        status: result.status,
        error: result.reason,
        conflictingRecordIds: result.conflictingRecordIds || [],
        invalidRows: result.invalidRows || [],
        rowCount: result.rowCount,
      }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("RunAudit operational CSV import failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "The operational CSV import could not be completed. The screening report remains available." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
