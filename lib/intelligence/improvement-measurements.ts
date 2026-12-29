import type { SupabaseClient } from "@supabase/supabase-js";
import { AccountabilityError } from "./recommendation-accountability.ts";

export const IMPROVEMENT_MEASUREMENT_TYPES = ["baseline","implementation","follow_up","recurrence","side_effect"] as const;
export const IMPROVEMENT_OUTCOMES = ["sustained","partially_sustained","reversed","inconclusive","not_applicable"] as const;

export type ImprovementMeasurementInput = {
  userId: string;
  interventionId: string;
  measurementType: typeof IMPROVEMENT_MEASUREMENT_TYPES[number];
  metricKey: string;
  periodStart: string;
  periodEnd: string;
  numericValue: number;
  unit: string;
  currency?: string;
  sampleSize?: number;
  confidenceLow?: number;
  confidenceHigh?: number;
  outcomeState: typeof IMPROVEMENT_OUTCOMES[number];
  method: string;
  sourceVersionIds: string[];
  financialEvidenceEntryId?: string;
  idempotencyKey: string;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(value: string): boolean {
  if (!date.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function validateImprovementMeasurement(input: ImprovementMeasurementInput): string | null {
  if (!uuid.test(input.userId) || !uuid.test(input.interventionId)) return "Invalid intervention reference.";
  if (!IMPROVEMENT_MEASUREMENT_TYPES.includes(input.measurementType)) return "Invalid measurement type.";
  if (!input.metricKey || input.metricKey.trim().length > 120) return "A metric key is required.";
  if (!isCalendarDate(input.periodStart) || !isCalendarDate(input.periodEnd) || input.periodEnd < input.periodStart) return "Invalid measurement period.";
  if (!Number.isFinite(input.numericValue)) return "Measurement value must be finite.";
  if (!input.unit || input.unit.trim().length > 40) return "A measurement unit is required.";
  if (input.currency !== undefined && !/^[A-Z]{3}$/.test(input.currency)) return "Currency must be a three-letter uppercase ISO code.";
  if (input.sampleSize !== undefined && (!Number.isSafeInteger(input.sampleSize) || input.sampleSize < 0)) return "Sample size must be a non-negative integer.";
  if (input.confidenceLow !== undefined && !Number.isFinite(input.confidenceLow)) return "Lower confidence bound must be finite.";
  if (input.confidenceHigh !== undefined && !Number.isFinite(input.confidenceHigh)) return "Upper confidence bound must be finite.";
  if (input.confidenceLow !== undefined && input.confidenceHigh !== undefined && input.confidenceLow > input.confidenceHigh) return "Confidence bounds are inverted.";
  if (!IMPROVEMENT_OUTCOMES.includes(input.outcomeState)) return "Invalid improvement outcome.";
  if (!input.method || input.method.trim().length > 1000) return "A measurement method is required.";
  if (!Array.isArray(input.sourceVersionIds) || input.sourceVersionIds.length > 25 || input.sourceVersionIds.some((id) => !uuid.test(id))) return "Invalid source-version references.";
  if (input.financialEvidenceEntryId && !uuid.test(input.financialEvidenceEntryId)) return "Invalid financial evidence entry reference.";
  if (input.outcomeState === "sustained" && !["follow_up","recurrence"].includes(input.measurementType)) return "Sustained outcomes require a follow-up or recurrence measurement.";
  if (["sustained","partially_sustained","reversed"].includes(input.outcomeState) && input.sourceVersionIds.length === 0) {
    return "Measured outcome claims require immutable source-version evidence.";
  }
  if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 || input.idempotencyKey.length > 140) return "An idempotency key between 8 and 140 characters is required.";
  return null;
}

function sameMeasurement(existing: any, input: ImprovementMeasurementInput, sourceIds: string[]) {
  const refs = Array.isArray(existing.evidence_refs) ? existing.evidence_refs : [];
  const storedSourceIds = refs.filter((item: any) => item?.type === "source_version").map((item: any) => item.id).sort();
  return existing.measurement_type === input.measurementType &&
    existing.metric_key === input.metricKey &&
    existing.period_start === input.periodStart &&
    existing.period_end === input.periodEnd &&
    Number(existing.numeric_value) === input.numericValue &&
    existing.unit === input.unit &&
    (existing.currency ?? null) === (input.currency ?? null) &&
    (existing.sample_size ?? null) === (input.sampleSize ?? null) &&
    (existing.confidence_low ?? null) === (input.confidenceLow ?? null) &&
    (existing.confidence_high ?? null) === (input.confidenceHigh ?? null) &&
    existing.outcome_state === input.outcomeState &&
    existing.method === input.method &&
    (existing.financial_evidence_entry_id ?? null) === (input.financialEvidenceEntryId ?? null) &&
    JSON.stringify(storedSourceIds) === JSON.stringify(sourceIds);
}

export async function recordImprovementMeasurement(admin: SupabaseClient, input: ImprovementMeasurementInput) {
  const invalid = validateImprovementMeasurement(input);
  if (invalid) throw new AccountabilityError(invalid, 400);
  const sourceIds = [...new Set(input.sourceVersionIds)].sort();

  const { data: intervention, error: interventionError } = await admin.from("improvement_interventions")
    .select("id,recommendation_id,status,disposition,completed_at")
    .eq("id", input.interventionId).eq("user_id", input.userId).maybeSingle();
  if (interventionError) throw new Error("Unable to load the improvement intervention.");
  if (!intervention) throw new AccountabilityError("Improvement intervention not found.", 404);
  if (["follow_up","recurrence","side_effect"].includes(input.measurementType) &&
      (intervention.status !== "completed" || !intervention.completed_at)) {
    throw new AccountabilityError("Follow-up, recurrence, and side-effect measurements require a completed intervention.", 409);
  }

  if (input.financialEvidenceEntryId) {
    const { data: evidence, error } = await admin.from("financial_evidence_entries")
      .select("id,intervention_id").eq("id", input.financialEvidenceEntryId).eq("user_id", input.userId).maybeSingle();
    if (error) throw new Error("Unable to verify the financial evidence entry.");
    if (!evidence || evidence.intervention_id !== intervention.id) {
      throw new AccountabilityError("Financial evidence entry does not belong to this intervention.", 400);
    }
  }
  if (sourceIds.length) {
    const { data, error } = await admin.from("integration_source_record_versions").select("id")
      .eq("user_id", input.userId).in("id", sourceIds);
    if (error) throw new Error("Unable to verify measurement source evidence.");
    if ((data || []).length !== sourceIds.length) throw new AccountabilityError("One or more measurement source versions do not belong to this account.", 400);
  }

  const { data: recommendation, error: recommendationError } = await admin.from("audit_recommendations")
    .select("id").eq("id", intervention.recommendation_id).eq("user_id", input.userId).maybeSingle();
  if (recommendationError) throw new Error("Unable to load the linked recommendation.");
  if (!recommendation) throw new AccountabilityError("Linked recommendation not found.", 404);

  const { data: existing, error: existingError } = await admin.from("improvement_measurements")
    .select("id,measurement_type,metric_key,period_start,period_end,numeric_value,unit,currency,sample_size,confidence_low,confidence_high,outcome_state,method,evidence_refs,financial_evidence_entry_id")
    .eq("user_id", input.userId).eq("idempotency_key", input.idempotencyKey).maybeSingle();
  if (existingError) throw new Error("Unable to check measurement idempotency.");
  if (existing && !sameMeasurement(existing, input, sourceIds)) {
    throw new AccountabilityError("This idempotency key was already used for a different measurement.", 409);
  }

  const evidenceRefs = sourceIds.map((id) => ({ type: "source_version", id }));
  let measurementId = existing?.id as string | undefined;
  if (!measurementId) {
    const { data: created, error } = await admin.from("improvement_measurements").insert({
      user_id: input.userId,
      intervention_id: intervention.id,
      financial_evidence_entry_id: input.financialEvidenceEntryId || null,
      measurement_type: input.measurementType,
      metric_key: input.metricKey,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      numeric_value: input.numericValue,
      unit: input.unit,
      currency: input.currency || null,
      sample_size: input.sampleSize ?? null,
      confidence_low: input.confidenceLow ?? null,
      confidence_high: input.confidenceHigh ?? null,
      outcome_state: input.outcomeState,
      method: input.method,
      evidence_refs: evidenceRefs,
      idempotency_key: input.idempotencyKey,
    }).select("id").single();
    if (error?.code === "23505") {
      const { data: raced, error: racedError } = await admin.from("improvement_measurements")
        .select("id,measurement_type,metric_key,period_start,period_end,numeric_value,unit,currency,sample_size,confidence_low,confidence_high,outcome_state,method,evidence_refs,financial_evidence_entry_id")
        .eq("user_id", input.userId).eq("idempotency_key", input.idempotencyKey).maybeSingle();
      if (racedError || !raced || !sameMeasurement(raced, input, sourceIds)) {
        throw new AccountabilityError("A conflicting improvement measurement already exists.", 409);
      }
      measurementId = raced.id;
    } else if (error || !created) {
      throw new Error("Unable to persist improvement measurement.");
    } else {
      measurementId = created.id;
    }
  }

  const eventKey = `measurement:${input.idempotencyKey}`;
  const eventPayload = {
    intervention_id: intervention.id,
    measurement_id: measurementId,
    measurement_type: input.measurementType,
    metric_key: input.metricKey,
    outcome_state: input.outcomeState,
    source_version_ids: sourceIds,
  };
  const { data: existingEvent, error: eventLookupError } = await admin.from("recommendation_events")
    .select("id,event_type,payload").eq("user_id", input.userId)
    .eq("recommendation_id", recommendation.id).eq("idempotency_key", eventKey).maybeSingle();
  if (eventLookupError) throw new Error("Unable to check measurement event history.");
  if (existingEvent && (existingEvent.event_type !== "measured" ||
      existingEvent.payload?.measurement_id !== measurementId ||
      JSON.stringify(existingEvent.payload?.source_version_ids || []) !== JSON.stringify(sourceIds))) {
    throw new AccountabilityError("A conflicting measurement event already exists.", 409);
  }
  let eventId = existingEvent?.id as string | undefined;
  if (!eventId) {
    const { data: event, error } = await admin.from("recommendation_events").insert({
      user_id: input.userId,
      recommendation_id: recommendation.id,
      event_type: "measured",
      actor_type: "customer",
      actor_ref: input.userId,
      idempotency_key: eventKey,
      payload: eventPayload,
    }).select("id").single();
    if (error?.code === "23505") {
      const { data: raced, error: racedError } = await admin.from("recommendation_events")
        .select("id,event_type,payload").eq("user_id", input.userId)
        .eq("recommendation_id", recommendation.id).eq("idempotency_key", eventKey).maybeSingle();
      if (racedError || !raced || raced.event_type !== "measured" || raced.payload?.measurement_id !== measurementId) {
        throw new AccountabilityError("A conflicting measurement event already exists.", 409);
      }
      eventId = raced.id;
    } else if (error || !event) {
      throw new Error("Unable to record measurement event.");
    } else {
      eventId = event.id;
    }
  }
  if (sourceIds.length) {
    const rows = sourceIds.map((sourceVersionId) => ({
      user_id: input.userId,
      recommendation_event_id: eventId,
      source_version_id: sourceVersionId,
      source_role: "measurement_evidence",
    }));
    const { error } = await admin.from("recommendation_event_sources").upsert(rows, {
      onConflict: "user_id,recommendation_event_id,source_version_id,source_role",
      ignoreDuplicates: true,
    });
    if (error) throw new Error("Unable to link measurement evidence to the recommendation event.");
  }

  return { measurementId, eventId, outcomeState: input.outcomeState, replayed: Boolean(existing) };
}
