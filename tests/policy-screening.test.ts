import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCsv } from "../lib/audit-engine.ts";

test("reports baseline policy screening outcomes for operational exceptions and stale records", () => {
  const csv = [
    "id,status,updated_at",
    "1,complete,2020-01-01",
    "2,error,2020-01-02",
    "3,complete,2020-01-03",
    "4,complete,2020-01-04",
    "5,complete,2020-01-05"
  ].join("\n");
  const result = analyzeCsv(csv);
  const checks = result.summary.policyChecks as Array<{ policy_id: string; status: string }>;
  assert.equal(result.summary.policyScreeningType, "customer_configurable_csv_policy_screening");
  assert.equal(checks.find((item) => item.policy_id === "status_exceptions")?.status, "review");
  assert.equal(checks.find((item) => item.policy_id === "record_freshness")?.status, "review");
  assert.equal(checks.find((item) => item.policy_id === "duplicate_records")?.status, "pass");
  assert.match(String(result.summary.complianceDisclaimer), /Customer-specific/);
});

test("marks clean baseline policy checks as passing", () => {
  const result = analyzeCsv([
    "id,status,updated_at",
    "1,complete,2026-12-15",
    "2,complete,2026-12-14",
    "3,complete,2026-12-13",
    "4,complete,2026-12-12",
    "5,complete,2026-12-11"
  ].join("\n"));
  const checks = result.summary.policyChecks as Array<{ status: string }>;
  assert.ok(checks.every((item) => item.status === "pass"));
});
