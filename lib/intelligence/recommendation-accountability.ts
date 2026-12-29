import type { SupabaseClient } from "@supabase/supabase-js";

export const RECOMMENDATION_DISPOSITIONS = [
  "accepted", "rejected", "deferred", "not_attempted", "failed", "partial", "implemented", "verified",
] as const;
export type RecommendationDisposition = typeof RECOMMENDATION_DISPOSITIONS[number];

export class AccountabilityError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "AccountabilityError";
    this.status = status;
  }
}

export type RecommendationDispositionInput = {
  userId: string;
  recommendationId: string;
  disposition: RecommendationDisposition;
  idempotencyKey: string;
  plannedAction?: string;
  actualAction?: string;
  ticketId?: string;
  objectiveId?: string;
  actualResolutionMinutes?: number;
  sourceVersionIds?: string[];
  approvalConfirmed?: boolean;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function legacyRecommendationStatus(disposition: RecommendationDisposition) {
  switch (disposition) {
    case "accepted":
    case "failed":
    case "partial":
    case "implemented":
      return "in_progress";
    case "rejected":
      return "dismissed";
    case "deferred":
    case "not_attempted":
      return "open";
    case "verified":
      return "completed";
  }
}

export function interventionStatus(disposition: RecommendationDisposition) {
  switch (disposition) {
    case "accepted":
      return "planned";
    case "deferred":
    case "rejected":
    case "not_attempted":
      return "cancelled";
    case "failed":
    case "partial":
    case "implemented":
    case "verified":
      return "completed";
  }
}

export function validateRecommendationDispositionInput(
  input: RecommendationDispositionInput,
): string | null {
  if (!uuidPattern.test(input.userId) || !uuidPattern.test(input.recommendationId)) return "Invalid recommendation reference.";
  if (!RECOMMENDATION_DISPOSITIONS.includes(input.disposition)) return "Invalid recommendation disposition.";
  if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 || input.idempotencyKey.length > 140) {
    return "An idempotency key between 8 and 140 characters is required.";
  }
  if (input.ticketId && !uuidPattern.test(input.ticketId)) return "Invalid operational ticket reference.";
  if (input.objectiveId && !uuidPattern.test(input.objectiveId)) return "Invalid customer objective reference.";
  if (input.plannedAction !== undefined && (typeof input.plannedAction !== "string" || input.plannedAction.trim().length > 2000)) return "Planned action is too long.";
  if (input.actualAction !== undefined && (typeof input.actualAction !== "string" || input.actualAction.trim().length > 2000)) return "Actual action is too long.";
  if (input.actualResolutionMinutes !== undefined &&
      (!Number.isSafeInteger(input.actualResolutionMinutes) || input.actualResolutionMinutes < 0)) {
    return "Actual resolution minutes must be a non-negative integer.";
  }
  const ids = input.sourceVersionIds ?? [];
  if (!Array.isArray(ids) || ids.length > 25 || ids.some((id) => !uuidPattern.test(id))) return "Invalid source evidence references.";
  if (["implemented","verified"].includes(input.disposition) && input.approvalConfirmed !== true) {
    return "Explicit human approval is required before an intervention can be marked implemented or verified.";
  }
  if (["implemented","verified"].includes(input.disposition) && !input.actualAction?.trim()) {
    return "An actual action description is required before an intervention can be marked implemented or verified.";
  }
  if (input.disposition === "verified" && ids.length === 0) return "Verification requires at least one immutable source-evidence reference.";
  if (input.approvalConfirmed === true && !["implemented","verified"].includes(input.disposition)) {
    return "Approval confirmation is only valid for an implementation or verification decision.";
  }
  return null;
}

function sameEvent(existing: any, input: RecommendationDispositionInput, plannedAction: string, sourceIds: string[]) {
  const payload = existing?.payload || {};
  return existing?.event_type === input.disposition &&
    payload.disposition === input.disposition &&
    payload.planned_action === plannedAction &&
    (payload.actual_action ?? null) === (input.actualAction ?? null) &&
    (payload.ticket_id ?? null) === (input.ticketId ?? null) &&
    (payload.objective_id ?? null) === (input.objectiveId ?? null) &&
    (payload.actual_resolution_minutes ?? null) === (input.actualResolutionMinutes ?? null) &&
    JSON.stringify(payload.source_version_ids || []) === JSON.stringify(sourceIds) &&
    Boolean(payload.approval_confirmed) === Boolean(input.approvalConfirmed);
}

