import type { SupabaseClient } from "@supabase/supabase-js";
import { AccountabilityError } from "./recommendation-accountability.ts";

export const AUTOMATION_READINESS_RUBRIC = "runaudit-automation-readiness-v1";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AutomationReadinessInput = {
  userId: string;
  entityId: string;
  objectiveId?: string;
  repetitionScore: number;
  standardizationScore: number;
  dataQualityScore: number;
  riskScore: number;
  reversibilityScore: number;
  authorizationScore: number;
  expectedBenefitScore: number;
  sourceVersionIds: string[];
  idempotencyKey: string;
};

export function scoreAutomationReadiness(input: AutomationReadinessInput) {
  const scores = [
    input.repetitionScore, input.standardizationScore, input.dataQualityScore,
    input.riskScore, input.reversibilityScore, input.authorizationScore,
    input.expectedBenefitScore,
  ];
  if (scores.some((score) => !Number.isSafeInteger(score) || score < 0 || score > 100)) {
    throw new AccountabilityError("Readiness dimensions must be integer scores from 0 to 100.", 400);
  }
  const overallScore = Math.round(
    input.repetitionScore * 0.15 +
    input.standardizationScore * 0.20 +
    input.dataQualityScore * 0.20 +
    (100 - input.riskScore) * 0.15 +
    input.reversibilityScore * 0.10 +
    input.authorizationScore * 0.15 +
    input.expectedBenefitScore * 0.05
  );
  const sourceIds = [...new Set(input.sourceVersionIds ?? [])].sort();
  const blockers: string[] = [];
  if (!sourceIds.length) blockers.push("immutable_source_evidence_missing");
  if (input.dataQualityScore < 60) blockers.push("data_quality_below_minimum");
  if (input.riskScore >= 80) blockers.push("risk_above_safe_threshold");
  if (input.reversibilityScore < 50) blockers.push("reversibility_below_minimum");
  // A high score is never an authorization. This assessment records readiness
  // for human review only; an explicit, separately audited approval is required.
  blockers.push("human_authorization_required");
  const hardBlocker = blockers.some((item) => item !== "human_authorization_required");
  const readinessDecision = hardBlocker || overallScore < 55 ? "not_ready" : "human_review";
  return {
    overallScore,
    readinessDecision,
    authorizationGatePassed: false as const,
    blockers,
    sourceVersionIds: sourceIds,
    rubricVersion: AUTOMATION_READINESS_RUBRIC,
  };
}

function sameAssessment(existing: any, input: AutomationReadinessInput, scored: ReturnType<typeof scoreAutomationReadiness>) {
  const refs = Array.isArray(existing.evidence_refs) ? existing.evidence_refs : [];
  const ids = refs.filter((item: any) => item?.type === "source_version").map((item: any) => item.id).sort();
  return existing.entity_id === input.entityId &&
    (existing.objective_id ?? null) === (input.objectiveId ?? null) &&
    existing.repetition_score === input.repetitionScore &&
    existing.standardization_score === input.standardizationScore &&
    existing.data_quality_score === input.dataQualityScore &&
    existing.risk_score === input.riskScore &&
    existing.reversibility_score === input.reversibilityScore &&
    existing.authorization_score === input.authorizationScore &&
    existing.expected_benefit_score === input.expectedBenefitScore &&
    existing.overall_score === scored.overallScore &&
    existing.readiness_decision === scored.readinessDecision &&
    JSON.stringify(ids) === JSON.stringify(scored.sourceVersionIds);
}

