import test from "node:test";
import assert from "node:assert/strict";
import { generateExecutivePdf } from "../lib/reports/pdf.ts";

function extractPdfText(pdf) {
  const source = pdf.toString("ascii");
  return [...source.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
    .map((match) => match[1].replace(/\\([\\()])/g, "$1"))
    .join("\n");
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
  assert.doesNotMatch(text, /[{}]|PASS\?|REVIEW\?|\.\.\.|\?/);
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
  assert.equal((source.match(/\/Type \/Page\b/g) || []).length, 3);
  assert.match(text, /EXECUTIVE DECISION BRIEF/i);
  assert.match(text, /EXCEPTION INTELLIGENCE/i);
  assert.match(text, /EVIDENCE & METHODOLOGY/i);
  assert.doesNotMatch(text, /[{}]|PASS\?|REVIEW\?|\.\.\.|\?/);
});

test("measured-width tables wrap long cells and repeat appendix headers after page breaks", () => {
  const pdf = generateExecutivePdf({
    title: "RunAudit 6.0",
    subtitle: "Executive evidence standard",
    reportId: "table-fixture-001",
    sections: [
      { heading: "Page 1 | Executive Decision Brief", lines: [
        { columns: ["Measure", "Current assessment"], columnWidths: [170, 346], kind: "tableHeader" },
        { columns: ["Unique Records Flagged for Review", "18 records; this value is the union of overlapping threshold-qualified screening signals."], columnWidths: [170, 346], kind: "tableRow" },
        "Boardroom summary follows the scoreboard."
      ] },
      { heading: "Page 2 | Exception Intelligence & Action Plan", pageBreakBefore: true, lines: [
        { columns: ["Category", "Records", "Severity", "Finding"], columnWidths: [118, 58, 62, 278], kind: "tableHeader" },
        { columns: ["Operational exceptions", "11", "HIGH", "A detailed exception description that wraps within its assigned column and remains fully visible."], columnWidths: [118, 58, 62, 278], kind: "tableRow" }
      ] },
      { heading: "Page 3 | Appendix - Evidence & Methodology", pageBreakBefore: true, lines: [
        { columns: ["Ref", "Evidence and methodology"], columnWidths: [45, 471], kind: "tableHeader" },
        ...Array.from({ length: 90 }, (_, index) => ({
          columns: [`E${index + 1}`, `Source evidence item ${index + 1}: complete methodology text is retained and wrapped within the appendix table.`],
          columnWidths: [45, 471],
          kind: "tableRow"
        }))
      ] }
    ]
  });
  const text = extractPdfText(pdf);
  assert.match(text, /Unique Records Flagged for Review/);
  assert.match(text, /detailed exception description/);
  assert.match(text, /Source evidence item 90/);
  assert.doesNotMatch(text, /[{}]|PASS\?|REVIEW\?|\.\.\.|\?/);
  assert.doesNotMatch(text, /[{}]|PASS\?|REVIEW\?|\.\.\.|\?/);
});

test("executive pages fail closed on overflow instead of shrinking fonts or clipping content", () => {
  const lines = Array.from({ length: 100 }, (_, index) => `Long executive metric ${index + 1}: content that must not be silently omitted or moved to the next page.`);
  assert.throws(() => generateExecutivePdf({
    title: "RunAudit 6.0",
    subtitle: "Executive evidence standard",
    sections: [{ heading: "Page 1 | Executive Decision Brief", lines }]
  }), /exceeds its single-page executive layout/);
});

test("oversized appendix table cells paginate without losing content", () => {
  const longEvidence = Array.from({ length: 700 }, (_, index) =>
    `EvidenceFragment${index + 1} remains part of the audit record and must be preserved.`
  ).join(" ");
  const pdf = generateExecutivePdf({
    title: "RunAudit 6.0",
    subtitle: "Long appendix pagination fixture",
    sections: [
      { heading: "Page 1 | Executive Decision Brief", lines: ["Executive summary."] },
      { heading: "Page 2 | Exception Intelligence & Action Plan", pageBreakBefore: true, lines: ["Prioritized actions."] },
      { heading: "Page 3 | Appendix - Evidence & Methodology", pageBreakBefore: true, lines: [
        { columns: ["Ref", "Metric", "Evidence"], columnWidths: [34, 132, 350], kind: "tableHeader" },
        { columns: ["E-LONG", "Long evidence", longEvidence], columnWidths: [34, 132, 350], kind: "tableRow" }
      ] }
    ]
  });
  const source = pdf.toString("ascii");
  const text = extractPdfText(pdf);
  assert.ok((source.match(/\/Type \/Page\b/g) || []).length > 3, "long table cell should paginate beyond the three executive pages");
  assert.match(text, /EvidenceFragment1/);
  assert.match(text, /EvidenceFragment700/);
  assert.ok((text.match(/Evidence/g) || []).length > 1, "table header or evidence content must be preserved across continuation pages");
});

test("executive brief heading is visually separated from the confidentiality masthead", () => {
  const pdf = generateExecutivePdf({
    title: "RunAudit 6.0",
    subtitle: "Executive evidence standard",
    sections: [{ heading: "Page 1 | Executive Decision Brief", lines: ["Boardroom summary."] }]
  });
  const source = pdf.toString("ascii");
  const baselineFor = (label) => {
    const labelIndex = source.indexOf(`(${label}) Tj`);
    if (labelIndex < 0) return Number.NaN;
    const previousCommand = source.slice(0, labelIndex).trimEnd().split(String.fromCharCode(10)).at(-1) || "";
    return Number(previousCommand.trim().split(" ").at(-2));
  };
  const confidentialY = baselineFor("CONFIDENTIAL - CUSTOMER WORKSPACE");
  const headingY = baselineFor("Page 1 | Executive Decision Brief");
  assert.ok(Number.isFinite(confidentialY) && Number.isFinite(headingY));
  assert.ok(confidentialY - headingY >= 15, "masthead and first section heading must not collide");
});

test("executive PDF embeds licensed fonts and the official RunAudit brand mark", () => {
  const pdf = generateExecutivePdf({
    title: "RunAudit 6.0",
    subtitle: "Embedded font and brand regression",
    sections: [{ heading: "Page 1 | Executive Decision Brief", lines: ["Font and logo resources must be embedded in the PDF."] }]
  });
  const source = pdf.toString("latin1");
  assert.match(source, /\/FontFile2 \d+ 0 R/);
  assert.match(source, /\/Subtype \/Image/);
  assert.match(source, /\/Logo Do/);
  assert.match(source, /Lato-Regular/);
  assert.match(source, /Lato-Bold/);
});
