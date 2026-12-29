import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFinancialExposure } from "../lib/intelligence/financial-exposure.ts";

describe("source-backed financial exposure", () => {
  it("separates AP, AR and reported bank balances by currency", () => {
    const result = buildFinancialExposure({
      asOf: "2026-12-29T12:00:00.000Z",
      transactions: [
        { entity_type: "Bill", company_label: "North Division", source_record_id: "B1", source_version_id: "v1", currency: "CAD", due_date: "2026-12-01", outstanding_balance: 1000 },
        { entity_type: "Invoice", company_label: "North Division", source_record_id: "I1", source_version_id: "v2", currency: "CAD", due_date: "2026-12-10", outstanding_balance: 1500 },
        { entity_type: "Invoice", company_label: "North Division", source_record_id: "I3", source_version_id: "v6", currency: "CAD", due_date: "2026-12-29T00:00:00.000Z", outstanding_balance: 300 },
        { entity_type: "Invoice", company_label: "North Division", source_record_id: "I2", source_version_id: "v3", currency: "USD", due_date: "2026-12-20", outstanding_balance: 200 },
      ],
      accounts: [
        { company_label: "North Division", source_record_id: "A1", source_version_id: "v4", account_type: "Bank", currency: "CAD", current_balance: 5000 },
        { company_label: "North Division", source_record_id: "A2", source_version_id: "v5", account_type: "Expense", currency: "CAD", current_balance: 9000 },
        { company_label: "South Division", source_record_id: "A3", source_version_id: "v7", account_type: "Bank", currency: "CAD", current_balance: 2000 },
      ],
    });
    const cad = result.currency_breakdown.find((item) => item.currency === "CAD" && item.company_label === "North Division");
    const southCad = result.currency_breakdown.find((item) => item.currency === "CAD" && item.company_label === "South Division");
    const usd = result.currency_breakdown.find((item) => item.currency === "USD" && item.company_label === "North Division");
    assert.equal(cad?.receivables_outstanding, 1800);
    assert.equal(cad?.receivables_overdue, 1500);
    assert.equal(cad?.payables_outstanding, 1000);
    assert.equal(cad?.payables_overdue, 1000);
    assert.equal(cad?.reported_bank_account_balance, 5000);
    assert.equal(cad?.net_document_exposure, 800);
    assert.equal(southCad?.reported_bank_account_balance, 2000);
    assert.equal(southCad?.net_document_exposure, 0);
    assert.equal(usd?.receivables_outstanding, 200);
    assert.equal(usd?.reported_bank_account_balance, 0);
    assert.equal(result.coverage.source_versions_linked, 6);
  });

  it("never treats a missing outstanding balance as unpaid total amount", () => {
    const result = buildFinancialExposure({
      transactions: [{ entity_type: "Bill", source_record_id: "B1", source_version_id: null, currency: "CAD", due_date: "2026-12-01", outstanding_balance: null }],
      accounts: [], asOf: "2026-12-29T12:00:00.000Z",
    });
    assert.equal(result.currency_breakdown.length, 1);
    assert.equal(result.currency_breakdown[0].currency, "CAD");
    assert.equal(result.currency_breakdown[0].payables_outstanding, 0);
    assert.equal(result.coverage.missing_balance_or_currency, 1);
  });

  it("does not combine currencies and marks truncated source coverage", () => {
    const result = buildFinancialExposure({
      transactions: [
        { entity_type: "Bill", source_record_id: "B1", source_version_id: "v1", currency: "CAD", due_date: null, outstanding_balance: 1 },
        { entity_type: "Invoice", source_record_id: "I1", source_version_id: "v2", currency: "USD", due_date: null, outstanding_balance: 1 },
      ], accounts: [], truncated: true,
    });
    assert.deepEqual(result.currency_breakdown.map((item) => item.currency), ["CAD", "USD"]);
    assert.equal(result.coverage.truncated, true);
  });

  it("rejects an invalid reference timestamp", () => {
    assert.throws(() => buildFinancialExposure({ transactions: [], accounts: [], asOf: "invalid" }), /valid financial-exposure reference time/);
  });
});
