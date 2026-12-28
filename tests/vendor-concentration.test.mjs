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

  it("handles zero-value bills without division errors", () => {
    const result = buildVendorConcentration([
      { entity_type: "Bill", source_record_id: "b1", normalized_data: { vendor_ref: "v1", currency: "JPY", total_amount: 0 } },
    ]);
    assert.equal(result[0].total_bill_amount_minor_units, 0);
    assert.equal(result[0].top_vendors[0].share_percent, 0);
  });
});
