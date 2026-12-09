import test from "node:test";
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
  const result = analyzeCsv("id,status\\n1,Open\\n1,open\\n");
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
