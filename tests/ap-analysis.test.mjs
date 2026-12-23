import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeAccountsPayable } from "../lib/finance/ap/analyze.ts";

const fixture = readFileSync(new URL("./fixtures/ap-reference-2026.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map((line) => JSON.parse(line));
const analysis = analyzeAccountsPayable(fixture, { asOfDate: "2027-01-31" });

describe("Accounts Payable deterministic evidence rules", () => {
  it("reproduces all seeded exception classes with no false positives on clean controls", () => {
    assert.equal(analysis.records_assessed, 144);
    assert.equal(analysis.findings.length, 72);
    assert.equal(analysis.evidence_gaps.length, 0);
    const bySource = new Map();
    for (const finding of analysis.findings) {
      for (const id of finding.source_record_ids) bySource.set(id, [...(bySource.get(id) ?? []), finding.category]);
    }
    for (const row of fixture) {
      const actual = new Set(bySource.get(row.source_id) ?? []);
      for (const expected of row.expected_labels) {
        if (expected === "clean") assert.equal(actual.size, 0, `unexpected finding for ${row.source_id}`);
        else assert.ok(actual.has(expected), `missing ${expected} for ${row.source_id}`);
      }
    }
  });

  it("groups exact duplicate candidates by vendor, document, currency and amount", () => {
    const duplicateFindings = analysis.findings.filter((finding) => finding.category === "duplicate_invoice");
    assert.equal(duplicateFindings.length, 12);
    assert.ok(duplicateFindings.every((finding) => finding.source_record_ids.length === 2));
    assert.ok(duplicateFindings.every((finding) => !("savings" in finding.evidence)));
  });

  it("distinguishes document conflicts from confirmed duplicate candidates", () => {
    const a = { ...fixture[0], source_id: "CONFLICT-A", invoice_number: "SAME-REF", amount: "100.00" };
    const b = { ...fixture[1], source_id: "CONFLICT-B", vendor_id: a.vendor_id, invoice_number: "SAME-REF", amount: "120.00" };
    const result = analyzeAccountsPayable([a, b], { asOfDate: "2027-01-31" });
    assert.ok(result.findings.some((finding) => finding.category === "duplicate_document_conflict"));
    assert.ok(!result.findings.some((finding) => finding.category === "duplicate_invoice"));
  });

  it("abstains instead of inventing a receipt exception when source coverage is unknown", () => {
    const row = { ...fixture[1], source_id: "UNKNOWN-RECEIPT", receipt_id: null, evidence: { ...fixture[1].evidence, receipt_available: false } };
    const result = analyzeAccountsPayable([row], { asOfDate: "2027-01-31" });
    assert.ok(!result.findings.some((finding) => finding.category === "missing_receipt_evidence"));
    assert.ok(result.evidence_gaps.some((gap) => gap.rule_id === "AP_RECEIPT_EVIDENCE" && gap.source_record_id === row.source_id));
  });

  it("uses a caller-supplied as-of date for unpaid invoices", () => {
    const row = { ...fixture[1], source_id: "UNPAID-LATE", paid_at: null, due_date: "2026-12-01" };
    const result = analyzeAccountsPayable([row], { asOfDate: "2026-12-10" });
    const finding = result.findings.find((item) => item.category === "overdue_payment");
    assert.equal(finding?.evidence.days_overdue, 9);
  });

  it("passes two consecutive monthly reporting periods independently", () => {
    for (const period of ["2026-11", "2026-12"]) {
      const monthly = fixture.filter((row) => row.period === period);
      const result = analyzeAccountsPayable(monthly, { asOfDate: "2027-01-31" });
      assert.equal(result.records_assessed, 12, `record count for ${period}`);
      assert.equal(result.findings.length, 6, `finding count for ${period}`);
      assert.equal(result.evidence_gaps.length, 0, `evidence gaps for ${period}`);
      assert.deepEqual(
        new Set(result.findings.map((finding) => finding.category)),
        new Set(["duplicate_invoice", "po_amount_mismatch", "missing_receipt_evidence", "approval_bottleneck", "overdue_payment", "vendor_master_exception"]),
      );
    }
  });

  it("is deterministic across repeated analysis of the same immutable input", () => {
    const first = analyzeAccountsPayable(fixture, { asOfDate: "2027-01-31" });
    const second = analyzeAccountsPayable(fixture, { asOfDate: "2027-01-31" });
    assert.deepEqual(second, first);
  });

  it("abstains on duplicate-document classification when amount evidence is missing", () => {
    const a = { ...fixture[0], source_id: "MISSING-AMOUNT-A", invoice_number: "UNKNOWN-AMOUNT", amount: "" };
    const b = { ...fixture[1], source_id: "MISSING-AMOUNT-B", vendor_id: a.vendor_id, invoice_number: "UNKNOWN-AMOUNT", amount: "100.00" };
    const result = analyzeAccountsPayable([a, b], { asOfDate: "2027-01-31" });
    assert.ok(!result.findings.some((finding) => finding.category === "duplicate_document_conflict"));
    assert.equal(result.evidence_gaps.filter((gap) => gap.rule_id === "AP_DUPLICATE_AMOUNT_COMPARISON").length, 2);
  });

  it("rejects duplicate source IDs and invalid analysis dates", () => {
    assert.throws(() => analyzeAccountsPayable([fixture[0], fixture[0]], { asOfDate: "2027-01-31" }), /unique/i);
    assert.throws(() => analyzeAccountsPayable([], { asOfDate: "not-a-date" }), /valid asOfDate/i);
  });
});
