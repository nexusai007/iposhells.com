import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view improvement outcomes." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active") return NextResponse.json({ error: "An active subscription is required." }, { status: 403 });

    const [objectives, interventions, measurements, evidence] = await Promise.all([
      supabase.from("customer_objectives")
        .select("id,title,description,metric_key,target_value,unit,priority,status,origin,created_at")
        .eq("user_id", user.id).order("priority", { ascending: true }).limit(50),
      supabase.from("improvement_interventions")
        .select("id,recommendation_id,ticket_id,objective_id,intervention_type,status,planned_action,actual_action,approval_required,approved_at,started_at,implemented_at,completed_at,verified_at,created_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(50),
      supabase.from("improvement_measurements")
        .select("id,intervention_id,measurement_type,metric_key,period_start,period_end,numeric_value,unit,currency,sample_size,outcome_state,method,measured_at")
        .eq("user_id", user.id).order("measured_at", { ascending: false }).limit(100),
      supabase.from("financial_evidence_entries")
        .select("id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,confidence,created_at")
        .eq("user_id", user.id).eq("verification_status", "verified")
        .order("created_at", { ascending: false }).limit(100)
    ]);
    if (objectives.error || interventions.error || measurements.error || evidence.error) {
      throw new Error("Improvement records could not be loaded.");
    }

    const verifiedByCurrency = (evidence.data || []).reduce((acc, row) => {
      const key = row.currency;
      acc[key] = (acc[key] || 0) + Number(row.amount_minor_units || 0);
      return acc;
    }, {} as Record<string, number>);

    return NextResponse.json({
      objectives: objectives.data || [],
      interventions: interventions.data || [],
      measurements: measurements.data || [],
      verifiedFinancialEvidence: evidence.data || [],
      verifiedTotalsMinorUnits: verifiedByCurrency,
      generatedAt: new Date().toISOString()
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Improvement outcomes could not be loaded. Please refresh." }, { status: 500 });
  }
}
