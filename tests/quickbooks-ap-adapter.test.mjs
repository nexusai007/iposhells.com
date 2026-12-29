import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapQuickBooksBillsToAP } from "../lib/finance/ap/quickbooks-adapter.ts";
import { analyzeAccountsPayable } from "../lib/finance/ap/analyze.ts";

const base = {
  id: "row-bill-1",
  connection_id: "connection-1",
  sync_run_id: "sync-1",
  entity_type: "Bill",
  source_record_id: "QB-BILL-1",
  source_fingerprint: "fingerprint-1",
  source_version_id: "version-1",
  normalized_data: {
    entity_type: "Bill",
    source_id: "QB-BILL-1",
    transaction_date: "2026-10-04T00:00:00.000Z",
    total_amount: 1250,
    currency: "CAD",
    document_number: "INV-100",
    due_date: "2026-10-31T00:00:00.000Z",
    balance: 1250,
    vendor_ref: "VENDOR-7",
  },
};

describe("QuickBooks Bill to AP evidence adapter", () => {
  it("maps the existing normalized Bill contract and preserves open balance", () => {
    const [mapped] = mapQuickBooksBillsToAP([base]);
    assert.equal(mapped.source_id, "version-1");
    assert.equal(mapped.vendor_id, "VENDOR-7");
    assert.equal(mapped.invoice_number, "INV-100");
    assert.equal(mapped.amount, 1250);
    assert.equal(mapped.outstanding_balance, 1250);
    assert.equal(mapped.evidence?.payment_status_available, true);
    assert.equal(mapped.evidence?.po_available, false);
    assert.equal(mapped.evidence?.receipt_available, false);
  });

  it("does not misclassify QuickBooks Purchase records as purchase orders or AP bills", () => {
    assert.deepEqual(mapQuickBooksBillsToAP([{ ...base, entity_type: "Purchase" }]), []);
  });

  it("flags overdue bills only when a positive outstanding balance is evidenced", () => {
    const [mapped] = mapQuickBooksBillsToAP([base]);
    const result = analyzeAccountsPayable([mapped], { asOfDate: "2026-11-10" });
    assert.ok(result.findings.some((finding) => finding.rule_id === "AP_OVERDUE_UNPAID"));
    assert.ok(result.evidence_gaps.some((gap) => gap.rule_id === "AP_PO_AMOUNT_MATCH"));
    assert.ok(result.evidence_gaps.some((gap) => gap.rule_id === "AP_RECEIPT_EVIDENCE"));
    assert.ok(result.evidence_gaps.some((gap) => gap.rule_id === "AP_APPROVAL_CYCLE_TIME"));
    assert.ok(result.evidence_gaps.some((gap) => gap.rule_id === "AP_VENDOR_MASTER_STATUS"));
  });

  it("joins inactive vendor master status and preserves its source version", () => {
    const vendor = {
      ...base,
      id: "row-vendor-7",
      entity_type: "Vendor",
      source_record_id: "VENDOR-7",
      source_version_id: "vendor-version-7",
      normalized_data: { display_name: "Northwind Supplies", active: false },
    };
    const [mapped] = mapQuickBooksBillsToAP([base, vendor]);
    assert.equal(mapped.vendor_status, "inactive");
    assert.equal(mapped.evidence?.vendor_master_available, true);
    assert.equal(mapped.evidence?.vendor_master_source_version_id, "vendor-version-7");
    const result = analyzeAccountsPayable([mapped], { asOfDate: "2026-11-10" });
    const finding = result.findings.find((item) => item.rule_id === "AP_INACTIVE_VENDOR");
    assert.ok(finding);
    assert.equal(finding?.evidence.vendor_master_source_version_id, "vendor-version-7");
  });

  it("does not call a zero-balance bill overdue when settlement date is absent", () => {
    const [mapped] = mapQuickBooksBillsToAP([{
      ...base,
      normalized_data: { ...base.normalized_data, balance: 0 },
    }]);
    const result = analyzeAccountsPayable([mapped], { asOfDate: "2026-11-10" });
    assert.ok(!result.findings.some((finding) => finding.rule_id === "AP_OVERDUE_UNPAID"));
    assert.ok(result.evidence_gaps.some((gap) => gap.rule_id === "AP_PAYMENT_SETTLEMENT_DATE"));
  });
});
