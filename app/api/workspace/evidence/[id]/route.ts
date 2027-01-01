import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: "Evidence reference is invalid." }, { status: 400 });
    }
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to inspect financial evidence." }, { status: 401, headers: { "cache-control": "no-store" } });
    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active") return NextResponse.json({ error: "An active subscription is required." }, { status: 403, headers: { "cache-control": "no-store" } });

    const { data: entry, error: entryError } = await supabase.from("financial_evidence_entries")
      .select("id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,calculation_version,confidence,methodology,created_at,supersedes_entry_id")
      .eq("id", id).eq("user_id", user.id).maybeSingle();
    if (entryError) throw entryError;
    if (!entry) return NextResponse.json({ error: "Evidence was not found for this account." }, { status: 404, headers: { "cache-control": "no-store" } });

    const { data: sourceLinks, error: sourceError } = await supabase.from("financial_evidence_sources")
      .select("id,source_version_id,source_role,contribution_minor_units,created_at")
      .eq("user_id", user.id).eq("evidence_entry_id", id).limit(250);
    if (sourceError) throw sourceError;
    const sourceIds = (sourceLinks || []).map(row => row.source_version_id);
    const { data: versions, error: versionError } = sourceIds.length
      ? await supabase.from("integration_source_record_versions")
          .select("id,connection_id,entity_type,source_record_id,source_fingerprint,created_at")
          .eq("user_id", user.id).in("id", sourceIds).limit(250)
      : { data: [], error: null };
    if (versionError) throw versionError;
    const byId = new Map((versions || []).map(version => [version.id, version]));
    const sources = (sourceLinks || []).map(link => ({
      id: link.id,
      role: link.source_role,
      contributionMinorUnits: link.contribution_minor_units,
      sourceVersion: byId.get(link.source_version_id) || null
    }));
    const linked = sources.filter(source => source.sourceVersion).length;
    return NextResponse.json({
      evidence: entry,
      provenance: {
        sourceCount: sources.length,
        sourceVersionsResolved: linked,
        coverageState: sources.length === 0 ? "unavailable" : linked === sources.length ? "complete" : "partial",
        sources
      }
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("runaudit.financial_evidence_detail_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Financial evidence details are temporarily unavailable." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
