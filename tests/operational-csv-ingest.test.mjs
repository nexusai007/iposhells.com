import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildOperationalCsvEntityRows,
  buildOperationalCsvEvidenceRows,
  operationalLifecycleStatus,
  parseOperationalCsv,
} from "../lib/integrations/csv/operations.ts";

const csv = [
  "index,record_id,status,owner,updated_at",
  "0,RA-100,open,Finance,2026-12-10",
  "1,RA-101,failed,,2026-05-10",
  "2,RA-102,overdue,Operations,2026-04-01",
  "3,RA-103,complete,Human Resources,2026-12-01",
  "4,RA-104,rejected,Finance,2026-03-01",
  "5,RA-104,rejected,Finance,2026-03-01",
].join("\n");

test("RunAudit 5.0 operational CSV recognizes the approved synthetic operations feed", () => {
  const result = parseOperationalCsv(csv);
  assert.equal(result.status, "imported");
  if (result.status !== "imported") return;
  assert.equal(result.rowCount, 6);
  assert.equal(result.records.length, 5);
  assert.equal(result.duplicateRowsDeduplicated, 1);
  assert.equal(result.ownerColumn, "owner");
  assert.equal(result.records.find((row) => row.recordId === "RA-101")?.owner, null);
  assert.equal(result.records.find((row) => row.recordId === "RA-103")?.status, "complete");
});

test("operational CSV refuses unsupported schemas rather than guessing financial meaning", () => {
  const result = parseOperationalCsv("invoice_number,total,currency\nINV-1,1200,CAD\n");
  assert.equal(result.status, "unsupported_schema");
  if (result.status === "unsupported_schema") {
    assert.deepEqual(result.requiredColumns, [
      "record_id (or id)",
      "status (or state)",
      "updated_at (or last_updated)",
    ]);
  }
});

test("conflicting duplicate IDs and invalid timestamps are quarantined before any import", () => {
  const conflicting = parseOperationalCsv([
    "record_id,status,owner,updated_at",
    "RA-1,open,Finance,2026-12-10",
    "RA-1,complete,Finance,2026-12-11",
  ].join("\n"));
  assert.equal(conflicting.status, "quarantined");
  if (conflicting.status === "quarantined") assert.deepEqual(conflicting.conflictingRecordIds, ["RA-1"]);

  const invalidDate = parseOperationalCsv("record_id,status,updated_at\nRA-2,open,not-a-date\n");
  assert.equal(invalidDate.status, "quarantined");
  if (invalidDate.status === "quarantined") assert.deepEqual(invalidDate.invalidRows, [2]);
});

test("operational records preserve explicit lifecycle states without inventing financial values", () => {
  assert.equal(operationalLifecycleStatus("complete"), "inactive");
  assert.equal(operationalLifecycleStatus("overdue"), "active");
  assert.equal(operationalLifecycleStatus("unrecognized"), "unknown");
});

test("CSV operational graph creates source-versioned record and responsible-party nodes", () => {
  const parsed = parseOperationalCsv(csv);
  assert.equal(parsed.status, "imported");
  if (parsed.status !== "imported") return;
  const versions = new Map(parsed.records.map((row) => [
    row.recordId + "|" + row.sourceFingerprint,
    { id: "version-" + row.recordId, createdAt: row.sourceUpdatedAt },
  ]));
  const graph = buildOperationalCsvEntityRows({
    userId: "tenant-1",
    connectionId: "connection-1",
    assetId: "asset-1",
    fileName: "operations.csv",
    observedAt: "2026-12-29T12:00:00.000Z",
    records: parsed.records,
    versionByKey: versions,
  });
  assert.equal(graph.entities.length, 8);
  assert.equal(graph.recordCanonicalKeyById.size, 5);
  assert.equal(graph.ownerCanonicalKeyByValue.size, 3);
  assert.ok(graph.entities.some((row) => row.entity_type === "responsible_party" && row.display_label === "Finance"));
  assert.ok(graph.entities.some((row) => row.entity_type === "operational_record" && row.display_label === "RA-103" && row.lifecycle_status === "inactive"));
});

test("CSV operational graph creates evidence-linked assignments and preserves unassigned records", () => {
  const parsed = parseOperationalCsv(csv);
  assert.equal(parsed.status, "imported");
  if (parsed.status !== "imported") return;
  const versions = new Map(parsed.records.map((row) => [
    row.recordId + "|" + row.sourceFingerprint,
    { id: "version-" + row.recordId, createdAt: row.sourceUpdatedAt },
  ]));
  const graph = buildOperationalCsvEntityRows({
    userId: "tenant-1",
    connectionId: "connection-1",
    assetId: "asset-1",
    fileName: "operations.csv",
    observedAt: "2026-12-29T12:00:00.000Z",
    records: parsed.records,
    versionByKey: versions,
  });
  const ids = new Map(graph.entities.map((row, index) => [String(row.canonical_key), "entity-" + index]));
  const evidence = buildOperationalCsvEvidenceRows({
    userId: "tenant-1",
    assetId: "asset-1",
    fileName: "operations.csv",
    observedAt: "2026-12-29T12:00:00.000Z",
    records: parsed.records,
    versionByKey: versions,
    entityIdByCanonicalKey: ids,
    activeAssignments: [],
    recordCanonicalKeyById: graph.recordCanonicalKeyById,
    ownerCanonicalKeyByValue: graph.ownerCanonicalKeyByValue,
  });
  assert.equal(evidence.relationships.length, 4);
  assert.equal(evidence.observations.length, 9);
  assert.equal(evidence.closeRelationshipIds.length, 0);
  assert.ok(evidence.relationships.every((row) => row.relationship_type === "assigned_to" && row.source_version_id));
});

test("CSV import endpoint authenticates and scopes the stored source asset to the signed-in tenant", async () => {
  const route = await readFile(new URL("../app/api/integrations/csv/import/route.ts", import.meta.url), "utf8");
  assert.match(route, /auth\.getUser/);
  assert.match(route, /\.eq\("user_id", user\.id\)/);
  assert.match(route, /\.eq\("status", "ready"\)/);
  assert.match(route, /storage_path\?\.startsWith\(user\.id \+ "\/"\)/);
  assert.match(route, /csv-data-screening/);
  assert.match(route, /order\("created_at", \{ ascending: false \}\)/);
  assert.match(route, /already_imported/);
});
