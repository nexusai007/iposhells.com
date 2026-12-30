import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCsv } from "../lib/audit-engine.ts";

const noLabor = {
  missingValuePercent: 5, duplicatePercent: 0, statusExceptionPercent: 5,
  staleRecordPercent: 20, staleDays: 90,
  laborCostPerHour: null, minutesPerException: null, laborCostCurrency: null
};

test("unique flagged records are the union of threshold-qualified row signals", () => {
  const csv = [
    "id,status,updated_at,owner",
    "1,open,2026-12-30,A",
    "2,failed,2026-01-01,",
    "2,failed,2026-01-01,",
    "4,open,2026-12-30,D",
    "5,open,2026-12-30,E"
  ].join("\\n");
  const result = analyzeCsv(csv, {
    ...noLabor,
    missingValuePercent: 50,
    duplicatePercent: 0,
    statusExceptionPercent: 0,
    staleRecordPercent: 100
  });
  assert.equal(result.manualReviewRows, 2);
  assert.deepEqual(result.flaggedSourceRowNumbers, [3, 4]);
});

test("freshness does not inflate unique flagged records when its threshold is not met", () => {
  const csv = ["id,updated_at", ...Array.from({length: 5}, (_, i) => `${i + 1},2020-01-01`), "6,2026-12-30"].join("\\n");
  const result = analyzeCsv(csv, { ...noLabor, staleRecordPercent: 100, staleDays: 1 });
  assert.equal(result.manualReviewRows, 0);
  assert.deepEqual(result.flaggedSourceRowNumbers, []);
});

test("a single row with multiple qualifying signals is counted once", () => {
  const csv = [
    "id,status,owner",
    "1,failed,",
    "2,open,B",
    "3,open,C",
    "4,open,D",
    "5,open,E"
  ].join("\\n");
  const result = analyzeCsv(csv, { ...noLabor, missingValuePercent: 0, statusExceptionPercent: 0 });
  assert.equal(result.manualReviewRows, 1);
  assert.deepEqual(result.flaggedSourceRowNumbers, [2]);
});
