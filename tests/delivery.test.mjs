import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { analyzeCsv } from "../lib/audit-engine.ts";
import { generateExecutivePdf } from "../lib/reports/pdf.ts";

test("CSV screening detects missing values and exact duplicate rows", () => {
  const result = analyzeCsv("id,status,owner\n1,open,A\n2,failed,\n2,failed,\n");
  assert.equal(result.rowCount, 3);
  assert.equal(result.duplicateRows, 1);
  assert.ok(result.missingCells >= 1);
  assert.ok(result.findings.some((finding) => finding.category === "data_quality"));
  assert.ok(result.findings.some((finding) => finding.category === "operational_exceptions"));
});

test("CSV screening does not collapse case-distinct records into duplicates", () => {
  const result = analyzeCsv("id,status\n1,Open\n1,open\n");
  assert.equal(result.duplicateRows, 0);
});

test("CSV screening rejects a header-only file", () => {
  assert.throws(() => analyzeCsv("id,status\n"), /no data rows/i);
});

test("executive PDF output has a valid PDF envelope", () => {
  const pdf = generateExecutivePdf({
    title: "Run Audit CSV Report",
    subtitle: "Customer data",
    sections: [{ heading: "Findings", lines: ["A finding with customer-provided evidence."] }]
  });
  const content = pdf.toString("ascii");
  assert.ok(content.startsWith("%PDF-1.4"));
  assert.ok(content.includes("Run Audit CSV Report"));
  assert.ok(content.endsWith("%%EOF\n"));
});

test("synthetic Run Audit acceptance CSV exercises missing, duplicate, exception and freshness rules", async () => {
  const csv = await readFile(new URL("./fixtures/runaudit-synthetic-operations.csv", import.meta.url), "utf8");
  const result = analyzeCsv(csv);
  assert.equal(result.rowCount, 6);
  assert.equal(result.columnCount, 4);
  assert.equal(result.duplicateRows, 1);
  assert.equal(result.missingCells, 1);
  assert.ok(result.findings.some((finding) => finding.category === "data_quality"));
  assert.ok(result.findings.some((finding) => finding.category === "operational_exceptions"));
  assert.ok(result.findings.some((finding) => finding.category === "process_freshness"));
  const pdf = generateExecutivePdf({
    title: "Run Audit Synthetic Acceptance Report",
    subtitle: "Non-customer test data",
    sections: [{ heading: "Acceptance result", lines: [
      `Rows reviewed: ${result.rowCount}`,
      `Findings: ${result.findings.length}`,
      `Duplicate rows: ${result.duplicateRows}`,
      `Missing cells: ${result.missingCells}`
    ] }]
  });
  assert.ok(pdf.toString("ascii").startsWith("%PDF-1.4"));
  assert.ok(pdf.toString("ascii").includes("Run Audit Synthetic Acceptance Report"));
});
