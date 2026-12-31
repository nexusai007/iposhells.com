import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { generateExecutivePdf } from "../lib/reports/pdf.ts";

const root = "artifacts/runaudit6-pdf-regression";
mkdirSync(root, { recursive: true });
const common = [
  { heading: "Page 1 | Executive Decision Brief", lines: [
    "Customer organization: Example School District",
    "Reporting period: 2026-12-30 | Assessment type: initial CSV upload",
    "CUSTOMER VALUE SCOREBOARD",
    { columns: ["Measure", "Current assessment"], columnWidths: [170, 346], kind: "tableHeader" },
    { columns: ["Records analyzed", "30"], columnWidths: [170, 346], kind: "tableRow" },
    { columns: ["Screening checks completed", "4"], columnWidths: [170, 346], kind: "tableRow" },
    { columns: ["Unique Records Flagged for Review", "8 (26.7%)"], columnWidths: [170, 346], kind: "tableRow" },
    { columns: ["Improvement opportunities identified", "3"], columnWidths: [170, 346], kind: "tableRow" },
    { columns: ["Highest-priority recommendation", "HIGH: Triage recurring operational exceptions"], columnWidths: [170, 346], kind: "tableRow" },
    { columns: ["Labor measurement status", "Approved estimate only; no measured release"], columnWidths: [170, 346], kind: "tableRow" },
    { columns: ["Financial verification status", "Not established"], columnWidths: [170, 346], kind: "tableRow" },
    "BOARDROOM SUMMARY",
    "RunAudit analyzed the supplied records and identified eight unique records flagged for review. These are screening signals, not confirmed issues or verified savings.",
    "CUSTOMER VALUE RECEIPT",
    "Automated screening completed: 4 checks evaluated; 0 not evaluated.",
    "Screening findings identified: 3; recommendations prepared: 3. Findings are screening signals, not confirmed issues.",
    "CUSTOMER VALUE STATUS",
    "Assessment completed: YES",
    "Opportunities identified: YES - 3 screening opportunities",
    "Actions prioritized: YES - 3 recommendations presented; approval not implied",
    "Improvements implemented: 0 recorded completed interventions",
    "Labor impact measured: NOT ESTABLISHED",
    "Financial benefit verified: NOT ESTABLISHED",
    "NEXT CUSTOMER ACTION",
    "Review the highest-priority recommendation and upload the next comparable source export."
  ]},
  { heading: "Page 2 | Exception Intelligence & Action Plan", pageBreakBefore: true, lines: [
    "OPERATIONAL FINDINGS BY CATEGORY",
    { columns: ["Category", "Records", "Severity", "Finding"], columnWidths: [118, 58, 62, 278], kind: "tableHeader" },
    { columns: ["Operational exceptions", "4", "HIGH", "Rejected or failed status values"], columnWidths: [118, 58, 62, 278], kind: "tableRow" },
    { columns: ["Data quality", "2", "MEDIUM", "Missing required owner values"], columnWidths: [118, 58, 62, 278], kind: "tableRow" },
    { columns: ["Data quality", "2", "LOW", "Exact duplicate rows"], columnWidths: [118, 58, 62, 278], kind: "tableRow" },
    "EXECUTIVE ACTION PLAN | PRIORITY RECOMMENDATIONS",
    "Priority indicates suggested sequencing. PRIORITIZE is not approval.",
    "1. HIGH: Triage recurring operational exceptions",
    "Owner: Unassigned - customer to designate | Status: PRIORITIZE - approval not recorded",
    "Open the related ticket in your authenticated RunAudit workspace",
    "2. MEDIUM: Validate missing ownership data",
    "Owner: Unassigned - customer to designate | Status: RECOMMENDED - approval not recorded",
    "3. LOW: Review duplicate source records",
    "Owner: Unassigned - customer to designate | Status: RECOMMENDED - approval not recorded"
  ]},
  { heading: "Page 3 | Appendix - Evidence & Methodology", pageBreakBefore: true, lines: [
    "RUN IDENTIFIERS AND SOURCE REFERENCES",
    "Audit run UUID: 00000000-0000-4000-8000-000000000001",
    "Report UUID: 00000000-0000-4000-8000-000000000002",
    "Source asset UUID: 00000000-0000-4000-8000-000000000003",
    "METRIC EVIDENCE REGISTER",
    { columns: ["Ref", "Metric", "Source, method and verification"], columnWidths: [34, 132, 350], kind: "tableHeader" },
    { columns: ["E1", "Unique Records Flagged for Review", "Source row numbers unioned within this ingestion run only."], columnWidths: [34, 132, 350], kind: "tableRow" },
    { columns: ["E2", "Records screened", "Parsed data-row count excluding header and blank lines."], columnWidths: [34, 132, 350], kind: "tableRow" },
    { columns: ["E3", "Screening findings", "Generated signal count, not independently confirmed issues."], columnWidths: [34, 132, 350], kind: "tableRow" },
    "RECORD IDENTITY AND PERIOD COMPARABILITY",
    "No cross-upload transaction identity is claimed without tenant, source system, entity type and stable business key.",
    "CUSTOMER SCREENING RULES",
    "[PASS] Data completeness | [REVIEW] Operational status exceptions | [NOT EVALUATED] Source-system connector sync",
    "CALCULATION ASSUMPTIONS AND VALUE CLASSIFICATIONS",
    "Estimated workload is not measured time released or verified financial benefit.",
    "COMPLIANCE AND USE DISCLAIMER",
    "This report is an operational management aid, not an audit opinion, assurance engagement, compliance certification, legal advice or accounting advice."
  ]}
];
const fixtures = [
  { name: "original-30-record-assessment", sections: common, expected: ["Records analyzed", "30", "Unique Records Flagged for Review", "8 (26.7%)"] },
  { name: "zero-findings", sections: [
    { heading: "Page 1 | Executive Decision Brief", lines: ["Assessment Complete: No Exceptions Detected", "RunAudit analyzed the supplied records using the configured screening checks.", "No exceptions were identified under those rules.", "Continue periodic screening to monitor for new issues as operational data changes.", "Work Completed Receipt: 30 records screened; 4 checks evaluated."] },
    { heading: "Page 2 | Exception Intelligence & Action Plan", pageBreakBefore: true, lines: ["No exceptions detected under the configured screening rules.", "No priority action generated."] },
    { heading: "Page 3 | Appendix - Evidence & Methodology", pageBreakBefore: true, lines: ["Evidence and methodology appendix."] }
  ], expected: ["Assessment Complete: No Exceptions Detected", "No priority action generated"] },
  { name: "missing-labor-baseline", sections: [
    { heading: "Page 1 | Executive Decision Brief", lines: ["Estimated review workload: Not established because there is no complete approved labor baseline.", "Potential avoidable effort: Not established.", "Calculate My Labor Opportunity"] },
    ...common.slice(1)
  ], expected: ["Not established because there is no complete approved labor baseline", "Calculate My Labor Opportunity"] },
  { name: "negative-measured-savings", sections: [
    { heading: "Page 1 | Executive Decision Brief", lines: ["Operational Efficiency Requires Attention", "Measured processing effort increased compared with the approved baseline.", "Measured hours released: -0.75 hours.", "Preserve negative results; do not relabel negative outcomes as savings."] },
    ...common.slice(1)
  ], expected: ["Measured hours released: -0.75 hours", "Operational Efficiency Requires Attention"] },
  { name: "overlapping-findings", sections: [
    { heading: "Page 1 | Executive Decision Brief", lines: ["Status exceptions: 11", "Freshness signals: 15", "Unique Records Flagged for Review: 18", "The unique count is a set union, not a sum of overlapping categories."] },
    ...common.slice(1)
  ], expected: ["Unique Records Flagged for Review: 18", "set union"] },
  { name: "large-assessment", sections: [
    ...common.slice(0, 2),
    { heading: "Page 3 | Appendix - Evidence & Methodology", pageBreakBefore: true, lines: Array.from({ length: 150 }, (_, i) => `Evidence row ${i + 1}: source record reference, rule outcome, verification state and methodology description retained in full.`) }
  ], expected: ["Evidence row 150: source record reference"] },
  { name: "long-customer-name-and-description", sections: [
    { heading: "Page 1 | Executive Decision Brief", lines: ["Customer organization: The Metropolitan Regional School District for Advanced Applied Sciences and Community Learning", "AveryLongIdentifierWithoutAnySpacesThatMustStillWrapInsideThePageMargin_1234567890123456789012345678901234567890", "A long operational description that must wrap across multiple lines without truncation, omission, or overlap. ".repeat(12)] },
    ...common.slice(1)
  ], expected: ["Metropolitan Regional School District", "AveryLongIdentifierWithoutAnySpaces"] },
  { name: "unicode-and-currency", sections: [
    { heading: "Page 1 | Executive Decision Brief", lines: ["Unicode typography: — – • → ✓ ✗ …", "Currency: CAD $1,234.56 | EUR €1,234.56 | GBP £1,234.56", "Customer name: Société École — Montréal"] },
    ...common.slice(1)
  ], expected: ["CAD $1,234.56", "EUR EUR 1,234.56", "Societe"] }
];
const summary = [];
for (const fixture of fixtures) {
  const pdf = generateExecutivePdf({
    title: "RunAudit 6.0 | Customer Value & Operational Improvement Report",
    subtitle: "Executive evidence standard | Preview fixture",
    reportId: `golden-${fixture.name}`,
    sections: fixture.sections
  });
  const pdfPath = join(root, `${fixture.name}.pdf`);
  writeFileSync(pdfPath, pdf);
  const text = execFileSync("pdftotext", ["-layout", pdfPath, "-"], { encoding: "utf8" });
  for (const marker of fixture.expected) {
    if (!text.includes(marker)) throw new Error(`Fixture ${fixture.name} lost expected content: ${marker}`);
  }
  if (/[{}]|PASS\?|REVIEW\?|\.\.\.|\?/.test(text)) throw new Error(`Fixture ${fixture.name} contains JSON or broken-glyph markers.`);
  const fontReport = execFileSync("pdffonts", [pdfPath], { encoding: "utf8" });
  if (!/Lato-Regular\\s+TrueType\\s+WinAnsi\\s+yes/.test(fontReport) || !/Lato-Bold\\s+TrueType\\s+WinAnsi\\s+yes/.test(fontReport)) {
    throw new Error(`Fixture ${fixture.name}: both licensed Lato fonts must be embedded in the PDF.`);
  }
  const imageReport = execFileSync("pdfimages", ["-list", pdfPath], { encoding: "utf8" });
  if (!/420\\s+280\\s+rgb\\s+3\\s+8\\s+jpeg/i.test(imageReport)) {
    throw new Error(`Fixture ${fixture.name}: official RunAudit logo image is missing or not PDF-compatible.`);
  }
  const info = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
  const pages = Number(info.match(/^Pages:\s+(\d+)/m)?.[1] || 0);
  if (pages < 3) throw new Error(`Fixture ${fixture.name} generated only ${pages} pages.`);
  const bbox = execFileSync("pdftotext", ["-bbox", pdfPath, "-"], { encoding: "utf8" });
  const pageBlocks = [...bbox.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)];
  if (pageBlocks.length !== pages) throw new Error(`Fixture ${fixture.name}: PDF page geometry count does not match pdfinfo.`);
  for (const [pageIndex, pageMatch] of pageBlocks.entries()) {
    const pageWidth = Number(pageMatch[1]);
    const pageHeight = Number(pageMatch[2]);
    const words = [...pageMatch[3].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)];
    if (!words.length) throw new Error(`Fixture ${fixture.name}: page ${pageIndex + 1} is blank.`);
    for (const word of words) {
      const [, xMin, yMin, xMax, yMax] = word;
      if (Number(xMin) < 564 && Number(xMax) > 504 && Number(yMin) < 42 && Number(yMax) > 2) {
        throw new Error(`Fixture ${fixture.name}: report text overlaps the reserved RunAudit logo area on page ${pageIndex + 1}.`);
      }
      if (Number(xMin) < 8 || Number(xMax) > pageWidth - 8 || Number(yMin) < 8 || Number(yMax) > pageHeight - 8) {
        throw new Error(`Fixture ${fixture.name}: text extends outside the printable page on page ${pageIndex + 1}.`);
      }
    }
  }
  const pageTexts = text.split("\f").filter((page) => page.trim());
  if (pageTexts.length !== pages) throw new Error(`Fixture ${fixture.name}: unexpected blank or missing page.`);
  for (const [pageIndex, pageText] of pageTexts.entries()) {
    const pageLines = pageText.split("\n").map((line) => line.trim()).filter(Boolean);
    if (!pageLines.length) throw new Error(`Fixture ${fixture.name}: page ${pageIndex + 1} has no readable content.`);
    if (pageLines.some((line, index) => /^Page [1-3] \|/.test(line) && !pageLines[index + 1])) {
      throw new Error(`Fixture ${fixture.name}: orphaned section heading on page ${pageIndex + 1}.`);
    }
  }
  const prefix = join(root, fixture.name);
  execFileSync("pdftoppm", ["-png", "-r", "120", pdfPath, prefix]);
  const images = readdirSync(root).filter((name) => name.startsWith(fixture.name + "-") && name.endsWith(".png"));
  if (images.length !== pages) throw new Error(`Fixture ${fixture.name}: expected ${pages} rendered pages, got ${images.length}.`);
  for (const imageName of images) {
    const image = readFileSync(join(root, imageName));
    const width = image.readUInt32BE(16);
    const height = image.readUInt32BE(20);
    if (width < 900 || height < 1100 || image.length < 5000) throw new Error(`Fixture ${fixture.name} produced an invalid or blank page image: ${imageName}`);
  }
  summary.push({ fixture: fixture.name, pages, renderedImages: images.length, pdfBytes: pdf.length, visualReferenceComparison: "candidate pages rendered; human-approved baseline not yet established", layoutBounds: "passed" });
}
writeFileSync(join(root, "regression-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