export async function recordRecommendationDisposition(
  admin: SupabaseClient,
  input: RecommendationDispositionInput,
) {
  const invalid = validateRecommendationDispositionInput(input);
  if (invalid) throw new AccountabilityError(invalid, 400);

  const sourceIds = [...new Set(input.sourceVersionIds ?? [])].sort();
  const [{ data: recommendation, error: recommendationError }] = await Promise.all([
    admin.from("audit_recommendations").select("id,audit_run_id,title,description,status")
      .eq("id", input.recommendationId).eq("user_id", input.userId).maybeSingle(),
  ]);
  if (recommendationError) throw new Error("Unable to load the tenant recommendation.");
  if (!recommendation) throw new AccountabilityError("Recommendation not found.", 404);

  if (input.ticketId) {
    const { data, error } = await admin.from("operational_tickets").select("id")
      .eq("id", input.ticketId).eq("user_id", input.userId).maybeSingle();
    if (error) throw new Error("Unable to verify the operational ticket.");
    if (!data) throw new AccountabilityError("Operational ticket not found for this account.", 404);
  }
  if (input.objectiveId) {
    const { data, error } = await admin.from("customer_objectives").select("id")
      .eq("id", input.objectiveId).eq("user_id", input.userId).maybeSingle();
    if (error) throw new Error("Unable to verify the customer objective.");
    if (!data) throw new AccountabilityError("Customer objective not found for this account.", 404);
  }
  if (sourceIds.length) {
    const { data, error } = await admin.from("integration_source_record_versions").select("id")
      .eq("user_id", input.userId).in("id", sourceIds);
    if (error) throw new Error("Unable to verify immutable source evidence.");
    if ((data || []).length !== sourceIds.length) throw new AccountabilityError("One or more source-evidence references do not belong to this account.", 400);
  }

  const plannedAction = input.plannedAction?.trim() || recommendation.description || recommendation.title;
  const interventionKey = `recommendation:${input.recommendationId}:${input.idempotencyKey}`;
  const payload = {
    disposition: input.disposition,
    planned_action: plannedAction,
    actual_action: input.actualAction?.trim() || null,
    ticket_id: input.ticketId || null,
    objective_id: input.objectiveId || null,
    actual_resolution_minutes: input.actualResolutionMinutes ?? null,
    source_version_ids: sourceIds,
    approval_confirmed: input.approvalConfirmed === true,
  };

  const { data: existingEvent, error: existingEventError } = await admin.from("recommendation_events")
    .select("id,event_type,payload")
    .eq("user_id", input.userId)
    .eq("recommendation_id", input.recommendationId)
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();
  if (existingEventError) throw new Error("Unable to check recommendation event idempotency.");
  if (existingEvent && !sameEvent(existingEvent, input, plannedAction, sourceIds)) {
    throw new AccountabilityError("This idempotency key was already used for a different disposition.", 409);
  }
  if (!existingEvent && ["completed", "dismissed"].includes(recommendation.status)) {
    throw new AccountabilityError("This recommendation is already closed. A separate, audited reopen decision is required before changing it.", 409);
  }

  let eventId = existingEvent?.id as string | undefined;
  if (!eventId) {
    const { data: createdEvent, error: eventError } = await admin.from("recommendation_events").insert({
      user_id: input.userId,
      recommendation_id: input.recommendationId,
      event_type: input.disposition,
      actor_type: "customer",
      actor_ref: input.userId,
      idempotency_key: input.idempotencyKey,
      payload,
    }).select("id").single();
    if (eventError?.code === "23505") {
      const { data: racedEvent, error: racedError } = await admin.from("recommendation_events")
        .select("id,event_type,payload")
        .eq("user_id", input.userId)
        .eq("recommendation_id", input.recommendationId)
        .eq("idempotency_key", input.idempotencyKey)
        .maybeSingle();
      if (racedError || !racedEvent || !sameEvent(racedEvent, input, plannedAction, sourceIds)) {
        throw new AccountabilityError("A conflicting recommendation disposition already exists.", 409);
      }
      eventId = racedEvent.id;
    } else if (eventError || !createdEvent) {
      throw new Error("Unable to record recommendation disposition.");
    } else {
      eventId = createdEvent.id;
    }
  }

  const approvedAt = input.approvalConfirmed === true ? new Date().toISOString() : null;
  const implementationAt = ["implemented","verified"].includes(input.disposition) ? approvedAt : null;
  const interventionValues = {
    user_id: input.userId,
    recommendation_id: input.recommendationId,
    ticket_id: input.ticketId || null,
    objective_id: input.objectiveId || null,
    status: interventionStatus(input.disposition),
    disposition: input.disposition,
    planned_action: plannedAction,
    actual_action: input.actualAction?.trim() || null,
    actual_resolution_minutes: input.actualResolutionMinutes ?? null,
    approval_required: true,
    approved_by_ref: approvedAt ? input.userId : null,
    approved_at: approvedAt,
    implemented_at: implementationAt,
    verified_at: input.disposition === "verified" ? approvedAt : null,
    idempotency_key: interventionKey,
    completed_at: ["rejected","deferred","not_attempted","failed","partial","implemented","verified"].includes(input.disposition)
      ? new Date().toISOString()
      : null,
  };
  const sameIntervention = (existing: any) =>
    existing.disposition === input.disposition &&
    existing.planned_action === plannedAction &&
    (existing.actual_action ?? null) === (interventionValues.actual_action ?? null) &&
    (existing.actual_resolution_minutes ?? null) === (interventionValues.actual_resolution_minutes ?? null) &&
    (existing.ticket_id ?? null) === (interventionValues.ticket_id ?? null) &&
    (existing.objective_id ?? null) === (interventionValues.objective_id ?? null) &&
    (existing.approved_by_ref ?? null) === (interventionValues.approved_by_ref ?? null) &&
    Boolean(existing.approved_at) === Boolean(interventionValues.approved_at) &&
    Boolean(existing.implemented_at) === Boolean(interventionValues.implemented_at) &&
    Boolean(existing.verified_at) === Boolean(interventionValues.verified_at);
  const { data: existingIntervention, error: existingInterventionError } = await admin.from("improvement_interventions")
    .select("id,disposition,planned_action,actual_action,actual_resolution_minutes,ticket_id,objective_id,approved_by_ref,approved_at,implemented_at,verified_at")
    .eq("user_id", input.userId).eq("idempotency_key", interventionKey).maybeSingle();
  if (existingInterventionError) throw new Error("Unable to check intervention idempotency.");
  if (existingIntervention && !sameIntervention(existingIntervention)) {
    throw new AccountabilityError("This idempotency key is already attached to a different intervention.", 409);
  }
  let interventionId = existingIntervention?.id as string | undefined;
  if (!interventionId) {
    const { data: createdIntervention, error: interventionError } = await admin.from("improvement_interventions")
      .insert(interventionValues).select("id").single();
    if (interventionError?.code === "23505") {
      const { data: racedIntervention, error: racedError } = await admin.from("improvement_interventions")
        .select("id,disposition,planned_action,actual_action,actual_resolution_minutes,ticket_id,objective_id,approved_by_ref,approved_at,implemented_at,verified_at")
        .eq("user_id", input.userId).eq("idempotency_key", interventionKey).maybeSingle();
      if (racedError || !racedIntervention || !sameIntervention(racedIntervention)) {
        throw new AccountabilityError("A conflicting improvement intervention already exists.", 409);
      }
      interventionId = racedIntervention.id;
    } else if (interventionError || !createdIntervention) {
      throw new Error("Unable to create improvement intervention.");
    } else {
      interventionId = createdIntervention.id;
    }
  }

  if (sourceIds.length) {
    const sourceRows = sourceIds.map((sourceVersionId) => ({
      user_id: input.userId,
      recommendation_event_id: eventId,
      source_version_id: sourceVersionId,
      source_role: "disposition_evidence",
    }));
    const { error: sourceError } = await admin.from("recommendation_event_sources").upsert(sourceRows, {
      onConflict: "user_id,recommendation_event_id,source_version_id,source_role",
      ignoreDuplicates: true,
    });
    if (sourceError) throw new Error("Unable to link immutable evidence to the recommendation event.");
  }

  const legacyStatus = legacyRecommendationStatus(input.disposition);
  const { error: statusError } = await admin.from("audit_recommendations").update({ status: legacyStatus })
    .eq("id", input.recommendationId).eq("user_id", input.userId);
  if (statusError) throw new Error("Unable to synchronize the legacy recommendation status.");

  const { error: automationEventError } = await admin.from("automation_events").insert({
    user_id: input.userId,
    event_type: "recommendation.disposition_recorded",
    payload: {
      recommendation_id: input.recommendationId,
      intervention_id: interventionId,
      disposition: input.disposition,
      idempotency_key: input.idempotencyKey,
    },
  });
  if (automationEventError) console.error("runaudit.improvement.disposition_event_write_failed");

  return {
    eventId,
    interventionId,
    disposition: input.disposition,
    recommendationStatus: legacyStatus,
    replayed: Boolean(existingEvent),
  };
}
