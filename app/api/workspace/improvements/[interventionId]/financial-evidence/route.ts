import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AccountabilityError } from "@/lib/intelligence/recommendation-accountability";
import { recordFinancialEvidence, type FinancialEvidenceInput } from "@/lib/intelligence/evidence-ledger";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ interventionId: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to record financial evidence." }, { status: 401 });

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
    if (body.methodology !== undefined && (!body.methodology || typeof body.methodology !== "object" || Array.isArray(body.methodology))) {
      return NextResponse.json({ error: "Methodology must be a JSON object." }, { status: 400 });
    }

    const { interventionId } = await context.params;
    const result = await recordFinancialEvidence(createSupabaseAdminClient(), {
      userId: user.id,
      interventionId,
      evidenceKind: body.evidence_kind as FinancialEvidenceInput["evidenceKind"],
      amountMinorUnits: body.amount_minor_units as number,
      currency: String(body.currency || ""),
      periodStart: String(body.period_start || ""),
      periodEnd: String(body.period_end || ""),
      verificationStatus: body.verification_status as FinancialEvidenceInput["verificationStatus"],
      calculationVersion: String(body.calculation_version || ""),
      confidence: typeof body.confidence === "number" ? body.confidence : undefined,
      methodology: body.methodology as Record<string, unknown> | undefined,
      sourceVersionIds: body.source_version_ids as string[],
      idempotencyKey: request.headers.get("Idempotency-Key") || String(body.idempotency_key || ""),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AccountabilityError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("runaudit.improvement.financial_evidence_failed");
    return NextResponse.json({ error: "The financial evidence entry could not be recorded. Please retry." }, { status: 500 });
  }
}
