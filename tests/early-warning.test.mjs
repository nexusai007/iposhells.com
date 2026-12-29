import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildEarlyWarnings } from "../lib/intelligence/early-warning.ts";
const baseBill = { id:"bill-row-1", connection_id:"company-1", company_label:"North Division", source_record_id:"bill-1", source_version_id:"version-1", vendor_reference:"vendor-1", vendor_name:"Northwind Supplies", currency:"CAD", due_date:"2026-11-01", outstanding_balance:1250, observed_at:"2026-12-01T00:00:00.000Z" };
describe("evidence-backed early-warning indicators", () => {
  it("raises a critical overdue indicator only for a positive balance with an overdue due date", () => {
    const warnings=buildEarlyWarnings({bills:[baseBill,{...baseBill,source_record_id:"paid-bill",outstanding_balance:0}],vendorConcentration:[],connections:[],asOf:"2026-12-28T00:00:00.000Z"});
    assert.equal(warnings.length,1); assert.equal(warnings[0].severity,"critical"); assert.equal(warnings[0].source_refs[0].source_version_id,"version-1"); assert.equal(warnings[0].classification,"rule_based_indicator");
  });
  it("does not infer overdue exposure when balance, due date or currency is unknown", () => {
    const warnings=buildEarlyWarnings({bills:[{...baseBill,outstanding_balance:null},{...baseBill,due_date:null},{...baseBill,currency:null}],vendorConcentration:[],connections:[],asOf:"2026-12-28T00:00:00.000Z"});
    assert.deepEqual(warnings,[]);
  });

  it("raises a source-referenced overdue receivables warning only for positive invoice balances", () => {
    const invoice = {
      id: "invoice-row-1", connection_id: "company-1", company_label: "North Division",
      source_record_id: "invoice-1", source_version_id: "invoice-version-1",
      customer_reference: "customer-7", currency: "CAD", due_date: "2026-11-01",
      outstanding_balance: 750, observed_at: "2026-12-01T00:00:00.000Z",
    };
    const warnings = buildEarlyWarnings({
      bills: [],
      invoices: [invoice, { ...invoice, source_record_id: "paid-invoice", outstanding_balance: 0 }],
      vendorConcentration: [],
      connections: [],
      asOf: "2026-12-28T00:00:00.000Z",
    });
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].category, "accounts_receivable");
    assert.equal(warnings[0].severity, "critical");
    assert.equal(warnings[0].rule_version, "ar-early-warning-v1");
    assert.equal(warnings[0].source_refs[0].source_version_id, "invoice-version-1");
  });

  it("does not mark an invoice overdue on its due date", () => {
    const warnings = buildEarlyWarnings({
      bills: [],
      invoices: [{
        id: "invoice-today", connection_id: "company-1", company_label: "North Division",
        source_record_id: "invoice-today", source_version_id: "v-today",
        customer_reference: "customer-1", currency: "CAD", due_date: "2026-12-28T00:00:00.000Z",
        outstanding_balance: 100, observed_at: null,
      }],
      vendorConcentration: [], connections: [], asOf: "2026-12-28T23:59:00.000Z",
    });
    assert.deepEqual(warnings, []);
  });

  it("raises concentration only when the supplier has at least 50 percent and three bills", () => {
    const warnings=buildEarlyWarnings({bills:[1,2,3].map(n=>({...baseBill,source_record_id:"bill-"+n})),vendorConcentration:[{currency:"CAD",top_vendors:[{vendor_reference:"vendor-1",company_label:"North Division",display_name:"Northwind Supplies",bill_count:3,share_percent:72}]}],connections:[],asOf:"2026-12-28T00:00:00.000Z"});
    const warning=warnings.find(item=>item.category==="vendor_concentration"); assert.ok(warning); assert.equal(warning.severity,"high"); assert.equal(warning.source_refs.length,3);
  });
  it("flags stale synchronization without claiming a forecast", () => {
    const warnings=buildEarlyWarnings({bills:[],vendorConcentration:[],connections:[{id:"company-1",display_name:"North Division",status:"connected",last_synced_at:"2026-12-01T00:00:00.000Z"}],asOf:"2026-12-28T00:00:00.000Z"});
    assert.equal(warnings.length,1); assert.equal(warnings[0].category,"source_freshness"); assert.match(warnings[0].summary,/may not reflect recent activity/); assert.equal(warnings[0].classification,"rule_based_indicator");
  });
  it("keeps warnings in stable severity order and never promotes missing evidence", () => {
    const warnings=buildEarlyWarnings({bills:[{...baseBill,source_record_id:"short",due_date:"2026-12-25"},{...baseBill,source_record_id:"long",due_date:"2026-10-01"}],vendorConcentration:[],connections:[],asOf:"2026-12-28T00:00:00.000Z"});
    assert.deepEqual(warnings.map(item=>item.severity),["critical","medium"]); assert.ok(warnings.every(item=>item.review_required));
  });
});
