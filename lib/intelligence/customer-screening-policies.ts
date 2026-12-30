export type CustomerScreeningPolicies = {
  missingValuePercent: number;
  duplicatePercent: number;
  statusExceptionPercent: number;
  staleRecordPercent: number;
  staleDays: number;\n  laborCostPerHour: number | null;\n  minutesPerException: number | null;\n  laborCostCurrency: string | null;\n};

export const DEFAULT_CUSTOMER_SCREENING_POLICIES: CustomerScreeningPolicies = {
  missingValuePercent: 5,
  duplicatePercent: 0,
  statusExceptionPercent: 5,
  staleRecordPercent: 20,
  staleDays: 90,\n  laborCostPerHour: null,\n  minutesPerException: null,\n  laborCostCurrency: null,\n};

export function validateCustomerScreeningPolicies(value: unknown): CustomerScreeningPolicies | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(DEFAULT_CUSTOMER_SCREENING_POLICIES) as (keyof CustomerScreeningPolicies)[];
  if (Object.keys(v).some((key) => !keys.includes(key as keyof CustomerScreeningPolicies))) return null;
  const result = { ...DEFAULT_CUSTOMER_SCREENING_POLICIES };
  for (const key of keys) {
    if (key === "laborCostCurrency") {
      const currency = v[key];
      if (currency === undefined || currency === null || currency === "") continue;
      if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return null;
      result[key] = currency;
      continue;
    }
    if (key === "laborCostPerHour" || key === "minutesPerException") {
      const number = v[key];
      if (number === undefined || number === null || number === "") continue;
      if (typeof number !== "number" || !Number.isFinite(number) || number <= 0 || number > 100000) return null;
      result[key] = number;
      continue;
    }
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
