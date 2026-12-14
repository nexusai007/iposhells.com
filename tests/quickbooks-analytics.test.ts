import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildQuickBooksFindings, type QuickBooksAuditRecord } from "../lib/integrations/quickbooks/analytics.ts";

function source(id: string, entity: string, data: Record<string, unknown>): QuickBooksAuditRecord {
  return {
    id,
    connection_id: "connection-1",
    sync_run_id: "sync-1",
    entity_type: entity,
    source_record_id: id,
    normalized_data: data,
    source_metadata: {},
    source_fingerprint: `fingerprint-${id}`,
  };
}

describe("QuickBooks deterministic analytics", () => {
  it("flags exact duplicate supplier documents with source lineage and a reproducible calculation", () => {
    const records = [
      source("bill-1", "Bill", { vendor_ref: "vendor-1", document_number: "INV-10", total_amount: 250, currency: "CAD" }),
      source("bill-2", "Bill", { vendor_ref: "vendor-1", document_number: "INV-10", total_amount: 250, currency: "CAD" }),
      source("bill-3", "Bill", { vendor_ref: "vendor-2", document_number: "INV-10", total_amount: 250, currency: "CAD" }),
    ];
    const findings = buildQuickBooksFindings(records);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].category, "duplicate_payment_risk");
    assert.equal(findings[0].evidence.amount_at_risk, 250);
    assert.equal((findings[0].evidence.source_refs as unknown[]).length, 2);
    assert.match(String(findings[0].evidence.calculation), /250\.00 CAD/);
  });

  it("flags overdue receivables without calling them savings or bad debt", () => {
    const findings = buildQuickBooksFindings([
      source("invoice-1", "Invoice", {
        due_date: "2026-01-01T00:00:00.000Z",
        balance: 1000,
        currency: "CAD",
      }),
    ], Date.parse("2026-12-01T00:00:00.000Z"));
    assert.equal(findings.length, 1);
    assert.equal(findings[0].category, "receivables_follow_up");
    assert.match(findings[0].description, /outstanding balance/i);
    assert.match(String(findings[0].evidence.assumptions), /not a confirmed bad debt/i);
  });

  it("does not flag records missing reliable duplicate keys", () => {
    const findings = buildQuickBooksFindings([
      source("bill-1", "Bill", { total_amount: 250, currency: "CAD" }),
      source("bill-2", "Bill", { total_amount: 250, currency: "CAD" }),
    ]);
    assert.equal(findings.length, 0);
  });
});
