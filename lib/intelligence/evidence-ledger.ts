import type { SupabaseClient } from "@supabase/supabase-js";
import { AccountabilityError } from "./recommendation-accountability.ts";

export const FINANCIAL_EVIDENCE_KINDS = [
  "observed_cost","duplicate_exposure","realized_savings","cost_avoidance",
  "capacity_released","cash_flow_impact","risk_exposure","other",
] as const;
export const FINANCIAL_VERIFICATION_STATES = [
  "observed","calculated","estimated","verified","disputed","reversed",
] as const;

export type FinancialEvidenceInput = {
  userId: string;
  interventionId: string;
  evidenceKind: typeof FINANCIAL_EVIDENCE_KINDS[number];
  amountMinorUnits: number;
  currency: string;
  periodStart: string;
  periodEnd: string;
  verificationStatus: typeof FINANCIAL_VERIFICATION_STATES[number];
  calculationVersion: string;
  confidence?: number;
  methodology?: Record<string, unknown>;
  sourceVersionIds: string[];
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

export function validateFinancialEvidence(input: FinancialEvidenceInput): string | null {
  if (!uuid.test(input.userId) || !uuid.test(input.interventionId)) return "Invalid intervention reference.";
  if (!FINANCIAL_EVIDENCE_KINDS.includes(input.evidenceKind)) return "Invalid financial evidence category.";
  if (!Number.isSafeInteger(input.amountMinorUnits)) return "Amount must be a safe integer in minor currency units.";
  if (!/^[A-Z]{3}$/.test(input.currency)) return "Currency must be a three-letter uppercase ISO code.";
  if (!isCalendarDate(input.periodStart) || !isCalendarDate(input.periodEnd) || input.periodEnd < input.periodStart) return "Invalid evidence reporting period.";
  if (!FINANCIAL_VERIFICATION_STATES.includes(input.verificationStatus)) return "Invalid verification status.";
  if (!input.calculationVersion || input.calculationVersion.trim().length > 100) return "A calculation version is required.";
  if (input.confidence !== undefined && (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1)) return "Confidence must be between 0 and 1.";
  if (!Array.isArray(input.sourceVersionIds) || input.sourceVersionIds.length > 25 || input.sourceVersionIds.some((id) => !uuid.test(id))) return "Invalid source-version references.";
  if (input.verificationStatus === "verified" && input.sourceVersionIds.length === 0) return "Verified financial evidence requires immutable source-version references.";
  if (input.evidenceKind === "realized_savings" && input.verificationStatus !== "verified") return "Realized savings cannot be recorded as verified without source evidence.";
  if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 || input.idempotencyKey.length > 140) return "An idempotency key between 8 and 140 characters is required.";
  return null;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function sameEntry(existing: any, input: FinancialEvidenceInput, sourceIds: string[]) {
  const storedMethodology = existing.methodology || {};
  const storedSourceIds = Array.isArray(storedMethodology.source_version_ids) ? [...storedMethodology.source_version_ids].sort() : [];
  const { source_version_ids: _ignored, ...methodologyWithoutSources } = storedMethodology;
  return existing.evidence_kind === input.evidenceKind &&
    existing.amount_minor_units === input.amountMinorUnits &&
    existing.currency === input.currency &&
    existing.period_start === input.periodStart &&
    existing.period_end === input.periodEnd &&
    existing.verification_status === input.verificationStatus &&
    existing.calculation_version === input.calculationVersion &&
    (existing.confidence ?? null) === (input.confidence ?? null) &&
    stableJson(methodologyWithoutSources) === stableJson(input.methodology || {}) &&
    JSON.stringify(storedSourceIds) === JSON.stringify(sourceIds);
}

export async function recordFinancialEvidence(admin: SupabaseClient, input: FinancialEvidenceInput) {
  const invalid = validateFinancialEvidence(input);
  if (invalid) throw new AccountabilityError(invalid, 400);
  const sourceIds = [...new Set(input.sourceVersionIds)].sort();

  const { data: intervention, error: interventionError } = await admin.from("improvement_interventions")
    .select("id,recommendation_id,objective_id,status,disposition,actual_action")
    .eq("id", input.interventionId).eq("user_id", input.userId).maybeSingle();
  if (interventionError) throw new Error("Unable to load the improvement intervention.");
  if (!intervention) throw new AccountabilityError("Improvement intervention not found.", 404);
  if (input.verificationStatus === "verified" &&
      !["implemented","verified"].includes(intervention.disposition || "")) {
    throw new AccountabilityError("Verified financial outcomes require an implemented intervention.", 409);
  }

  const { data: recommendation, error: recommendationError } = await admin.from("audit_recommendations")
    .select("id,audit_run_id").eq("id", intervention.recommendation_id).eq("user_id", input.userId).maybeSingle();
  if (recommendationError) throw new Error("Unable to load the linked recommendation.");
  if (!recommendation) throw new AccountabilityError("Linked recommendation not found.", 404);

  let sourceVersions: Array<{ id: string; entity_type: string }> = [];
  if (sourceIds.length) {
    const { data, error } = await admin.from("integration_source_record_versions").select("id,entity_type")
      .eq("user_id", input.userId).in("id", sourceIds);
    if (error) throw new Error("Unable to verify financial source evidence.");
    sourceVersions = data || [];
    if (sourceVersions.length !== sourceIds.length) throw new AccountabilityError("One or more source versions do not belong to this account.", 400);
  }

  const { data: existing, error: existingError } = await admin.from("financial_evidence_entries")
    .select("id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,calculation_version,confidence,methodology")
    .eq("user_id", input.userId).eq("idempotency_key", input.idempotencyKey).maybeSingle();
  if (existingError) throw new Error("Unable to check financial evidence idempotency.");
  if (existing && !sameEntry(existing, input, sourceIds)) {
    throw new AccountabilityError("This idempotency key was already used for different financial evidence.", 409);
  }

  let entryId = existing?.id as string | undefined;
  if (!entryId) {
    const { data: created, error } = await admin.from("financial_evidence_entries").insert({
      user_id: input.userId,
      audit_run_id: recommendation.audit_run_id,
      recommendation_id: recommendation.id,
      intervention_id: intervention.id,
      objective_id: intervention.objective_id,
      evidence_kind: input.evidenceKind,
      amount_minor_units: input.amountMinorUnits,
      currency: input.currency,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      verification_status: input.verificationStatus,
      calculation_version: input.calculationVersion,
      confidence: input.confidence ?? null,
      methodology: { ...(input.methodology ?? {}), source_version_ids: sourceIds },
      idempotency_key: input.idempotencyKey,
    }).select("id").single();
    if (error?.code === "23505") {
      const { data: raced, error: racedError } = await admin.from("financial_evidence_entries")
        .select("id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,calculation_version,confidence,methodology")
        .eq("user_id", input.userId).eq("idempotency_key", input.idempotencyKey).maybeSingle();
      if (racedError || !raced || !sameEntry(raced, input, sourceIds)) {
        throw new AccountabilityError("A conflicting financial evidence entry already exists.", 409);
      }
      entryId = raced.id;
    } else if (error || !created) {
      throw new Error("Unable to create the financial evidence entry.");
    } else {
      entryId = created.id;
    }
  }

  if (sourceVersions.length) {
    const rows = sourceVersions.map((source) => ({
      user_id: input.userId,
      evidence_entry_id: entryId,
      source_version_id: source.id,
      source_role: source.entity_type.toLowerCase(),
    }));
    const { error } = await admin.from("financial_evidence_sources").upsert(rows, {
      onConflict: "user_id,evidence_entry_id,source_version_id,source_role",
      ignoreDuplicates: true,
    });
    if (error) throw new Error("Unable to link immutable source versions to the financial evidence entry.");
  }

  const eventKey = `financial-evidence:${input.idempotencyKey}`;
  const eventType = input.verificationStatus === "verified" ? "verified" : "measured";
  const eventPayload = {
    financial_evidence_entry_id: entryId,
    evidence_kind: input.evidenceKind,
    verification_status: input.verificationStatus,
    amount_minor_units: input.amountMinorUnits,
    currency: input.currency,
    source_version_ids: sourceIds,
  };
  const { data: existingEvent, error: eventLookupError } = await admin.from("recommendation_events")
    .select("id,event_type,payload")
    .eq("user_id", input.userId).eq("recommendation_id", recommendation.id).eq("idempotency_key", eventKey).maybeSingle();
  if (eventLookupError) throw new Error("Unable to check financial evidence event history.");
  if (existingEvent && (existingEvent.event_type !== eventType ||
      existingEvent.payload?.financial_evidence_entry_id !== entryId ||
      JSON.stringify(existingEvent.payload?.source_version_ids || []) !== JSON.stringify(sourceIds))) {
    throw new AccountabilityError("A conflicting financial evidence event already exists.", 409);
  }
  let eventId = existingEvent?.id as string | undefined;
  if (!eventId) {
    const { data: event, error } = await admin.from("recommendation_events").insert({
      user_id: input.userId,
      recommendation_id: recommendation.id,
      event_type: eventType,
      actor_type: "customer",
      actor_ref: input.userId,
      idempotency_key: eventKey,
      payload: eventPayload,
    }).select("id").single();
    if (error?.code === "23505") {
      const { data: raced, error: racedError } = await admin.from("recommendation_events")
        .select("id,event_type,payload").eq("user_id", input.userId)
        .eq("recommendation_id", recommendation.id).eq("idempotency_key", eventKey).maybeSingle();
      if (racedError || !raced || raced.event_type !== eventType ||
          raced.payload?.financial_evidence_entry_id !== entryId ||
          JSON.stringify(raced.payload?.source_version_ids || []) !== JSON.stringify(sourceIds)) {
        throw new AccountabilityError("A conflicting financial evidence event already exists.", 409);
      }
      eventId = raced.id;
    } else if (error || !event) {
      throw new Error("Unable to record the financial evidence event.");
    } else {
      eventId = event.id;
    }
  }

  if (sourceIds.length) {
    const rows = sourceIds.map((sourceVersionId) => ({
      user_id: input.userId,
      recommendation_event_id: eventId,
      source_version_id: sourceVersionId,
      source_role: "financial_evidence",
    }));
    const { error } = await admin.from("recommendation_event_sources").upsert(rows, {
      onConflict: "user_id,recommendation_event_id,source_version_id,source_role",
      ignoreDuplicates: true,
    });
    if (error) throw new Error("Unable to attach financial evidence sources to the recommendation event.");
  }

  if (input.verificationStatus === "verified") {
    const now = new Date().toISOString();
    const { error: interventionUpdateError } = await admin.from("improvement_interventions")
      .update({ disposition: "verified", status: "completed", verified_at: now, completed_at: now })
      .eq("id", intervention.id).eq("user_id", input.userId);
    if (interventionUpdateError) throw new Error("Unable to mark the intervention as verified.");
    const { error: recommendationUpdateError } = await admin.from("audit_recommendations")
      .update({ status: "completed" }).eq("id", recommendation.id).eq("user_id", input.userId);
    if (recommendationUpdateError) throw new Error("Unable to complete the verified recommendation.");
  }

  return { evidenceEntryId: entryId, eventId, verificationStatus: input.verificationStatus, replayed: Boolean(existing) };
}
