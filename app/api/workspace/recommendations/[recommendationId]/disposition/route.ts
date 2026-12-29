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

    let parsed: unknown;
    try {
      parsed = await request.json();
    } catch {
      return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
    }
    const body = parsed as Record<string, unknown>;
    if (body.source_version_ids !== undefined &&
        (!Array.isArray(body.source_version_ids) || body.source_version_ids.some((id) => typeof id !== "string"))) {
      return NextResponse.json({ error: "Source evidence references must be an array of IDs." }, { status: 400 });
    }
    if (body.approval_confirmed !== undefined && typeof body.approval_confirmed !== "boolean") {
      return NextResponse.json({ error: "Approval confirmation must be a boolean." }, { status: 400 });
    }
    if (body.actual_resolution_minutes !== undefined && typeof body.actual_resolution_minutes !== "number") {
      return NextResponse.json({ error: "Actual resolution minutes must be a number." }, { status: 400 });
    }
    if (body.ticket_id !== undefined && typeof body.ticket_id !== "string") {
      return NextResponse.json({ error: "Ticket reference must be an ID." }, { status: 400 });
    }
    if (body.objective_id !== undefined && typeof body.objective_id !== "string") {
      return NextResponse.json({ error: "Objective reference must be an ID." }, { status: 400 });
    }
    if (body.planned_action !== undefined && typeof body.planned_action !== "string") {
      return NextResponse.json({ error: "Planned action must be text." }, { status: 400 });
    }
    if (body.actual_action !== undefined && typeof body.actual_action !== "string") {
      return NextResponse.json({ error: "Actual action must be text." }, { status: 400 });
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
      approvalConfirmed: body.approval_confirmed === true,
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
