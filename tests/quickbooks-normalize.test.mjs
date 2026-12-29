import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeQuickBooksRecord, parseQuickBooksNumericValue } from "../lib/integrations/quickbooks/normalize.ts";

describe("QuickBooks numeric normalization", () => {
  it("treats null, empty and non-numeric values as unavailable rather than zero", () => {
    for (const value of [null, undefined, "", "   ", "not-a-number", false, {}]) {
      assert.equal(parseQuickBooksNumericValue(value), null);
    }
  });

  it("preserves an actual zero and parses provider numeric strings", () => {
    assert.equal(parseQuickBooksNumericValue(0), 0);
    assert.equal(parseQuickBooksNumericValue("0.00"), 0);
    assert.equal(parseQuickBooksNumericValue("125.75"), 125.75);
  });

  it("normalizes a versioned vendor master without copying contact PII", () => {
    const result = normalizeQuickBooksRecord("Vendor", {
      Id: "vendor-7",
      DisplayName: "Northwind Supplies",
      CompanyName: "Northwind Supplies Ltd.",
      Active: false,
      Vendor1099: true,
      PrimaryEmailAddr: { Address: "private@example.com" },
    }, "sandbox-realm");
    assert.equal(result.recordStatus, "normalized");
    assert.equal(result.normalizedData.display_name, "Northwind Supplies");
    assert.equal(result.normalizedData.active, false);
    assert.equal(result.normalizedData.vendor_1099, true);
    assert.equal(JSON.stringify(result.normalizedData).includes("private@example.com"), false);
  });

  it("normalizes QuickBooks Department and Class dimensions with hierarchy and lifecycle", () => {
    const department = normalizeQuickBooksRecord("Department", {
      Id: "dept-2", Name: "Operations", FullyQualifiedName: "Corporate:Operations",
      ParentRef: { value: "dept-1" }, Active: true, SubDepartment: true,
    }, "sandbox-realm");
    const klass = normalizeQuickBooksRecord("Class", {
      Id: "class-3", Name: "Field Services", FullyQualifiedName: "Services:Field",
      ParentRef: { value: "class-1" }, Active: false, SubClass: true,
    }, "sandbox-realm");
    assert.equal(department.recordStatus, "normalized");
    assert.equal(department.normalizedData.name, "Operations");
    assert.equal(department.normalizedData.parent_ref, "dept-1");
    assert.equal(department.normalizedData.is_sub_entity, true);
    assert.equal(klass.recordStatus, "normalized");
    assert.equal(klass.normalizedData.active, false);
    assert.equal(klass.normalizedData.fully_qualified_name, "Services:Field");
  });

  it("extracts distinct Class references from expense line details", () => {
    const result = normalizeQuickBooksRecord("Bill", {
      Id: "bill-classes", TxnDate: "2026-12-01", TotalAmt: 175,
      CurrencyRef: { value: "USD" }, Balance: 175,
      Line: [
        { DetailType: "AccountBasedExpenseLineDetail", AccountBasedExpenseLineDetail: { ClassRef: { value: "class-1", name: "Operations" } } },
        { DetailType: "ItemBasedExpenseLineDetail", ItemBasedExpenseLineDetail: { ClassRef: { value: "class-2", name: "Field Services" } } },
        { DetailType: "AccountBasedExpenseLineDetail", AccountBasedExpenseLineDetail: { ClassRef: { value: "class-1", name: "Operations" } } },
      ],
    }, "sandbox-realm");
    assert.deepEqual(result.normalizedData.class_refs, [
      { id: "class-1", name: "Operations" },
      { id: "class-2", name: "Field Services" },
    ]);
  });

  it("normalizes bill expense lines and their source-backed account references", () => {
    const result = normalizeQuickBooksRecord("Bill", {
      Id: "bill-lines", TxnDate: "2026-12-01", TotalAmt: 175,
      CurrencyRef: { value: "USD" }, Balance: 175,
      Line: [
        { Id: "1", LineNum: 1, DetailType: "AccountBasedExpenseLineDetail", Description: "Cloud hosting", Amount: 100,
          AccountBasedExpenseLineDetail: { AccountRef: { value: "acct-1", name: "Software Expense" }, ClassRef: { value: "class-1", name: "Operations" } } },
        { Id: "2", LineNum: 2, DetailType: "AccountBasedExpenseLineDetail", Description: "Consulting", Amount: 75,
          AccountBasedExpenseLineDetail: { AccountRef: { value: "acct-1", name: "Software Expense" }, ClassRef: { value: "class-2", name: "Projects" } } },
      ],
    }, "sandbox-realm");
    assert.equal(result.normalizedData.lines.length, 2);
    assert.equal(result.normalizedData.lines[0].description, "Cloud hosting");
    assert.equal(result.normalizedData.lines[0].account_ref, "acct-1");
    assert.deepEqual(result.normalizedData.account_refs, [
      { id: "acct-1", name: "Software Expense", line_ids: ["1", "2"], amounts: [100, 75] },
    ]);
  });

  it("normalizes a bank account current balance in its home currency", () => {
    const result = normalizeQuickBooksRecord("Account", {
      Id: "bank-1", Name: "Operating Bank", AccountType: "Bank", AcctNum: "1000",
      CurrentBalance: "12500.75", CurrencyRef: { value: "CAD" }, Active: true,
    }, "sandbox-realm", "USD");
    assert.equal(result.recordStatus, "normalized");
    assert.equal(result.normalizedData.current_balance, 12500.75);
    assert.equal(result.normalizedData.currency, "CAD");
  });

  it("quarantines a vendor without a display name", () => {
    const result = normalizeQuickBooksRecord("Vendor", { Id: "vendor-no-name" }, "sandbox-realm");
    assert.equal(result.recordStatus, "quarantined");
    assert.match(result.quarantineReason || "", /display name is missing/);
  });

  it("quarantines a bill with a missing total instead of fabricating a zero-value bill", () => {
    const result = normalizeQuickBooksRecord("Bill", {
      Id: "bill-null-total",
      TxnDate: "2026-12-01",
      TotalAmt: null,
      CurrencyRef: { value: "CAD" },
      Balance: null,
    }, "sandbox-realm");
    assert.equal(result.recordStatus, "quarantined");
    assert.match(result.quarantineReason || "", /total is missing or invalid/);
    assert.deepEqual(result.normalizedData, {});
  });

  it("keeps a null balance unknown while preserving a valid zero total", () => {
    const result = normalizeQuickBooksRecord("Bill", {
      Id: "bill-unknown-balance",
      TxnDate: "2026-12-01",
      TotalAmt: 0,
      CurrencyRef: { value: "CAD" },
      Balance: null,
    }, "sandbox-realm");
    assert.equal(result.recordStatus, "normalized");
    assert.equal(result.normalizedData.total_amount, 0);
    assert.equal(result.normalizedData.balance, null);
  });

  it("quarantines a malformed non-null balance", () => {
    const result = normalizeQuickBooksRecord("Invoice", {
      Id: "invoice-invalid-balance",
      TxnDate: "2026-12-01",
      TotalAmt: "12.50",
      CurrencyRef: { value: "USD" },
      Balance: "unknown",
    }, "sandbox-realm");
    assert.equal(result.recordStatus, "quarantined");
    assert.match(result.quarantineReason || "", /balance is invalid/);
  });
});
