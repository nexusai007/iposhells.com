import test from "node:test";
import assert from "node:assert/strict";
import { generateExecutivePdf } from "../lib/reports/pdf.ts";

test("executive PDF transliterates typography instead of rendering replacement question marks", () => {
  const pdf = generateExecutivePdf({
    title: "RunAudit Executive Report",
    subtitle: "Customer value - month over month",
    sections: [{ heading: "Policy results", lines: ["PASS — configured threshold met • 12.5% → 8.2%", "Review owner’s action plan…"] }],
  }).toString("ascii");
  assert.match(pdf, /PASS - configured threshold met/);
  assert.match(pdf, /12\.5% -> 8\.2%/);
  assert.match(pdf, /owner's action plan\.\.\./);
  assert.doesNotMatch(pdf, /\?/);
});
