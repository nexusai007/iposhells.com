import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sameCustomerObjective, validateCustomerObjectiveDraft, type CustomerObjectiveDraft } from "@/lib/intelligence/customer-objectives";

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
        .select("id,objective_key,objective_version,title,description,metric_key,target_value,unit,priority,hard_constraints,status,origin,effective_from,effective_to,created_at,updated_at")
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



    return NextResponse.json({
      objectives: objectives.data || [],
      interventions: interventions.data || [],
      measurements: measurements.data || [],
      verifiedFinancialEvidence: evidence.data || [],
      generatedAt: new Date().toISOString()
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Improvement outcomes could not be loaded. Please refresh." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to create an improvement objective." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    const workflows = subscription?.workflow_ids || [];
    if (subscription?.status !== "active" || (!workflows.includes("ticket-triage-routing") && !workflows.includes("multi-system-sync"))) {
      return NextResponse.json({ error: "An active subscription with eligible operational workflows is required." }, { status: 403 });
    }

    let parsed: unknown;
    try { parsed = await request.json(); } catch {
      return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    }
    const body = parsed as Record<string, unknown>;
    if (body.hard_constraints !== undefined &&
        (!body.hard_constraints || typeof body.hard_constraints !== "object" || Array.isArray(body.hard_constraints))) {
      return NextResponse.json({ error: "Hard constraints must be a JSON object." }, { status: 400 });
    }
    const draft: CustomerObjectiveDraft = {
      objectiveKey: typeof body.objective_key === "string" ? body.objective_key.trim().toLowerCase() : "",
      title: typeof body.title === "string" ? body.title : "",
      description: typeof body.description === "string" ? body.description : null,
      metricKey: typeof body.metric_key === "string" ? body.metric_key : null,
      targetValue: typeof body.target_value === "number" ? body.target_value : body.target_value === null ? null : undefined,
      unit: typeof body.unit === "string" ? body.unit : null,
      priority: typeof body.priority === "number" ? body.priority : 3,
      hardConstraints: body.hard_constraints as Record<string, unknown> | undefined,
    };
    const validationError = validateCustomerObjectiveDraft(draft);
    if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

    const admin = createSupabaseAdminClient();
    const { data: existing, error: existingError } = await admin.from("customer_objectives")
      .select("id,user_id,objective_key,objective_version,title,description,metric_key,target_value,unit,priority,hard_constraints,status,origin,effective_from,effective_to,created_at,updated_at")
      .eq("user_id", user.id)
      .eq("objective_key", draft.objectiveKey)
      .eq("objective_version", 1)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      if (sameCustomerObjective(existing, draft)) {
        return NextResponse.json({ objective: existing, idempotent: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({ error: "This objective key already exists with different content. Use a new key for a distinct objective." }, { status: 409 });
    }

    const values = {
      user_id: user.id,
      objective_key: draft.objectiveKey,
      objective_version: 1,
      title: draft.title.trim(),
      description: draft.description?.trim() || null,
      metric_key: draft.metricKey?.trim() || null,
      target_value: draft.targetValue ?? null,
      unit: draft.unit?.trim() || null,
      priority: draft.priority ?? 3,
      hard_constraints: draft.hardConstraints ?? {},
      status: "active",
      origin: "customer_stated",
      effective_from: new Date().toISOString(),
      effective_to: null,
    };
    const { data: created, error: createError } = await admin.from("customer_objectives")
      .insert(values)
      .select("id,user_id,objective_key,objective_version,title,description,metric_key,target_value,unit,priority,hard_constraints,status,origin,effective_from,effective_to,created_at,updated_at")
      .single();
    if (!createError && created) {
      return NextResponse.json({ objective: created, idempotent: false }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
    if (createError?.code === "23505") {
      const { data: raced, error: racedError } = await admin.from("customer_objectives")
        .select("id,user_id,objective_key,objective_version,title,description,metric_key,target_value,unit,priority,hard_constraints,status,origin,effective_from,effective_to,created_at,updated_at")
        .eq("user_id", user.id).eq("objective_key", draft.objectiveKey).eq("objective_version", 1).maybeSingle();
      if (!racedError && raced && sameCustomerObjective(raced, draft)) {
        return NextResponse.json({ objective: raced, idempotent: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({ error: "This objective key already exists with different content." }, { status: 409 });
    }
    if (createError) throw createError;
    throw new Error("Objective creation did not return a row.");
  } catch {
    console.error("runaudit.improvement.objective_create_failed");
    return NextResponse.json({ error: "The improvement objective could not be created. Please retry." }, { status: 500 });
  }
}

