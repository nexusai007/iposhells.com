import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { attachQuickBooksSourceVersions, buildQuickBooksBillGraphRows } from "../lib/intelligence/quickbooks-graph.ts";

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
    assert.equal(vendor?.source_version_id, bill.source_version_id);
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
    assert.equal(graph.relationships[0].to_key, "vendor|connection-1:vendor:VENDOR-7");
  });

  it("links bills to source-backed Department and Class master dimensions", () => {
    const department = {
      ...bill, id: "dept-row", entity_type: "Department", source_record_id: "DEPT-1",
      source_version_id: "55555555-5555-4555-8555-555555555555",
      normalized_data: { name: "Operations", fully_qualified_name: "Corporate:Operations", active: true },
    };
    const klass = {
      ...bill, id: "class-row", entity_type: "Class", source_record_id: "CLASS-1",
      source_version_id: "66666666-6666-4666-8666-666666666666",
      normalized_data: { name: "Field Services", fully_qualified_name: "Services:Field", active: true },
    };
    const assignedBill = {
      ...bill, normalized_data: { ...bill.normalized_data, vendor_ref: "", department_ref: "DEPT-1", class_ref: "CLASS-1" },
    };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [assignedBill, department, klass]);
    assert.ok(graph.entities.some((entity) => entity.entity_type === "department" && entity.display_label === "Operations"));
    assert.ok(graph.entities.some((entity) => entity.entity_type === "class" && entity.display_label === "Field Services"));
    assert.deepEqual(graph.relationships.map((item) => item.relationship_type).sort(), ["bill_class_assignment", "bill_department_assignment"]);
  });

  it("links Bill expense lines to versioned chart-of-accounts masters", () => {
    const account = {
      ...bill, id: "account-row", entity_type: "Account", source_record_id: "ACCOUNT-1",
      source_version_id: "77777777-7777-4777-8777-777777777777",
      normalized_data: { name: "Software Expense", account_type: "Expense", account_sub_type: "SoftwareSubscriptions", active: true },
    };
    const assignedBill = {
      ...bill,
      normalized_data: { ...bill.normalized_data, vendor_ref: "", department_ref: "", class_refs: [],
        account_refs: [{ id: "ACCOUNT-1", name: "Software Expense", line_ids: ["1"], amounts: [125] }] },
    };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [assignedBill, account]);
    const accountNode = graph.entities.find((entity) => entity.entity_type === "account");
    assert.equal(accountNode?.display_label, "Software Expense");
    assert.equal(accountNode?.lifecycle_status, "active");
    const relationship = graph.relationships.find((item) => item.relationship_type === "bill_account_assignment");
    assert.equal(relationship?.to_key, "account|connection-1:account:ACCOUNT-1");
    assert.deepEqual(relationship?.evidence.source_line_ids, ["1"]);
    assert.deepEqual(relationship?.evidence.source_line_amounts, [125]);
    assert.equal(relationship?.evidence.source_master_linked, true);
  });

  it("isolates identical QuickBooks source IDs across different connected companies", () => {
    const firstVendor = {
      ...bill, id: "vendor-row-first", entity_type: "Vendor", source_record_id: "VENDOR-7",
      source_version_id: "99999999-9999-4999-8999-999999999999",
      normalized_data: { display_name: "First Company Vendor", active: true },
    };
    const secondVendor = {
      ...bill, connection_id: "connection-2", id: "vendor-row-second", entity_type: "Vendor",
      source_record_id: "VENDOR-7", source_version_id: "88888888-8888-4888-8888-888888888888",
      normalized_data: { display_name: "Different Company Vendor", active: true },
    };
    const secondBill = { ...bill, connection_id: "connection-2", id: "bill-row-second", source_record_id: "QB-BILL-1",
      normalized_data: { ...bill.normalized_data, vendor_ref: "VENDOR-7" } };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [bill, firstVendor, secondBill, secondVendor]);
    const vendors = graph.entities.filter((entity) => entity.entity_type === "vendor");
    assert.equal(vendors.length, 1 + 1);
    assert.notEqual(vendors[0].canonical_key, vendors[1].canonical_key);
    const links = graph.relationships.filter((item) => item.relationship_type === "bill_vendor_master_link");
    assert.equal(links.length, 2);
    assert.notEqual(links[0].to_key, links[1].to_key);
  });

  it("links a Bill to every distinct line-level Class", () => {
    const assignedBill = {
      ...bill,
      normalized_data: {
        ...bill.normalized_data, vendor_ref: "", department_ref: "",
        class_refs: [{ id: "CLASS-1", name: "Operations" }, { id: "CLASS-2", name: "Field Services" }, { id: "CLASS-1", name: "Operations" }],
      },
    };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [assignedBill]);
    assert.equal(graph.relationships.length, 2);
    assert.deepEqual(graph.relationships.map((item) => item.evidence.source_reference).sort(), ["CLASS-1", "CLASS-2"]);
    assert.ok(graph.entities.some((entity) => entity.display_label === "Operations"));
    assert.ok(graph.entities.some((entity) => entity.display_label === "Field Services"));
  });

  it("keeps an unknown Department or Class as a reference-only node", () => {
    const assignedBill = {
      ...bill, normalized_data: { ...bill.normalized_data, vendor_ref: "", department_ref: "DEPT-UNKNOWN" },
    };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [assignedBill]);
    assert.equal(graph.entities.find((entity) => entity.entity_type === "department_reference")?.lifecycle_status, "unknown");
    assert.equal(graph.relationships[0].relationship_type, "bill_department_assignment");
    assert.equal(graph.relationships[0].evidence.source_master_linked, false);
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


  it("attaches immutable versions by company, entity, record and fingerprint before persistence", () => {
    const rows = [
      { ...bill, record_status: "normalized" },
      { ...bill, connection_id: "connection-2", record_status: "normalized" },
      { ...bill, record_status: "quarantined", source_record_id: "BAD-1" },
    ];
    const versions = [
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", connection_id: "connection-1", entity_type: "Bill", source_record_id: "QB-BILL-1", source_fingerprint: "fingerprint-1", created_at: "2026-10-04T10:00:00.000Z" },
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", connection_id: "connection-2", entity_type: "Bill", source_record_id: "QB-BILL-1", source_fingerprint: "fingerprint-1", created_at: "2026-10-05T10:00:00.000Z" },
    ];
    const attached = attachQuickBooksSourceVersions(rows, versions);
    assert.equal(attached.length, 2);
    assert.equal(attached[0].source_version_id, versions[0].id);
    assert.equal(attached[1].source_version_id, versions[1].id);
    assert.equal(attached[1].source_version_created_at, versions[1].created_at);
  });

  it("fails closed rather than ingesting a normalized QuickBooks row without an immutable version", () => {
    assert.throws(
      () => attachQuickBooksSourceVersions([{ ...bill, record_status: "normalized" }], []),
      /missing immutable source-version provenance/,
    );
  });


  it("creates a source-versioned Invoice node and a reference-only Customer relationship", () => {
    const invoice = {
      ...bill,
      id: "invoice-row-1",
      entity_type: "Invoice",
      source_record_id: "QB-INVOICE-1",
      source_version_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      normalized_data: {
        document_number: "INV-200",
        transaction_date: "2026-10-04T00:00:00.000Z",
        due_date: "2026-10-31T00:00:00.000Z",
        total_amount: 900,
        currency: "CAD",
        balance: 600,
        customer_ref: "CUSTOMER-9",
      },
    };
    const graph = buildQuickBooksBillGraphRows("tenant-1", [invoice]);
    assert.ok(graph.entities.some((entity) => entity.entity_type === "invoice" && entity.source_version_id === invoice.source_version_id));
    const customer = graph.entities.find((entity) => entity.entity_type === "customer_reference");
    assert.equal(customer?.attributes.reference_only, true);
    assert.equal(customer?.source_version_id, invoice.source_version_id);
    assert.equal(graph.relationships[0].relationship_type, "invoice_customer_reference");
    assert.equal(graph.relationships[0].source_version_id, invoice.source_version_id);
  });

  it("does not treat QuickBooks Purchase entities as Bills or purchase orders", () => {
    const graph = buildQuickBooksBillGraphRows("tenant-1", [{ ...bill, entity_type: "Purchase" }]);
    assert.deepEqual(graph, { entities: [], observations: [], relationships: [] });
  });

  it("fails closed if immutable source-version provenance is missing", () => {
    assert.throws(() => buildQuickBooksBillGraphRows("tenant-1", [{ ...bill, source_version_id: undefined }]), /immutable source version/);
  });
});
