import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Evidence = { evidence_kind: string; amount_minor_units: number; currency: string; verification_status: string; created_at: string };
const moneyByCurrency = (rows: Evidence[]) => {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) || 0) + Number(row.amount_minor_units || 0));
  return [...totals.entries()].map(([currency, amountMinorUnits]) => ({ currency, amountMinorUnits }));
};

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view customer value." }, { status: 401, headers: { "cache-control": "no-store" } });
    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active") return NextResponse.json({ error: "An active subscription is required." }, { status: 403, headers: { "cache-control": "no-store" } });

    const [evidenceResult, connectionResult, runResult, interventionResult] = await Promise.all([
      supabase.from("financial_evidence_entries")
        .select("evidence_kind,amount_minor_units,currency,verification_status,created_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(500),
      supabase.from("integration_connections").select("id,provider,status,last_synced_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("audit_runs").select("id,status,started_at,completed_at")
        .eq("user_id", user.id).order("started_at", { ascending: false }).limit(100),
      supabase.from("improvement_interventions").select("id,status,disposition,planned_action,verified_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100)
    ]);
    if (evidenceResult.error || connectionResult.error || runResult.error || interventionResult.error) {
      return NextResponse.json({ error: "Customer value evidence is temporarily unavailable." }, { status: 503, headers: { "cache-control": "no-store" } });
    }
    const entries = (evidenceResult.data || []) as Evidence[];
    const verified = entries.filter(row => row.verification_status === "verified" && ["realized_savings","cost_avoidance"].includes(row.evidence_kind));
    const estimated = entries.filter(row => row.verification_status === "estimated" && ["realized_savings","cost_avoidance"].includes(row.evidence_kind));
    const connections = connectionResult.data || [];
    const completed = (runResult.data || []).filter(row => row.status === "completed");
    const openInterventions = (interventionResult.data || []).filter(row => !["completed","cancelled"].includes(row.status));
    const latestCompleted = completed[0] || null;
    const activeConnections = connections.filter(row => row.status === "connected" || row.status === "active");
    const nextAction = activeConnections.length === 0
      ? { key: "connect_data", label: "Connect business data", href: "/dashboard" }
      : completed.length === 0
        ? { key: "run_first_assessment", label: "Complete your first assessment", href: "/dashboard" }
        : openInterventions.length > 0
          ? { key: "review_improvements", label: "Review open improvement work", href: "/workspace" }
          : { key: "review_results", label: "Review your latest results", href: "/workspace" };

    return NextResponse.json({
      stage: completed.length === 0 ? "new" : completed.length === 1 ? "first_analysis" : (verified.length || openInterventions.length) ? "established" : "returning",
      coverage: {
        connectedSources: connections.length,
        activeConnections: activeConnections.length,
        completedAssessments: completed.length,
        latestAssessmentAt: latestCompleted?.completed_at || latestCompleted?.started_at || null,
        evidenceEntries: entries.length,
        openImprovementItems: openInterventions.length
      },
      verifiedFinancialBenefit: verified.length
        ? { state: "verified", totals: moneyByCurrency(verified), evidenceCount: verified.length }
        : { state: "unavailable", reason: "No financial evidence currently satisfies the verified-benefit policy." },
      estimatedOpportunity: estimated.length
        ? { state: "estimated", totals: moneyByCurrency(estimated), evidenceCount: estimated.length }
        : { state: "unavailable", reason: "No supported estimate is currently available." },
      nextAction,
      analyzedAt: new Date().toISOString()
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("runaudit.customer_value_summary_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Customer value summary is temporarily unavailable." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
