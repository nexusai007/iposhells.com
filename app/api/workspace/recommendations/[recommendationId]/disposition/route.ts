import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  AccountabilityError,
  recordRecommendationDisposition,
  type RecommendationDisposition,
} from "@/lib/intelligence/recommendation-accountability";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ recommendationId: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Sign in to record a recommendation decision." }, { status: 401 });
    }

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("ticket-triage-routing")) {
      return NextResponse.json({ error: "An active subscription with Core Ops workflows is required." }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
    }

    const { recommendationId } = await context.params;
    const result = await recordRecommendationDisposition(createSupabaseAdminClient(), {
      userId: user.id,
      recommendationId,
      disposition: body.disposition as RecommendationDisposition,
      idempotencyKey: request.headers.get("Idempotency-Key") || String(body.idempotency_key || ""),
      plannedAction: typeof body.planned_action === "string" ? body.planned_action : undefined,
      actualAction: typeof body.actual_action === "string" ? body.actual_action : undefined,
      ticketId: typeof body.ticket_id === "string" ? body.ticket_id : undefined,
      objectiveId: typeof body.objective_id === "string" ? body.objective_id : undefined,
      actualResolutionMinutes: typeof body.actual_resolution_minutes === "number" ? body.actual_resolution_minutes : undefined,
      sourceVersionIds: Array.isArray(body.source_version_ids) ? body.source_version_ids.filter((id): id is string => typeof id === "string") : [],
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AccountabilityError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("runaudit.improvement.recommendation_disposition_failed");
    return NextResponse.json({ error: "The recommendation decision could not be recorded. Please retry." }, { status: 500 });
  }
}
