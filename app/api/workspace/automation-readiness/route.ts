import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AccountabilityError } from "@/lib/intelligence/recommendation-accountability";
import { recordAutomationReadiness, type AutomationReadinessInput } from "@/lib/intelligence/automation-readiness";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to assess automation readiness." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("ticket-triage-routing")) {
      return NextResponse.json({ error: "An active subscription with Core Ops workflows is required." }, { status: 403 });
    }

    let parsed: unknown;
    try { parsed = await request.json(); } catch {
      return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    }
    const body = parsed as Record<string, unknown>;
    if (!Array.isArray(body.source_version_ids) || body.source_version_ids.some((id) => typeof id !== "string")) {
      return NextResponse.json({ error: "Source evidence references must be an array of IDs." }, { status: 400 });
    }
    const { entity_id, objective_id } = body;
    const result = await recordAutomationReadiness(createSupabaseAdminClient(), {
      userId: user.id,
      entityId: String(entity_id || ""),
      objectiveId: typeof objective_id === "string" ? objective_id : undefined,
      repetitionScore: body.repetition_score as number,
      standardizationScore: body.standardization_score as number,
      dataQualityScore: body.data_quality_score as number,
      riskScore: body.risk_score as number,
      reversibilityScore: body.reversibility_score as number,
      authorizationScore: body.authorization_score as number,
      expectedBenefitScore: body.expected_benefit_score as number,
      sourceVersionIds: body.source_version_ids as string[],
      idempotencyKey: request.headers.get("Idempotency-Key") || String(body.idempotency_key || ""),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AccountabilityError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("runaudit.improvement.automation_readiness_failed");
    return NextResponse.json({ error: "The automation readiness assessment could not be recorded. Please retry." }, { status: 500 });
  }
}
