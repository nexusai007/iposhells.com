import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildReferenceDataset } from "../scripts/generate-ap-reference.mjs";

describe("synthetic AP reference benchmark", () => {
  it("keeps the committed JSONL fixture byte-for-byte aligned with the deterministic generator", () => {
    const fixture = readFileSync(new URL("./fixtures/ap-reference-2026.jsonl", import.meta.url), "utf8");
    const generated = buildReferenceDataset().map((row) => JSON.stringify({
      ...row,
      benchmark_version: "ap-reference-v1",
      synthetic: true,
      truth_scope: "fixture_ground_truth_not_customer_evidence",
    })).join("\\n") + "\\n";
    assert.equal(fixture, generated);
  });

  it("generates 12 months of deterministic, explicitly synthetic records", () => {
    const a = buildReferenceDataset();
    const b = buildReferenceDataset();
    assert.equal(a.length, 144);
    assert.deepEqual(a, b);
    assert.ok(a.every((row) => row.synthetic === true));
    assert.equal(new Set(a.map((row) => row.source_id)).size, a.length);
    assert.deepEqual([...new Set(a.map((row) => row.period))].length, 12);
  });

  it("contains known exception classes and clean comparators", () => {
    const rows = buildReferenceDataset();
    const labels = new Set(rows.flatMap((row) => row.expected_labels));
    for (const label of [
      "clean", "duplicate_invoice", "po_amount_mismatch",
      "missing_receipt_evidence", "approval_bottleneck",
      "overdue_payment", "vendor_master_exception",
    ]) assert.ok(labels.has(label), `missing benchmark label: ${label}`);
  });

  it("does not equate duplicate exposure with realized savings", () => {
    const duplicates = buildReferenceDataset().filter((row) => row.expected_labels.includes("duplicate_invoice"));
    assert.equal(duplicates.length, 24);
    assert.ok(duplicates.every((row) => row.paid_at !== null));
    for (const row of duplicates.filter((item) => item.duplicate_of)) {
      const original = duplicates.find((item) => item.source_id === row.duplicate_of);
      assert.ok(original);
      assert.equal(row.vendor_id, original.vendor_id);
      assert.equal(row.invoice_number, original.invoice_number);
      assert.equal(row.amount, original.amount);
    }
    assert.ok(duplicates.every((row) => !("realized_savings" in row)));
  });

  it("keeps missing receipt and approval evidence explicit", () => {
    const rows = buildReferenceDataset();
    const missingReceipt = rows.filter((row) => row.expected_labels.includes("missing_receipt_evidence"));
    assert.equal(missingReceipt.length, 12);
    assert.ok(missingReceipt.every((row) => row.evidence.receipt_available));
    const approvalCases = rows.filter((row) => row.expected_labels.includes("approval_bottleneck"));
    assert.ok(approvalCases.every((row) => row.evidence.approval_history_available));
  });

  it("uses valid dates, CAD amounts and stable source references", () => {
    for (const row of buildReferenceDataset()) {
      assert.match(row.period, /^2026-\d{2}$/);
      assert.match(row.currency, /^[A-Z]{3}$/);
      assert.ok(Number.isFinite(Number(row.amount)) && Number(row.amount) >= 0);
      assert.ok(!Number.isNaN(Date.parse(row.invoice_date)));
      assert.ok(!Number.isNaN(Date.parse(row.due_date)));
      assert.ok(row.source_id.startsWith("AP-"));
    }
  });
});
