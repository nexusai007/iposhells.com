import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateLaborOpportunity,
  calculateMeasuredHoursReleased,
  calculateValueOfMeasuredTimeReleased,
  formatCurrencyMinorUnits,
  formatHundredths,
  summarizeVerifiedNetFinancialBenefit,
  summarizeVerifiedRealizedSavings
} from "../lib/reports/value-calculations.ts";

test("decimal labor baseline calculates eligible workload and potential avoidable effort", () => {
  const result = calculateLaborOpportunity(10, {
    loaded_hourly_rate: "45.0000",
    average_review_minutes: "15.00",
    eligible_review_percent: "50.00",
    potential_avoidable_percent: "40.00",
    currency: "CAD"
  });
  assert.equal(result.eligibleReviewCount, 5);
  assert.equal(formatHundredths(BigInt(result.reviewHoursHundredths)), "1.25");
  assert.equal(formatHundredths(BigInt(result.potentialAvoidableHoursHundredths)), "0.50");
  assert.equal(result.estimatedReviewCostMinorUnits, "5625");
  assert.equal(result.potentialAvoidableValueMinorUnits, "2250");
  assert.equal(formatCurrencyMinorUnits(result.potentialAvoidableValueMinorUnits, "CAD"), "CA$22.50");
});

test("currency precision is respected for zero-decimal and three-decimal currencies", () => {
  const jpy = calculateLaborOpportunity(1, {
    loaded_hourly_rate: "1000.0000",
    average_review_minutes: "75.00",
    eligible_review_percent: "100.00",
    potential_avoidable_percent: "100.00",
    currency: "JPY"
  });
  assert.equal(jpy.estimatedReviewCostMinorUnits, "1250");
  assert.equal(formatCurrencyMinorUnits(jpy.estimatedReviewCostMinorUnits, "JPY"), "¥1,250");
  const kwd = calculateLaborOpportunity(1, {
    loaded_hourly_rate: "10.0000",
    average_review_minutes: "6.00",
    eligible_review_percent: "100.00",
    potential_avoidable_percent: "100.00",
    currency: "KWD"
  });
  assert.equal(kwd.estimatedReviewCostMinorUnits, "1000");
  assert.match(formatCurrencyMinorUnits(kwd.estimatedReviewCostMinorUnits, "KWD"), /1\.000/);
});

test("negative measured time release is preserved with currency-specific value", () => {
  const delta = calculateMeasuredHoursReleased("3.25", "4.00");
  assert.equal(delta, "-75");
  assert.equal(formatHundredths(BigInt(delta)), "-0.75");
  assert.equal(calculateValueOfMeasuredTimeReleased(delta, "45.0000", "CAD"), "-3375");
  assert.equal(formatCurrencyMinorUnits("-3375", "CAD"), "-CA$33.75");
});

test("invalid baseline values and unsupported currencies are rejected", () => {
  assert.throws(() => calculateLaborOpportunity(1, {
    loaded_hourly_rate: "0",
    average_review_minutes: "10",
    eligible_review_percent: "100",
    potential_avoidable_percent: "100",
    currency: "CAD"
  }));
  assert.throws(() => calculateLaborOpportunity(1, {
    loaded_hourly_rate: "10",
    average_review_minutes: "10",
    eligible_review_percent: "100",
    potential_avoidable_percent: "100",
    currency: "ZZZZ"
  }));
});

