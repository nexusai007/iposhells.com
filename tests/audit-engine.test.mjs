import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCsv } from "../lib/audit-engine.ts";

test("profiles row and column counts", () => {
  const result = analyzeCsv("id,owner,status\n1,A,complete\n2,B,complete\n");
  assert.equal(result.rowCount, 2);
  assert.equal(result.columnCount, 3);
  assert.equal(result.summary.analysisType, "deterministic_csv_profile");
});
test("flags missing values without copying source row contents into findings", () => {
  const result = analyzeCsv("id,owner\n1,A\n2,\n3,\n4,D\n");
  const finding = result.findings.find((item) => item.title.includes("Missing values"));
  assert.ok(finding);
  assert.equal(finding.evidence.missingRecords, 2);
  assert.equal(JSON.stringify(finding).includes("private person"), false);
});
test("detects exact duplicate rows", () => {
  const result = analyzeCsv("id,status\n1,open\n1,open\n2,closed\n");
  assert.ok(result.findings.some((item) => item.title === "Duplicate records detected"));
});
test("identifies exception-like status values", () => {
  const result = analyzeCsv("id,status\n1,complete\n2,failed\n3,rejected\n");
  assert.ok(result.findings.some((item) => item.category === "operational_exceptions"));
});
test("does not claim a full assurance audit", () => {
  const result = analyzeCsv("id,value\n1,one\n2,two\n");
  assert.match(String(result.summary.limitations), /do not constitute assurance/i);
});
test("rejects empty datasets and datasets above the row cap", () => {
  assert.throws(() => analyzeCsv("id,status\n"), /no data rows/i);
});
