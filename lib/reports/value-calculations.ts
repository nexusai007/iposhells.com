export type ApprovedLaborBaseline = {
  loaded_hourly_rate: number | string;
  average_review_minutes: number | string;
  eligible_review_percent: number | string;
  potential_avoidable_percent: number | string;
  currency: string;
};

function scaled(value: number | string, places: number): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value).trim());
  if (!match) throw new Error("Invalid decimal baseline value.");
  const sign = match[1] === "-" ? -1n : 1n;
  const fraction = match[3] || "";
  let result = BigInt(match[2]) * (10n ** BigInt(places)) + BigInt(fraction.slice(0, places).padEnd(places, "0") || "0");
  if (fraction.length > places && Number(fraction[places]) >= 5) result += 1n;
  return result * sign;
}

function roundDiv(numerator: bigint, denominator: bigint): bigint {
  return numerator < 0n
    ? -((-numerator + denominator / 2n) / denominator)
    : (numerator + denominator / 2n) / denominator;
}

export function formatHundredths(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

export function currencyMinorUnitScale(currency: string): bigint {
  try {
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return 10n ** BigInt(digits ?? 2);
  } catch {
    throw new Error("Unsupported ISO currency in labor baseline.");
  }
}

export function formatCurrencyMinorUnits(minorUnits: bigint | string, currency: string): string {
  const amount = BigInt(minorUnits);
  const scale = currencyMinorUnitScale(currency);
  const digits = scale.toString().length - 1;
  const major = Number(amount) / Number(scale);
  if (!Number.isFinite(major)) throw new Error("Currency amount is outside the supported display range.");
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(major);
}

export function calculateLaborOpportunity(unique: number, baseline: ApprovedLaborBaseline) {
  if (!Number.isSafeInteger(unique) || unique < 0) throw new Error("Unique flagged record count must be a non-negative safe integer.");
  const rate = scaled(baseline.loaded_hourly_rate, 4);
  const minutes = scaled(baseline.average_review_minutes, 2);
  const eligible = scaled(baseline.eligible_review_percent, 2);
  const avoidable = scaled(baseline.potential_avoidable_percent, 2);
  const currencyScale = currencyMinorUnitScale(baseline.currency);
  if (rate <= 0n || minutes <= 0n || eligible < 0n || eligible > 10000n || avoidable < 0n || avoidable > 10000n) {
    throw new Error("Approved labor baseline values are outside their valid ranges.");
  }
  const count = Number(roundDiv(BigInt(unique) * eligible, 10000n));
  const review = roundDiv(BigInt(count) * minutes, 60n);
  const potential = roundDiv(review * avoidable, 10000n);
  return {
    eligibleReviewCount: count,
    reviewHoursHundredths: review.toString(),
    potentialAvoidableHoursHundredths: potential.toString(),
    estimatedReviewCostMinorUnits: roundDiv(review * rate * currencyScale, 1000000n).toString(),
    potentialAvoidableValueMinorUnits: roundDiv(potential * rate * currencyScale, 1000000n).toString(),
    currency: baseline.currency,
    calculationVersion: "runaudit-value-v1"
  };
}

export function calculateMeasuredHoursReleased(baseline: number | string, actual: number | string): string {
  return (scaled(baseline, 2) - scaled(actual, 2)).toString();
}

export function calculateValueOfMeasuredTimeReleased(hoursHundredths: bigint | string, loadedHourlyRate: number | string, currency: string): string {
  const rate = scaled(loadedHourlyRate, 4);
  return roundDiv(BigInt(hoursHundredths) * rate * currencyMinorUnitScale(currency), 1000000n).toString();
}

export type FinancialEvidenceInput = {
  id: string;
  evidence_kind: string;
  amount_minor_units: number | string;
  currency: string;
  period_start: string;
  period_end: string;
  verification_status: string;
  supersedes_entry_id: string | null;
};

export type FinancialEvidenceSourceInput = {
  evidence_entry_id: string;
  source_version_id: string;
};

export function summarizeVerifiedRealizedSavings(entries: FinancialEvidenceInput[], sources: FinancialEvidenceSourceInput[]) {
  const supersededIds = new Set(entries.map((entry) => entry.supersedes_entry_id).filter((id): id is string => Boolean(id)));
  const eligible = entries.filter((entry) =>
    entry.evidence_kind === "realized_savings" &&
    entry.verification_status === "verified" &&
    !supersededIds.has(entry.id)
  );
  const sourcesByEntry = new Map<string, Set<string>>();
  const sourceUseCount = new Map<string, number>();
  for (const source of sources) {
    const ids = sourcesByEntry.get(source.evidence_entry_id) || new Set<string>();
    ids.add(source.source_version_id);
    sourcesByEntry.set(source.evidence_entry_id, ids);
  }
  for (const entry of eligible) {
    for (const sourceId of sourcesByEntry.get(entry.id) || []) {
      sourceUseCount.set(sourceId, (sourceUseCount.get(sourceId) || 0) + 1);
    }
  }
  const totals = new Map<string, { currency: string; periodStart: string; periodEnd: string; amount: bigint; sourceCount: number }>();
  for (const entry of eligible) {
    const sourceIds = [...(sourcesByEntry.get(entry.id) || [])];
    if (!sourceIds.length || sourceIds.some((id) => sourceUseCount.get(id) !== 1)) continue;
    const key = `${entry.currency}|${entry.period_start}|${entry.period_end}`;
    const current = totals.get(key);
    totals.set(key, {
      currency: entry.currency,
      periodStart: entry.period_start,
      periodEnd: entry.period_end,
      amount: (current?.amount || 0n) + BigInt(entry.amount_minor_units),
      sourceCount: (current?.sourceCount || 0) + sourceIds.length
    });
  }
  return [...totals.values()]
    .sort((a, b) => a.currency.localeCompare(b.currency) || a.periodStart.localeCompare(b.periodStart) || a.periodEnd.localeCompare(b.periodEnd))
    .map((item) => ({
      currency: item.currency,
      periodStart: item.periodStart,
      periodEnd: item.periodEnd,
      amountMinorUnits: item.amount.toString(),
      sourceCount: item.sourceCount,
      classification: item.amount > 0n ? "verified_benefit" : item.amount < 0n ? "verified_negative_outcome" : "verified_zero_outcome"
    }));
}

export type NetFinancialEvidenceInput = FinancialEvidenceInput & {
  methodology?: Record<string, unknown> | null;
};

export function summarizeVerifiedNetFinancialBenefit(
  entries: NetFinancialEvidenceInput[],
  sources: FinancialEvidenceSourceInput[]
) {
  const supersededIds = new Set(entries.map((entry) => entry.supersedes_entry_id).filter((id): id is string => Boolean(id)));
  const eligible = entries.filter((entry) => {
    if (entry.verification_status !== "verified" || supersededIds.has(entry.id)) return false;
    if (entry.evidence_kind === "realized_savings") return true;
    if (entry.evidence_kind !== "observed_cost") return false;
    const component = entry.methodology?.cost_component;
    return component === "incremental_cost" || component === "runaudit_fee";
  });
  const sourcesByEntry = new Map<string, Set<string>>();
  const sourceUseCount = new Map<string, number>();
  for (const source of sources) {
    const ids = sourcesByEntry.get(source.evidence_entry_id) || new Set<string>();
    ids.add(source.source_version_id);
    sourcesByEntry.set(source.evidence_entry_id, ids);
  }
  for (const entry of eligible) {
    for (const sourceId of sourcesByEntry.get(entry.id) || []) {
      sourceUseCount.set(sourceId, (sourceUseCount.get(sourceId) || 0) + 1);
    }
  }

  type PeriodTotal = {
    currency: string;
    periodStart: string;
    periodEnd: string;
    realizedSavings: bigint;
    incrementalCosts: bigint;
    runAuditFees: bigint;
    hasSavingsEvidence: boolean;
    hasIncrementalCostEvidence: boolean;
    hasRunAuditFeeEvidence: boolean;
    sourceCount: number;
  };
  const totals = new Map<string, PeriodTotal>();
  for (const entry of eligible) {
    const sourceIds = [...(sourcesByEntry.get(entry.id) || [])];
    if (!sourceIds.length || sourceIds.some((id) => sourceUseCount.get(id) !== 1)) continue;
    const key = `${entry.currency}|${entry.period_start}|${entry.period_end}`;
    const current = totals.get(key) || {
      currency: entry.currency,
      periodStart: entry.period_start,
      periodEnd: entry.period_end,
      realizedSavings: 0n,
      incrementalCosts: 0n,
      runAuditFees: 0n,
      hasSavingsEvidence: false,
      hasIncrementalCostEvidence: false,
      hasRunAuditFeeEvidence: false,
      sourceCount: 0
    };
    const amount = BigInt(entry.amount_minor_units);
    if (entry.evidence_kind === "realized_savings") {
      current.realizedSavings += amount;
      current.hasSavingsEvidence = true;
    } else if (entry.methodology?.cost_component === "incremental_cost" && amount > 0n) {
      current.incrementalCosts += amount;
      current.hasIncrementalCostEvidence = true;
    } else if (entry.methodology?.cost_component === "runaudit_fee" && amount > 0n) {
      current.runAuditFees += amount;
      current.hasRunAuditFeeEvidence = true;
    } else {
      continue;
    }
    current.sourceCount += sourceIds.length;
    totals.set(key, current);
  }

  return [...totals.values()]
    .filter((item) => item.hasSavingsEvidence && item.hasIncrementalCostEvidence && item.hasRunAuditFeeEvidence)
    .sort((a, b) => a.currency.localeCompare(b.currency) || a.periodStart.localeCompare(b.periodStart) || a.periodEnd.localeCompare(b.periodEnd))
    .map((item) => {
      const net = item.realizedSavings - item.incrementalCosts - item.runAuditFees;
      return {
        currency: item.currency,
        periodStart: item.periodStart,
        periodEnd: item.periodEnd,
        realizedSavingsMinorUnits: item.realizedSavings.toString(),
        incrementalCostsMinorUnits: item.incrementalCosts.toString(),
        runAuditFeesMinorUnits: item.runAuditFees.toString(),
        netBenefitMinorUnits: net.toString(),
        sourceCount: item.sourceCount,
        classification: net > 0n ? "verified_net_benefit" : net < 0n ? "verified_net_negative_outcome" : "verified_net_zero_outcome"
      };
    });
}
