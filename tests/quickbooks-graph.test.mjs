import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildQuickBooksBillGraphRows } from "../lib/intelligence/quickbooks-graph.ts";

const bill = {
  id: "bill-row-1",
  connection_id: "connection-1",
  sync_run_id: "sync-1",
  entity_type: "Bill",
  source_record_id: "QB-BILL-1",
  source_fingerprint: "fingerprint-1",
  source_version_id: "33333333-3333-4333-8333-333333333333",
  source_version_created_at: "2026-10-04T10:00:00.000Z",
  normalized_data: {
    document_number: "INV-100",
    transaction_date: "2026-10-04T00:00:00.000Z",
    due_date: "2026-10-31T00:00:00.000Z",
    total_amount: 1250,
    currency: "CAD",
    balance: 1250,
    vendor_ref: "VENDOR-7",
  },
  source_metadata: {},
};

describe("QuickBooks operational graph mapping", () => {
  it("creates a bill node, reference-only vendor node, versioned observations and a sourced relationship", () => {
    const graph = buildQuickBooksBillGraphRows("tenant-1", [bill]);
    assert.equal(graph.entities.length, 2);
    assert.equal(graph.observations.length, 2);
    assert.equal(graph.relationships.length, 1);
    const vendor = graph.entities.find((entity) => entity.entity_type === "vendor_reference");
    assert.equal(vendor?.lifecycle_status, "unknown");
    assert.equal(vendor?.attributes.reference_only, true);
    assert.equal(graph.relationships[0].relationship_type, "bill_vendor_reference_observed");
    assert.equal(graph.relationships[0].source_version_id, bill.source_version_id);
  });

  it("uses a versioned vendor master node and links the bill to it", () => {
    const vendor = {
      ...bill,
      id: "vendor-row-7",
      entity_type: "Vendor",
      source_record_id: "VENDOR-7",
      source_fingerprint: "vendor-fingerprint",
      source_version_id: "44444444-4444-4444-8444-444444444444",
      source_version_created_at: "2026-10-03T10:00:00.000Z",
      normalized_data: { display_name: "Northwind Supplies", company_name: "Northwind Supplies Ltd.", active: false, vendor_1099: false },
    };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [bill, vendor]);
    const vendorNode = graph.entities.find((entity) => entity.entity_type === "vendor");
    assert.equal(vendorNode?.display_label, "Northwind Supplies");
    assert.equal(vendorNode?.lifecycle_status, "inactive");
    assert.equal(graph.relationships[0].relationship_type, "bill_vendor_master_link");
    assert.equal(graph.relationships[0].to_key, "vendor|vendor:VENDOR-7");
  });

  it("does not infer a vendor relationship when the Bill has no vendor reference", () => {
    const graph = buildQuickBooksBillGraphRows("tenant-1", [{
      ...bill,
      normalized_data: { ...bill.normalized_data, vendor_ref: "" },
    }]);
    assert.equal(graph.entities.length, 1);
    assert.equal(graph.observations.length, 1);
    assert.equal(graph.relationships.length, 0);
  });

  it("does not treat QuickBooks Purchase entities as Bills or purchase orders", () => {
    const graph = buildQuickBooksBillGraphRows("tenant-1", [{ ...bill, entity_type: "Purchase" }]);
    assert.deepEqual(graph, { entities: [], observations: [], relationships: [] });
  });

  it("fails closed if immutable source-version provenance is missing", () => {
    assert.throws(() => buildQuickBooksBillGraphRows("tenant-1", [{ ...bill, source_version_id: undefined }]), /immutable source version/);
  });
});
