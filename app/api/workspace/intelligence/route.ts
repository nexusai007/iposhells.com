import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view operational intelligence." }, { status: 401, headers: { "Cache-Control": "no-store" } });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    const workflows = subscription?.workflow_ids || [];
    if (subscription?.status !== "active" || (!workflows.includes("ticket-triage-routing") && !workflows.includes("multi-system-sync"))) {
      return NextResponse.json({ error: "An active subscription with eligible operational workflows is required." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }

    const admin = createSupabaseAdminClient();
    const [entities, relationships, objectives, events, interventions, ledger, measurements, readiness] = await Promise.all([
      admin.from("operational_entities").select("id,entity_type,provider,display_label,lifecycle_status,observed_at").eq("user_id", user.id).order("observed_at", { ascending: false }).limit(100),
      admin.from("operational_relationships").select("id,from_entity_id,to_entity_id,relationship_type,confidence,observed_at").eq("user_id", user.id).order("observed_at", { ascending: false }).limit(150),
      admin.from("customer_objectives").select("id,title,description,metric_key,target_value,unit,priority,status,origin,effective_from").eq("user_id", user.id).order("priority", { ascending: true }).limit(50),
      admin.from("recommendation_events").select("id,recommendation_id,event_type,actor_type,event_at").eq("user_id", user.id).order("event_at", { ascending: false }).limit(100),
      admin.from("improvement_interventions").select("id,recommendation_id,ticket_id,objective_id,intervention_type,status,disposition,planned_action,actual_action,approval_required,approved_at,implemented_at,verified_at,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(75),
      admin.from("financial_evidence_entries").select("id,intervention_id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,calculation_version,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      admin.from("improvement_measurements").select("id,intervention_id,financial_evidence_entry_id,measurement_type,metric_key,period_start,period_end,numeric_value,unit,currency,sample_size,outcome_state,method,measured_at").eq("user_id", user.id).order("measured_at", { ascending: false }).limit(100),
      admin.from("automation_readiness_assessments").select("id,entity_id,objective_id,overall_score,readiness_decision,blockers,rubric_version,assessed_at").eq("user_id", user.id).order("assessed_at", { ascending: false }).limit(50)
    ]);

    const results = [entities, relationships, objectives, events, interventions, ledger, measurements, readiness];
    if (results.some((result) => result.error)) {
      console.error("runaudit.workspace.intelligence_read_failed");
      return NextResponse.json({ error: "Operational intelligence records are not yet available. Verify the TEST schema and workspace permissions." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({
      generated_at: new Date().toISOString(),
      evidence_scope: "tenant-scoped source-backed records",
      graph: { entities: entities.data || [], relationships: relationships.data || [] },
      objectives: objectives.data || [],
      recommendation_events: events.data || [],
      interventions: interventions.data || [],
      financial_evidence: ledger.data || [],
      improvement_measurements: measurements.data || [],
      automation_readiness: readiness.data || []
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("runaudit.workspace.intelligence_failed");
    return NextResponse.json({ error: "Operational intelligence could not be loaded." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
