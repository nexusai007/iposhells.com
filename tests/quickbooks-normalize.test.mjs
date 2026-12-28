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
