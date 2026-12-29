import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { quickBooksEnvironment, quickBooksApiBaseUrl } from "../lib/integrations/quickbooks/oauth.ts";

describe("QuickBooks environment isolation", () => {
  it("defaults missing or unknown configuration to sandbox, never production", () => {
    const prior = process.env.INTUIT_ENVIRONMENT;
    try {
      delete process.env.INTUIT_ENVIRONMENT;
      assert.equal(quickBooksEnvironment(), "sandbox");
      assert.equal(quickBooksApiBaseUrl(), "https://sandbox-quickbooks.api.intuit.com");
      process.env.INTUIT_ENVIRONMENT = "preview";
      assert.equal(quickBooksEnvironment(), "sandbox");
      assert.equal(quickBooksApiBaseUrl(), "https://sandbox-quickbooks.api.intuit.com");
    } finally {
      if (prior === undefined) delete process.env.INTUIT_ENVIRONMENT;
      else process.env.INTUIT_ENVIRONMENT = prior;
    }
  });

  it("uses production endpoints only for an explicit production setting", () => {
    const prior = process.env.INTUIT_ENVIRONMENT;
    try {
      process.env.INTUIT_ENVIRONMENT = "production";
      assert.equal(quickBooksEnvironment(), "production");
      assert.equal(quickBooksApiBaseUrl(), "https://quickbooks.api.intuit.com");
    } finally {
      if (prior === undefined) delete process.env.INTUIT_ENVIRONMENT;
      else process.env.INTUIT_ENVIRONMENT = prior;
    }
  });

  it("keeps sandbox configuration explicit", () => {
    const prior = process.env.INTUIT_ENVIRONMENT;
    try {
      process.env.INTUIT_ENVIRONMENT = "sandbox";
      assert.equal(quickBooksEnvironment(), "sandbox");
      assert.equal(quickBooksApiBaseUrl(), "https://sandbox-quickbooks.api.intuit.com");
    } finally {
      if (prior === undefined) delete process.env.INTUIT_ENVIRONMENT;
      else process.env.INTUIT_ENVIRONMENT = prior;
    }
  });
});
