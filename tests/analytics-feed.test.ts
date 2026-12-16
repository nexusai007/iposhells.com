import test from "node:test";
import assert from "node:assert/strict";
import { buildAnalyticsFeed } from "../lib/analytics-feed.ts";

test("builds a normalized analytics feed with findings and recommendations grouped by audit run", () => {
  const feed = buildAnalyticsFeed({
    generatedAt: "2026-12-16T22:00:00.000Z",
    runs: [{ id: "run-1", source_type: "csv_upload", row_count: 25, findings_count: 1, completed_at: "2026-12-16T21:00:00.000Z", summary: { missingPercent: 2 } }],
    findings: [{ id: "finding-1", audit_run_id: "run-1", severity: "medium", category: "data_quality", title: "Missing values", description: "Review field completeness.", evidence: { missingPercent: 2 } }],
    recommendations: [{ id: "rec-1", audit_run_id: "run-1", priority: "medium", title: "Review completeness", description: "Validate required fields.", expected_outcome: "Fewer incomplete records.", status: "open" }]
  });
  assert.equal(feed.schema_version, "1.0");
  assert.equal(feed.records.length, 1);
  assert.equal(feed.records[0].findings[0].id, "finding-1");
  assert.equal(feed.records[0].recommendations[0].id, "rec-1");
  assert.equal(feed.records[0].rows_reviewed, 25);
  assert.match(feed.limitations, /not source transactions/);
});

test("returns an empty but valid feed when the account has no completed audits", () => {
  const feed = buildAnalyticsFeed({ generatedAt: "2026-12-16T22:00:00.000Z", runs: [], findings: [], recommendations: [] });
  assert.deepEqual(feed.records, []);
});
