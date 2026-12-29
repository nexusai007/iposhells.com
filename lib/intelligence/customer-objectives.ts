export type CustomerObjectiveDraft = {
  objectiveKey: string;
  title: string;
  description?: string | null;
  metricKey?: string | null;
  targetValue?: number | null;
  unit?: string | null;
  priority?: number;
  hardConstraints?: Record<string, unknown>;
};

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return "{" + Object.keys(object).sort().map((key) => JSON.stringify(key) + ":" + stableJson(object[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export function validateCustomerObjectiveDraft(input: CustomerObjectiveDraft): string | null {
  const key = input.objectiveKey.trim();
  if (key.length < 1 || key.length > 100 || !/^[a-z0-9][a-z0-9._:-]*$/.test(key)) {
    return "Objective key must be 1–100 lowercase letters, numbers, dots, underscores, colons or hyphens.";
  }
  const title = input.title.trim();
  if (!title || title.length > 240) return "Objective title is required and must be 240 characters or fewer.";
  if ((input.description ?? "").length > 2000) return "Objective description must be 2,000 characters or fewer.";
  const hasMetricKey = Boolean(input.metricKey?.trim());
  const hasTarget = input.targetValue !== undefined && input.targetValue !== null;
  const hasUnit = Boolean(input.unit?.trim());
  if (hasMetricKey !== hasTarget || hasMetricKey !== hasUnit) {
    return "Metric key, target value and unit must be provided together.";
  }
  if (hasMetricKey && (!/^[a-z][a-z0-9_]{1,79}$/.test(input.metricKey!.trim()))) {
    return "Metric key must be a lowercase identifier.";
  }
  if (hasTarget && (!Number.isFinite(input.targetValue) || Math.abs(input.targetValue as number) > 1e12)) {
    return "Objective target must be a finite number within the supported range.";
  }
  if (hasUnit && (input.unit!.trim().length > 32 || !/^[a-zA-Z0-9%/ ._-]+$/.test(input.unit!.trim()))) {
    return "Objective unit contains unsupported characters or is too long.";
  }
  const priority = input.priority ?? 3;
  if (!Number.isInteger(priority) || priority < 1 || priority > 5) return "Objective priority must be an integer from 1 to 5.";
  const constraints = input.hardConstraints ?? {};
  if (!constraints || typeof constraints !== "object" || Array.isArray(constraints)) return "Hard constraints must be a JSON object.";
  if (stableJson(constraints).length > 4096) return "Hard constraints must be 4,096 characters or fewer.";
  return null;
}

export function sameCustomerObjective(existing: Record<string, unknown>, input: CustomerObjectiveDraft): boolean {
  return existing.objective_key === input.objectiveKey.trim() &&
    existing.title === input.title.trim() &&
    (existing.description ?? null) === (input.description?.trim() || null) &&
    (existing.metric_key ?? null) === (input.metricKey?.trim() || null) &&
    (existing.target_value === null || existing.target_value === undefined ? null : Number(existing.target_value)) ===
      (input.targetValue === undefined || input.targetValue === null ? null : input.targetValue) &&
    (existing.unit ?? null) === (input.unit?.trim() || null) &&
    Number(existing.priority ?? 3) === (input.priority ?? 3) &&
    stableJson(existing.hard_constraints ?? {}) === stableJson(input.hardConstraints ?? {});
}
