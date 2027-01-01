type Observed = { observed_at?: string | null; source_version_id?: string | null };
export type OperationalDigitalTwin = {
  state: "awaiting_verified_source_data" | "partial_observed_state" | "source_backed_observed_state";
  freshness: "unknown" | "current" | "aging" | "stale";
  last_observed_at: string | null;
  observed_entities: number;
  evidenced_relationships: number;
  source_transactions: number;
  immutable_source_version_coverage_percent: number | null;
  relationship_source_coverage_percent: number | null;
  observed_entity_types: string[];
  generated_at: string;
  interpretation: string;
};
export function buildOperationalDigitalTwin(input: {
  entities: Array<Observed & { entity_type?: string }>;
  relationships: Observed[];
  sourceTransactions: Observed[];
  generatedAt?: string;
}): OperationalDigitalTwin {
  const generatedAt = input.generatedAt ? new Date(input.generatedAt) : new Date();
  if (!Number.isFinite(generatedAt.getTime())) throw new Error("A valid digital-twin generation time is required.");
  const observations = [
    ...input.entities.map((row) => row.observed_at),
    ...input.relationships.map((row) => row.observed_at),
    ...input.sourceTransactions.map((row) => row.observed_at),
  ].filter((value): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)));
  const lastObservedAt = observations.length
    ? observations.sort((a, b) => Date.parse(b) - Date.parse(a))[0]
    : null;
  const ageHours = lastObservedAt ? (generatedAt.getTime() - Date.parse(lastObservedAt)) / 3600000 : null;
  const freshness = ageHours === null ? "unknown" : ageHours <= 24 ? "current" : ageHours <= 168 ? "aging" : "stale";

  // Coverage spans every observed graph object, not only accounting transactions.
  // This allows a source-backed operational CSV graph to be represented accurately
  // without pretending that it contains financial transactions.
  const sourceBearingObservations = [...input.entities, ...input.relationships, ...input.sourceTransactions];
  const versionedSources = sourceBearingObservations.filter((row) =>
    typeof row.source_version_id === "string" && row.source_version_id.length > 0
  ).length;
  const sourcedRelationships = input.relationships.filter((row) =>
    typeof row.source_version_id === "string" && row.source_version_id.length > 0
  ).length;
  const sourceCoverage = sourceBearingObservations.length
    ? Math.round(versionedSources / sourceBearingObservations.length * 100)
    : null;
  const relationshipCoverage = input.relationships.length
    ? Math.round(sourcedRelationships / input.relationships.length * 100)
    : null;
  const hasAnyObservation = sourceBearingObservations.length > 0;
  const state = !hasAnyObservation
    ? "awaiting_verified_source_data"
    : sourceCoverage === 100
      ? "source_backed_observed_state"
      : "partial_observed_state";
  return {
    state,
    freshness,
    last_observed_at: lastObservedAt,
    observed_entities: input.entities.length,
    evidenced_relationships: input.relationships.length,
    source_transactions: input.sourceTransactions.length,
    immutable_source_version_coverage_percent: sourceCoverage,
    relationship_source_coverage_percent: relationshipCoverage,
    observed_entity_types: [...new Set(input.entities.map((row) => row.entity_type).filter((value): value is string => Boolean(value)))].sort(),
    generated_at: generatedAt.toISOString(),
    interpretation: "Time-stamped observed state only. Missing source data is unknown; this snapshot is not a complete representation of the organization and is not a forecast.",
  };
}
