import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeCsvWhitespace } from "@/lib/csv-normalize";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to normalize your CSV export." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("data-validation-cleansing")) {
      return NextResponse.json({ error: "An active Finance or Enterprise subscription is required for CSV normalization." }, { status: 403 });
    }

    const assetId = new URL(request.url).searchParams.get("assetId") || "";
    if (!/^[0-9a-f-]{36}$/i.test(assetId)) return NextResponse.json({ error: "A valid source file is required." }, { status: 400 });
    const { data: asset, error: assetError } = await supabase.from("customer_data_assets")
      .select("id,storage_path,original_filename,status")
      .eq("id", assetId).eq("user_id", user.id).maybeSingle();
    if (assetError) throw assetError;
    if (!asset || asset.status !== "ready" || !asset.storage_path.startsWith(user.id + "/")) {
      return NextResponse.json({ error: "The source file was not found in your workspace." }, { status: 404 });
    }

    const admin = createSupabaseAdminClient();
    const { data: file, error: downloadError } = await admin.storage.from("customer-data").download(asset.storage_path);
    if (downloadError || !file) throw new Error("The private source file could not be downloaded.");
    const normalized = normalizeCsvWhitespace(await file.text());
    const { error: eventError } = await admin.from("automation_events").insert({
      user_id: user.id,
      event_type: "data.normalization_exported",
      payload: {
        asset_id: asset.id,
        rows: normalized.rowCount,
        columns: normalized.columnCount,
        transformations: normalized.transformations
      }
    });
    if (eventError) console.error("runaudit.data.normalization_activity_write_failed");

    const filename = (asset.original_filename || "upload.csv").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.csv$/i, "");
    return new NextResponse(normalized.csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}-normalized.csv"`,
        "Cache-Control": "private, no-store",
        "X-RunAudit-Rows": String(normalized.rowCount),
        "X-RunAudit-Columns": String(normalized.columnCount)
      }
    });
  } catch {
    return NextResponse.json({ error: "The CSV could not be normalized. Check the file format and retry." }, { status: 422 });
  }
}
