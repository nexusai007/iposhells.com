import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AccountabilityError } from "@/lib/intelligence/recommendation-accountability";
import { recordImprovementMeasurement, type ImprovementMeasurementInput } from "@/lib/intelligence/improvement-measurements";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ interventionId: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to record an improvement measurement." }, { status: 401 });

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
    const { interventionId } = await context.params;
    const result = await recordImprovementMeasurement(createSupabaseAdminClient(), {
      userId: user.id,
      interventionId,
      measurementType: body.measurement_type as ImprovementMeasurementInput["measurementType"],
      metricKey: String(body.metric_key || ""),
      periodStart: String(body.period_start || ""),
      periodEnd: String(body.period_end || ""),
      numericValue: body.numeric_value as number,
      unit: String(body.unit || ""),
      currency: typeof body.currency === "string" ? body.currency : undefined,
      sampleSize: typeof body.sample_size === "number" ? body.sample_size : undefined,
      confidenceLow: typeof body.confidence_low === "number" ? body.confidence_low : undefined,
      confidenceHigh: typeof body.confidence_high === "number" ? body.confidence_high : undefined,
      outcomeState: body.outcome_state as ImprovementMeasurementInput["outcomeState"],
      method: String(body.method || ""),
      sourceVersionIds: body.source_version_ids as string[],
      financialEvidenceEntryId: typeof body.financial_evidence_entry_id === "string" ? body.financial_evidence_entry_id : undefined,
      idempotencyKey: request.headers.get("Idempotency-Key") || String(body.idempotency_key || ""),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AccountabilityError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("runaudit.improvement.measurement_failed");
    return NextResponse.json({ error: "The improvement measurement could not be recorded. Please retry." }, { status: 500 });
  }
}
