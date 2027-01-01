import test from "node:test";
import assert from "node:assert/strict";
import { buildOperationalCsvWarnings } from "../lib/intelligence/early-warning.ts";

const asOf = "2026-12-29T12:00:00.000Z";
const records = [
  { connection_id: "csv-1", source_record_id: "RA-100", source_version_id: "v100", status: "open", owner: "Finance", source_updated_at: "2026-12-10T00:00:00.000Z", observed_at: "2026-12-28T10:00:00.000Z" },
  { connection_id: "csv-1", source_record_id: "RA-101", source_version_id: "v101", status: "failed", owner: null, source_updated_at: "2026-05-10T00:00:00.000Z", observed_at: "2026-12-28T10:00:00.000Z" },
  { connection_id: "csv-1", source_record_id: "RA-102", source_version_id: "v102", status: "overdue", owner: "Operations", source_updated_at: "2026-04-01T00:00:00.000Z", observed_at: "2026-12-28T10:00:00.000Z" },
  { connection_id: "csv-1", source_record_id: "RA-103", source_version_id: "v103", status: "complete", owner: "Human Resources", source_updated_at: "2026-12-01T00:00:00.000Z", observed_at: "2026-12-28T10:00:00.000Z" },
  { connection_id: "csv-1", source_record_id: "RA-104", source_version_id: "v104", status: "rejected", owner: "Finance", source_updated_at: "2026-03-01T00:00:00.000Z", observed_at: "2026-12-28T10:00:00.000Z" },
];

test("CSV operational warnings flag explicit exception statuses with source-version references", () => {
  const warnings = buildOperationalCsvWarnings({ records, asOf });
  const statusWarnings = warnings.filter((warning) => warning.id.includes("csv-operational-status"));
  assert.equal(statusWarnings.length, 3);
  assert.ok(statusWarnings.every((warning) => warning.confidence === "deterministic" && warning.review_required));
  assert.ok(statusWarnings.every((warning) => warning.source_refs[0].source_version_id));
});

test("CSV operational warnings flag an exception without an assigned owner", () => {
  const warnings = buildOperationalCsvWarnings({ records, asOf });
  const warning = warnings.find((item) => item.id.includes("csv-operational-unassigned"));
  assert.ok(warning);
  assert.equal(warning.source_refs[0].source_record_id, "RA-101");
  assert.equal(warning.severity, "medium");
});

test("CSV operational warnings flag stale open records but not completed or fresh records", () => {
  const warnings = buildOperationalCsvWarnings({ records, asOf });
  const staleIds = warnings.filter((warning) => warning.category === "process_freshness").map((warning) => warning.source_refs[0].source_record_id);
  assert.deepEqual(staleIds.sort(), ["RA-101", "RA-102", "RA-104"]);
  assert.ok(!staleIds.includes("RA-100"));
  assert.ok(!staleIds.includes("RA-103"));
});

test("CSV operational warnings never infer dollar exposure and require a valid reference date", () => {
  const warnings = buildOperationalCsvWarnings({ records, asOf });
  assert.ok(warnings.every((warning) => !("amount" in warning) && !("amount_minor_units" in warning)));
  assert.throws(() => buildOperationalCsvWarnings({ records, asOf: "invalid" }), /valid operational-warning reference time/);
});


test("groups recurring exception patterns by source-provided reason code without claiming root cause", () => {
  const warnings = buildOperationalCsvWarnings({ records: [
    { connection_id: "csv-1", source_record_id: "R-1", source_version_id: "v1", status: "failed", owner: "Finance", reason_code: "PAYMENT_TIMEOUT", source_system: "ERP", source_updated_at: null, observed_at: asOf },
    { connection_id: "csv-1", source_record_id: "R-2", source_version_id: "v2", status: "error", owner: "Operations", reason_code: "PAYMENT_TIMEOUT", source_system: "ERP", source_updated_at: null, observed_at: asOf },
  ], asOf });
  const pattern = warnings.find((warning) => warning.title === "Recurring exception pattern: PAYMENT_TIMEOUT");
  assert.ok(pattern);
  assert.equal(pattern.source_refs.length, 2);
  assert.match(pattern.summary, /confirm whether they have a common cause/);
  assert.equal(pattern.classification, "rule_based_indicator");
  assert.ok(pattern.source_refs.every((ref) => ref.source_version_id));
});
