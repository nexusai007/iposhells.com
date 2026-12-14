import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { boundedCadenceDays, nextOptimizationAt, retryOptimizationAt } from "../lib/optimization/schedule.ts";

describe("CSV optimization scheduling", () => {
  it("bounds cadence to one through ninety days", () => {
    assert.equal(boundedCadenceDays(0), 1);
    assert.equal(boundedCadenceDays(7), 7);
    assert.equal(boundedCadenceDays(365), 90);
    assert.equal(boundedCadenceDays(Number.NaN), 7);
  });
  it("calculates the next run from the bounded cadence", () => {
    assert.equal(nextOptimizationAt(0, 7), "1970-01-08T00:00:00.000Z");
  });
  it("bounds retry delays between thirty seconds and one hour", () => {
    assert.equal(retryOptimizationAt(0, 10), "1970-01-01T00:00:30.000Z");
    assert.equal(retryOptimizationAt(0, 7200), "1970-01-01T01:00:00.000Z");
  });
});
