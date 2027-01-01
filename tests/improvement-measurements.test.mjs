import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateImprovementMeasurement } from "../lib/intelligence/improvement-measurements.ts";

const base = {
  userId: "11111111-1111-4111-8111-111111111111",
  interventionId: "22222222-2222-4222-8222-222222222222",
  measurementType: "baseline",
  metricKey: "invoice_cycle_days",
  periodStart: "2026-10-01",
  periodEnd: "2026-10-31",
  numericValue: 12.5,
  unit: "days",
  outcomeState: "inconclusive",
  method: "median of source invoice cycle durations",
  sourceVersionIds: [],
  idempotencyKey: "measurement-0001",
};

describe("improvement effectiveness measurement validation", () => {
  it("accepts a baseline measurement with explicit period and unit", () => {
    assert.equal(validateImprovementMeasurement(base), null);
  });

  it("requires a follow-up or recurrence plus immutable source evidence for a sustained outcome", () => {
    assert.match(validateImprovementMeasurement({ ...base, outcomeState: "sustained" }) || "", /follow-up or recurrence/);
    assert.match(validateImprovementMeasurement({ ...base, measurementType: "follow_up", outcomeState: "sustained" }) || "", /immutable source-version evidence/);
    assert.equal(validateImprovementMeasurement({
      ...base,
      measurementType: "follow_up",
      outcomeState: "sustained",
      sourceVersionIds: ["33333333-3333-4333-8333-333333333333"],
    }), null);
    assert.match(validateImprovementMeasurement({
      ...base,
      measurementType: "follow_up",
      outcomeState: "partially_sustained",
    }) || "", /immutable source-version evidence/);
  });

  it("rejects impossible calendar dates before they reach the database", () => {
    assert.match(validateImprovementMeasurement({ ...base, periodStart: "2026-02-30" }) || "", /measurement period/);
  });

  it("rejects invalid values, inverted confidence intervals and currencies", () => {
    assert.match(validateImprovementMeasurement({ ...base, numericValue: Number.NaN }) || "", /finite/);
    assert.match(validateImprovementMeasurement({ ...base, confidenceLow: 0.9, confidenceHigh: 0.2 }) || "", /inverted/);
    assert.match(validateImprovementMeasurement({ ...base, currency: "CAD$" }) || "", /uppercase ISO/);
  });
});
