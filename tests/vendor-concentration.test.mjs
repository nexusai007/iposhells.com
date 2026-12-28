import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildVendorConcentration } from "../lib/intelligence/vendor-concentration.ts";

describe("vendor concentration intelligence", () => {
  it("ranks recorded Bill amounts by vendor and currency without FX conversion", () => {
    const result = buildVendorConcentration([
      { entity_type: "Bill", source_record_id: "b1", normalized_data: { vendor_ref: "v1", currency: "CAD", total_amount: 100 } },
      { entity_type: "Bill", source_record_id: "b2", normalized_data: { vendor_ref: "v1", currency: "CAD", total_amount: 50 } },
      { entity_type: "Bill", source_record_id: "b3", normalized_data: { vendor_ref: "v2", currency: "CAD", total_amount: 50 } },
      { entity_type: "Bill", source_record_id: "b4", normalized_data: { vendor_ref: "v1", currency: "USD", total_amount: 25 } },
      { entity_type: "Vendor", source_record_id: "v1", normalized_data: { display_name: "Northwind Supplies", active: true } },
      { entity_type: "Vendor", source_record_id: "v2", normalized_data: { display_name: "Contoso Parts", active: false } },
    ]);
    assert.equal(result.length, 2);
    const cad = result.find((item) => item.currency === "CAD");
    assert.equal(cad?.total_bill_amount_minor_units, 20000);
    assert.equal(cad?.bill_count, 3);
    assert.equal(cad?.top_vendors[0].display_name, "Northwind Supplies");
    assert.equal(cad?.top_vendors[0].share_percent, 75);
    assert.equal(cad?.top_vendors[1].active, false);
    const usd = result.find((item) => item.currency === "USD");
    assert.equal(usd?.total_bill_amount_minor_units, 2500);
  });

  it("does not fabricate vendor names or include invalid amounts and missing references", () => {
    const result = buildVendorConcentration([
      { entity_type: "Bill", source_record_id: "b1", normalized_data: { vendor_ref: "v-unknown", currency: "CAD", total_amount: 12.5 } },
      { entity_type: "Bill", source_record_id: "b2", normalized_data: { vendor_ref: "v-unknown", currency: "CAD", total_amount: "not-a-number" } },
      { entity_type: "Bill", source_record_id: "b3", normalized_data: { currency: "CAD", total_amount: 900 } },
    ]);
    assert.equal(result[0].total_bill_amount_minor_units, 1250);
    assert.equal(result[0].top_vendors[0].display_name, "Vendor v-unknown");
    assert.equal(result[0].top_vendors[0].active, null);
  });

  it("reports outstanding and overdue balances only when balance and due-date evidence exist", () => {
    const result = buildVendorConcentration([
      { entity_type: "Bill", source_record_id: "b1", normalized_data: { vendor_ref: "v1", currency: "CAD", total_amount: 100, balance: 25, due_date: "2026-10-01" } },
      { entity_type: "Bill", source_record_id: "b2", normalized_data: { vendor_ref: "v2", currency: "CAD", total_amount: 50, balance: 0, due_date: "2026-10-01" } },
      { entity_type: "Bill", source_record_id: "b3", normalized_data: { vendor_ref: "v3", currency: "CAD", total_amount: 10, balance: null, due_date: "2026-10-01" } },
    ], "2026-12-01T00:00:00.000Z");
    assert.equal(result[0].outstanding_balance_minor_units, 2500);
    assert.equal(result[0].overdue_balance_minor_units, 2500);
    assert.equal(result[0].bills_with_known_balance, 2);
    assert.equal(result[0].bills_with_unknown_balance, 1);
    assert.equal(result[0].top_vendors.find((vendor) => vendor.vendor_reference === "v1")?.overdue_minor_units, 2500);
  });

  it("keeps identical vendor IDs separate across connected QuickBooks companies", () => {
    const result = buildVendorConcentration([
      { entity_type: "Bill", source_record_id: "b1", connection_id: "company-1", connection_label: "North Division", normalized_data: { vendor_ref: "7", currency: "CAD", total_amount: 100 } },
      { entity_type: "Bill", source_record_id: "b2", connection_id: "company-2", connection_label: "South Division", normalized_data: { vendor_ref: "7", currency: "CAD", total_amount: 50 } },
      { entity_type: "Vendor", source_record_id: "7", connection_id: "company-1", connection_label: "North Division", normalized_data: { display_name: "Northwind", active: true } },
      { entity_type: "Vendor", source_record_id: "7", connection_id: "company-2", connection_label: "South Division", normalized_data: { display_name: "Contoso", active: false } },
    ]);
    assert.equal(result[0].total_bill_amount_minor_units, 15000);
    assert.equal(result[0].top_vendors.length, 2);
    assert.deepEqual(result[0].top_vendors.map((vendor) => vendor.display_name).sort(), ["Contoso", "Northwind"]);
    assert.deepEqual(result[0].top_vendors.map((vendor) => vendor.company_label).sort(), ["North Division", "South Division"]);
  });

  it("handles zero-value bills without division errors", () => {
    const result = buildVendorConcentration([
      { entity_type: "Bill", source_record_id: "b1", normalized_data: { vendor_ref: "v1", currency: "JPY", total_amount: 0 } },
    ]);
    assert.equal(result[0].total_bill_amount_minor_units, 0);
    assert.equal(result[0].top_vendors[0].share_percent, 0);
  });
});
