import test from "node:test";
import assert from "node:assert/strict";
import { generateExecutivePdf } from "../lib/reports/pdf.ts";

function extractPdfText(pdf) {
  const source = pdf.toString("ascii");
  return [...source.matchAll(/\\(((?:\\\\.|[^\\\\)])*)\\) Tj/g)]
    .map((match) => match[1].replace(/\\\\([\\\\()])/g, "$1"))
    .join("\\n");
}

test("executive PDF transliterates typography without replacement glyphs or truncation markers", () => {
  const pdf = generateExecutivePdf({
    title: "RunAudit Executive Report",
    subtitle: "Customer value - month over month",
    sections: [{ heading: "Policy results", lines: ["PASS — configured threshold met • 12.5% → 8.2%", "Review owner’s action plan…"] }],
  });
  const text = extractPdfText(pdf);
  assert.match(text, /PASS - configured threshold met/);
  assert.match(text, /12\.5% -> 8\.2%/);
  assert.match(text, /owner's action plan/);
  assert.doesNotMatch(text, /[{}]|PASS\\?|REVIEW\\?|\\.\\.\\.|\\?/);
});

test("RunAudit 6.0 report enforces a three-page executive layout and JSON leak guard", () => {
  const pdf = generateExecutivePdf({
    title: "RunAudit 6.0",
    subtitle: "Executive evidence standard",
    sections: [
      { heading: "Page 1 | Executive Decision Brief", lines: ["Unique affected records: 12. Source=asset-1; calculation=distinct row indexes; period=2026-12-30; verification=screening-derived; evidence=run-1."] },
      { heading: "Page 2 | Exception Intelligence & Action Plan", pageBreakBefore: true, lines: ["Category | Signal count | Severity | Finding", "PRIORITIZE is not approval."] },
      { heading: "Page 3 | Appendix - Evidence & Methodology", pageBreakBefore: true, lines: ["Audit run UUID: run-1", "No raw structured payloads."] },
    ],
  });
  const source = pdf.toString("ascii");
  const text = extractPdfText(pdf);
  assert.equal((source.match(/\\/Type \\/Page\\b/g) || []).length, 3);
  assert.match(text, /EXECUTIVE DECISION BRIEF/);
  assert.match(text, /EXCEPTION INTELLIGENCE/);
  assert.match(text, /EVIDENCE & METHODOLOGY/);
  assert.doesNotMatch(text, /[{}]|PASS\\?|REVIEW\\?|\\.\\.\\.|\\?/);
});