export async function recordAutomationReadiness(admin: SupabaseClient, input: AutomationReadinessInput) {
  if (!uuid.test(input.userId) || !uuid.test(input.entityId) || (input.objectiveId && !uuid.test(input.objectiveId))) {
    throw new AccountabilityError("Invalid entity or objective reference.", 400);
  }
  if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 || input.idempotencyKey.length > 140) {
    throw new AccountabilityError("An idempotency key between 8 and 140 characters is required.", 400);
  }
  if (!Array.isArray(input.sourceVersionIds) || input.sourceVersionIds.length > 25 || input.sourceVersionIds.some((id) => !uuid.test(id))) {
    throw new AccountabilityError("Invalid source-version references.", 400);
  }
  const scored = scoreAutomationReadiness(input);

  const { data: entity, error: entityError } = await admin.from("operational_entities").select("id")
    .eq("id", input.entityId).eq("user_id", input.userId).maybeSingle();
  if (entityError) throw new Error("Unable to verify the operational entity.");
  if (!entity) throw new AccountabilityError("Operational entity not found for this account.", 404);
  if (input.objectiveId) {
    const { data: objective, error } = await admin.from("customer_objectives").select("id")
      .eq("id", input.objectiveId).eq("user_id", input.userId).maybeSingle();
    if (error) throw new Error("Unable to verify the customer objective.");
    if (!objective) throw new AccountabilityError("Customer objective not found for this account.", 404);
  }
  if (scored.sourceVersionIds.length) {
    const { data: versions, error } = await admin.from("integration_source_record_versions").select("id")
      .eq("user_id", input.userId).in("id", scored.sourceVersionIds);
    if (error) throw new Error("Unable to verify immutable readiness evidence.");
    if ((versions || []).length !== scored.sourceVersionIds.length) {
      throw new AccountabilityError("One or more source versions do not belong to this account.", 400);
    }
  }

  const { data: existing, error: existingError } = await admin.from("automation_readiness_assessments")
    .select("id,entity_id,objective_id,repetition_score,standardization_score,data_quality_score,risk_score,reversibility_score,authorization_score,expected_benefit_score,overall_score,readiness_decision,evidence_refs")
    .eq("user_id", input.userId).eq("idempotency_key", input.idempotencyKey).maybeSingle();
  if (existingError) throw new Error("Unable to check readiness assessment idempotency.");
  if (existing && !sameAssessment(existing, input, scored)) {
    throw new AccountabilityError("This idempotency key was already used for a different readiness assessment.", 409);
  }
  if (existing) return { assessmentId: existing.id, ...scored, replayed: true };

  const { data: created, error } = await admin.from("automation_readiness_assessments").insert({
    user_id: input.userId,
    entity_id: input.entityId,
    objective_id: input.objectiveId || null,
    repetition_score: input.repetitionScore,
    standardization_score: input.standardizationScore,
    data_quality_score: input.dataQualityScore,
    risk_score: input.riskScore,
    reversibility_score: input.reversibilityScore,
    authorization_score: input.authorizationScore,
    expected_benefit_score: input.expectedBenefitScore,
    overall_score: scored.overallScore,
    authorization_gate_passed: false,
    readiness_decision: scored.readinessDecision,
    blockers: scored.blockers,
    evidence_refs: scored.sourceVersionIds.map((id) => ({ type: "source_version", id })),
    rubric_version: scored.rubricVersion,
    idempotency_key: input.idempotencyKey,
  }).select("id").single();
  if (error?.code === "23505") {
    const { data: raced, error: racedError } = await admin.from("automation_readiness_assessments")
      .select("id,entity_id,objective_id,repetition_score,standardization_score,data_quality_score,risk_score,reversibility_score,authorization_score,expected_benefit_score,overall_score,readiness_decision,evidence_refs")
      .eq("user_id", input.userId).eq("idempotency_key", input.idempotencyKey).maybeSingle();
    if (racedError || !raced || !sameAssessment(raced, input, scored)) {
      throw new AccountabilityError("A conflicting readiness assessment already exists.", 409);
    }
    return { assessmentId: raced.id, ...scored, replayed: true };
  }
  if (error || !created) throw new Error("Unable to persist automation readiness assessment.");
  return { assessmentId: created.id, ...scored, replayed: false };
}
