import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fixture from "./fixtures/quickbooks-sandbox-company-us-594a.json" with { type: "json" };
import { normalizeQuickBooksRecord } from "../lib/integrations/quickbooks/normalize.ts";
import { mapQuickBooksBillsToAP } from "../lib/finance/ap/quickbooks-adapter.ts";

const entityNames = ["Account", "Vendor", "Department", "Class", "Bill", "Invoice", "Purchase"];

function normalizedRecords() {
  return entityNames.flatMap((entity) => fixture.records[entity].map((raw) => ({
    entity,
    normalized: normalizeQuickBooksRecord(entity, raw, fixture.company_realm_id, "USD"),
  })));
}

describe("synthetic Intuit sandbox company fixture", () => {
  it("normalizes every supported entity without quarantining the representative records", () => {
    assert.equal(fixture.synthetic, true);
    assert.equal(fixture.environment, "sandbox");
    const records = normalizedRecords();
    assert.equal(records.length, 7);
    for (const { entity, normalized } of records) {
      assert.equal(normalized.recordStatus, "normalized", entity + " should normalize");
      assert.equal(normalized.normalizedData.entity_type, entity);
      assert.equal(normalized.sourceMetadata.realm_id, fixture.company_realm_id);
    }
  });

  it("preserves Bill-to-Vendor, Account, Department and Class references with line evidence", () => {
    const records = normalizedRecords();
    const bill = records.find((item) => item.entity === "Bill").normalized.normalizedData;
    assert.equal(bill.total_amount, 1250);
    assert.equal(bill.currency, "USD");
    assert.equal(bill.vendor_ref, "12");
    assert.equal(bill.department_ref, "3");
    assert.deepEqual(bill.account_refs, [{ id: "41", name: "Office Supplies", line_ids: ["1"], amounts: [1250] }]);
    assert.deepEqual(bill.class_refs, [{ id: "4", name: "Corporate Services" }]);
  });

  it("maps only the Bill into AP controls and joins its versioned vendor master", () => {
    const records = normalizedRecords();
    const bill = records.find((item) => item.entity === "Bill").normalized;
    const vendor = records.find((item) => item.entity === "Vendor").normalized;
    const [mapped] = mapQuickBooksBillsToAP([
      { id: "fixture-bill", connection_id: "fixture-connection", entity_type: "Bill", source_record_id: bill.sourceRecordId, source_fingerprint: bill.sourceFingerprint, source_version_id: "fixture-bill-version", normalized_data: bill.normalizedData },
      { id: "fixture-vendor", connection_id: "fixture-connection", entity_type: "Vendor", source_record_id: vendor.sourceRecordId, source_fingerprint: vendor.sourceFingerprint, source_version_id: "fixture-vendor-version", normalized_data: vendor.normalizedData },
    ]);
    assert.equal(mapped.amount, 1250);
    assert.equal(mapped.outstanding_balance, 1250);
    assert.equal(mapped.vendor_status, "active");
    assert.equal(mapped.evidence.vendor_master_available, true);
    assert.equal(mapped.evidence.vendor_master_source_version_id, "fixture-vendor-version");
  });

  it("does not persist the synthetic vendor email address in normalized source data", () => {
    const vendor = normalizedRecords().find((item) => item.entity === "Vendor").normalized;
    assert.equal(JSON.stringify(vendor.normalizedData).includes("fixture-private@example.invalid"), false);
  });
});
