import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeQuickBooksRecord } from "../lib/integrations/quickbooks/normalize.ts";
import {
  createQuickBooksAuthorizationUrl,
  parseQuickBooksTokenResponse,
  quickBooksApiBaseUrl,
} from "../lib/integrations/quickbooks/oauth.ts";

describe("QuickBooks OAuth primitives", () => {
  it("builds an authorization URL with a one-time state and accounting scope", () => {
    process.env.INTUIT_CLIENT_ID = "test-client";
    process.env.INTUIT_REDIRECT_URI = "https://example.test/api/integrations/quickbooks/callback";
    const url = new URL(createQuickBooksAuthorizationUrl("state-value"));
    assert.equal(url.origin, "https://appcenter.intuit.com");
    assert.equal(url.searchParams.get("client_id"), "test-client");
    assert.equal(url.searchParams.get("state"), "state-value");
    assert.equal(url.searchParams.get("scope"), "com.intuit.quickbooks.accounting");
  });

  it("parses required tokens and computes expiry timestamps", () => {
    const tokens = parseQuickBooksTokenResponse({
      access_token: "access-token-value",
      refresh_token: "refresh-token-value",
      token_type: "bearer",
      expires_in: 3600,
      x_refresh_token_expires_in: 8640000,
    }, 1000);
    assert.equal(tokens.access_token_expires_at, new Date(3601000).toISOString());
    assert.equal(tokens.refresh_token_expires_at, new Date(8640001000).toISOString());
    const hardExpiry = parseQuickBooksTokenResponse({
      access_token: "access-token-value",
      refresh_token: "refresh-token-value",
      expires_in: 3600,
      x_refresh_token_expires_in: 8640000,
      x_refresh_token_hard_expires_in: 157680000,
    }, 1000);
    assert.equal(hardExpiry.refresh_token_hard_expires_at, new Date(157680001000).toISOString());
    assert.throws(() => parseQuickBooksTokenResponse({ access_token: "short" }), /missing required/i);
  });

  it("defaults to sandbox API and only selects production explicitly", () => {
    delete process.env.INTUIT_ENVIRONMENT;
    assert.equal(quickBooksApiBaseUrl(), "https://sandbox-quickbooks.api.intuit.com");
    process.env.INTUIT_ENVIRONMENT = "production";
    assert.equal(quickBooksApiBaseUrl(), "https://quickbooks.api.intuit.com");
    delete process.env.INTUIT_ENVIRONMENT;
  });
});

describe("QuickBooks source normalization and quarantine", () => {
  it("normalizes a supported chart-of-accounts record", () => {
    const result = normalizeQuickBooksRecord("Account", {
      Id: "10",
      Name: "Operating Bank",
      AccountType: "Bank",
      AccountSubType: "Checking",
      Active: true,
      MetaData: { LastUpdatedTime: "2026-12-01T12:00:00Z" },
    }, "12345");
    assert.equal(result.recordStatus, "normalized");
    assert.equal(result.normalizedData.account_type, "Bank");
    assert.equal(result.sourceMetadata.realm_id, "12345");
  });

  it("marks inactive accounts as archived and CDC tombstones as deleted", () => {
    const archived = normalizeQuickBooksRecord("Account", {
      Id: "12", Name: "Closed Account", AccountType: "Bank", Active: false,
    }, "12345");
    const deleted = normalizeQuickBooksRecord("Invoice", {
      Id: "503", status: "Deleted",
    }, "12345");
    assert.equal(archived.recordStatus, "archived");
    assert.equal(deleted.recordStatus, "deleted");
  });

  it("quarantines unknown account types instead of guessing a mapping", () => {
    const result = normalizeQuickBooksRecord("Account", {
      Id: "11", Name: "Special Ledger", AccountType: "CustomMysteryType",
    }, "12345");
    assert.equal(result.recordStatus, "quarantined");
    assert.match(result.quarantineReason || "", /not mapped/i);
  });

  it("normalizes transaction totals with an explicit currency", () => {
    const result = normalizeQuickBooksRecord("Invoice", {
      Id: "500", TxnDate: "2026-11-30", TotalAmt: 125.5,
      CurrencyRef: { value: "CAD" }, DocNumber: "INV-500",
      MetaData: { LastUpdatedTime: "2026-12-01T12:00:00Z" },
    }, "12345");
    assert.equal(result.recordStatus, "normalized");
    assert.equal(result.normalizedData.total_amount, 125.5);
    assert.equal(result.normalizedData.currency, "CAD");
  });

  it("uses the verified company home currency when a transaction omits CurrencyRef", () => {
    const result = normalizeQuickBooksRecord("Invoice", {
      Id: "502", TxnDate: "2026-11-30", TotalAmt: 125.5,
    }, "12345", "CAD");
    assert.equal(result.recordStatus, "normalized");
    assert.equal(result.normalizedData.currency, "CAD");
  });

  it("does not assume a home currency or retain customer names in source metadata", () => {
    const result = normalizeQuickBooksRecord("Invoice", {
      Id: "501", TxnDate: "2026-11-30", TotalAmt: 125.5,
      CustomerRef: { value: "customer-id", name: "Private Customer Name" },
    }, "12345");
    assert.equal(result.recordStatus, "quarantined");
    assert.match(result.quarantineReason || "", /currency/i);
    assert.equal(JSON.stringify(result.sourceMetadata).includes("Private Customer Name"), false);
  });
});
