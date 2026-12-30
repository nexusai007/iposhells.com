export type CustomerScreeningPolicies = {
  missingValuePercent: number;
  duplicatePercent: number;
  statusExceptionPercent: number;
  staleRecordPercent: number;
  staleDays: number;
};

export const DEFAULT_CUSTOMER_SCREENING_POLICIES: CustomerScreeningPolicies = {
  missingValuePercent: 5,
  duplicatePercent: 0,
  statusExceptionPercent: 5,
  staleRecordPercent: 20,
  staleDays: 90,
};

export function validateCustomerScreeningPolicies(value: unknown): CustomerScreeningPolicies | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(DEFAULT_CUSTOMER_SCREENING_POLICIES) as (keyof CustomerScreeningPolicies)[];
  if (Object.keys(v).some((key) => !keys.includes(key as keyof CustomerScreeningPolicies))) return null;
  const result = { ...DEFAULT_CUSTOMER_SCREENING_POLICIES };
  for (const key of keys) {
    if (v[key] === undefined) continue;
    const number = v[key];
    if (typeof number !== "number" || !Number.isFinite(number)) return null;
    if (key === "staleDays") {
      if (!Number.isInteger(number) || number < 1 || number > 3650) return null;
    } else if (number < 0 || number > 100) return null;
    result[key] = number;
  }
  return result;
}