test("verified realized savings require unique source evidence and are grouped by period", () => {
  const entries = [
    { id:"old", evidence_kind:"realized_savings", amount_minor_units:"5000", currency:"CAD", period_start:"2026-01-01", period_end:"2026-01-31", verification_status:"verified", supersedes_entry_id:null },
    { id:"new", evidence_kind:"realized_savings", amount_minor_units:"3500", currency:"CAD", period_start:"2026-01-01", period_end:"2026-01-31", verification_status:"verified", supersedes_entry_id:"old" },
    { id:"feb", evidence_kind:"realized_savings", amount_minor_units:"1000", currency:"CAD", period_start:"2026-02-01", period_end:"2026-02-28", verification_status:"verified", supersedes_entry_id:null },
    { id:"no-source", evidence_kind:"realized_savings", amount_minor_units:"9000", currency:"CAD", period_start:"2026-01-01", period_end:"2026-01-31", verification_status:"verified", supersedes_entry_id:null },
    { id:"estimated", evidence_kind:"realized_savings", amount_minor_units:"8000", currency:"CAD", period_start:"2026-01-01", period_end:"2026-01-31", verification_status:"estimated", supersedes_entry_id:null },
    { id:"duplicate-source", evidence_kind:"realized_savings", amount_minor_units:"7000", currency:"CAD", period_start:"2026-03-01", period_end:"2026-03-31", verification_status:"verified", supersedes_entry_id:null },
    { id:"duplicate-source-other", evidence_kind:"realized_savings", amount_minor_units:"6000", currency:"CAD", period_start:"2026-03-01", period_end:"2026-03-31", verification_status:"verified", supersedes_entry_id:null }
  ];
  const sources = [
    { evidence_entry_id:"old", source_version_id:"source-old" },
    { evidence_entry_id:"new", source_version_id:"source-new" },
    { evidence_entry_id:"new", source_version_id:"source-new-unique" },
    { evidence_entry_id:"feb", source_version_id:"source-feb" },
    { evidence_entry_id:"duplicate-source", source_version_id:"source-shared" },
    { evidence_entry_id:"duplicate-source-other", source_version_id:"source-shared" }
  ];
  const result = summarizeVerifiedRealizedSavings(entries, sources);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((item) => item.amountMinorUnits), ["3500", "1000"]);
  assert.deepEqual(result.map((item) => item.periodStart), ["2026-01-01", "2026-02-01"]);
  assert.equal(result[0].sourceCount, 2);
});

test("net financial benefit requires verified savings, incremental costs, RunAudit fees and unique evidence", () => {
  const period = { currency: "CAD", period_start: "2026-01-01", period_end: "2026-01-31", verification_status: "verified" };
  const entries = [
    { id: "benefit", evidence_kind: "realized_savings", amount_minor_units: "10000", supersedes_entry_id: null, ...period },
    { id: "incremental", evidence_kind: "observed_cost", amount_minor_units: "2500", supersedes_entry_id: null, methodology: { cost_component: "incremental_cost" }, ...period },
    { id: "fee", evidence_kind: "observed_cost", amount_minor_units: "1000", supersedes_entry_id: null, methodology: { cost_component: "runaudit_fee" }, ...period }
  ];
  const sources = [
    { evidence_entry_id: "benefit", source_version_id: "benefit-source" },
    { evidence_entry_id: "incremental", source_version_id: "incremental-source" },
    { evidence_entry_id: "fee", source_version_id: "fee-source" }
  ];
  const result = summarizeVerifiedNetFinancialBenefit(entries, sources);
  assert.equal(result.length, 1);
  assert.equal(result[0].realizedSavingsMinorUnits, "10000");
  assert.equal(result[0].incrementalCostsMinorUnits, "2500");
  assert.equal(result[0].runAuditFeesMinorUnits, "1000");
  assert.equal(result[0].netBenefitMinorUnits, "6500");
  assert.equal(result[0].classification, "verified_net_benefit");
});

test("net financial benefit preserves negative outcomes and refuses missing or reused evidence", () => {
  const period = { currency: "CAD", period_start: "2026-02-01", period_end: "2026-02-28", verification_status: "verified" };
  const entries = [
    { id: "benefit", evidence_kind: "realized_savings", amount_minor_units: "1000", supersedes_entry_id: null, ...period },
    { id: "incremental", evidence_kind: "observed_cost", amount_minor_units: "1500", supersedes_entry_id: null, methodology: { cost_component: "incremental_cost" }, ...period },
    { id: "fee", evidence_kind: "observed_cost", amount_minor_units: "500", supersedes_entry_id: null, methodology: { cost_component: "runaudit_fee" }, ...period }
  ];
  const uniqueSources = [
    { evidence_entry_id: "benefit", source_version_id: "benefit-source" },
    { evidence_entry_id: "incremental", source_version_id: "incremental-source" },
    { evidence_entry_id: "fee", source_version_id: "fee-source" }
  ];
  const negative = summarizeVerifiedNetFinancialBenefit(entries, uniqueSources);
  assert.equal(negative[0].netBenefitMinorUnits, "-1000");
  assert.equal(negative[0].classification, "verified_net_negative_outcome");
  assert.deepEqual(summarizeVerifiedNetFinancialBenefit(entries.slice(0, 2), uniqueSources), []);
  const reusedSources = [
    { evidence_entry_id: "benefit", source_version_id: "shared-source" },
    { evidence_entry_id: "incremental", source_version_id: "shared-source" },
    uniqueSources[2]
  ];
  assert.deepEqual(summarizeVerifiedNetFinancialBenefit(entries, reusedSources), []);
});
