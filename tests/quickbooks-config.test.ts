import test from "node:test";
import assert from "node:assert/strict";
import { getQuickBooksConfiguration } from "../lib/integrations/quickbooks/config.ts";

test("QuickBooks production requires all OAuth and webhook credentials and explicit production mode", () => {
  const result = getQuickBooksConfiguration({
    INTUIT_CLIENT_ID: "client",
    INTUIT_CLIENT_SECRET: "secret",
    INTUIT_REDIRECT_URI: "https://runaudit.io/api/integrations/quickbooks/callback",
    INTUIT_WEBHOOK_VERIFIER_TOKEN: "verifier",
    INTUIT_ENVIRONMENT: "production"
  });
  assert.equal(result.configured, true);
  assert.equal(result.environment, "production");
  assert.deepEqual(result.missing, []);
});

test("QuickBooks production reports missing configuration without exposing secret values", () => {
  const result = getQuickBooksConfiguration({}, "production");
  assert.equal(result.configured, false);
  assert.ok(result.missing.includes("INTUIT_CLIENT_SECRET"));
  assert.ok(result.missing.includes("INTUIT_ENVIRONMENT=production"));
  assert.equal(JSON.stringify(result).includes("secret"), false);
});

test("QuickBooks sandbox remains available to non-production deployments", () => {
  const result = getQuickBooksConfiguration({
    INTUIT_CLIENT_ID: "client",
    INTUIT_CLIENT_SECRET: "secret",
    INTUIT_REDIRECT_URI: "https://preview.example/api/integrations/quickbooks/callback",
    INTUIT_WEBHOOK_VERIFIER_TOKEN: "verifier",
    INTUIT_ENVIRONMENT: "sandbox"
  }, "preview");
  assert.equal(result.configured, true);
  assert.equal(result.environment, "sandbox");
});
