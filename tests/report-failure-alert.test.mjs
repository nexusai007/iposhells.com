import test from "node:test";
import assert from "node:assert/strict";
import { buildReportFailureAlert, REPORT_FAILURE_ALERT_THRESHOLD } from "../lib/reports/failure-alert.ts";

test("report failure alert remains quiet below threshold", () => {
  assert.equal(buildReportFailureAlert(0), null);
  assert.equal(buildReportFailureAlert(2), null);
});

test("report failure alert triggers at three failures and preserves count", () => {
  const alert = buildReportFailureAlert(REPORT_FAILURE_ALERT_THRESHOLD);
  assert.equal(alert?.eventType, "executive_report.failure_threshold");
  assert.equal(alert?.payload.failed_report_generations_last_24h, 3);
  assert.equal(alert?.payload.threshold, 3);
});

test("report failure alert rejects invalid counts", () => {
  assert.throws(() => buildReportFailureAlert(-1), /non-negative integer/);
  assert.throws(() => buildReportFailureAlert(1.5), /non-negative integer/);
});
