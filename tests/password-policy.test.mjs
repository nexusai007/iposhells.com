import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateCustomerPassword } from "../lib/auth/password-policy.ts";

describe("customer password policy", () => {
  it("accepts a 10+ character password with mixed case, number and symbol", () => {
    assert.equal(validateCustomerPassword("StrongPass9!"), null);
  });
  it("rejects short passwords", () => {
    assert.match(validateCustomerPassword("Short9!"), /10 characters/);
  });
  it("requires lowercase, uppercase, number and symbol", () => {
    assert.match(validateCustomerPassword("ALLUPPERCASE9!"), /lowercase/);
    assert.match(validateCustomerPassword("alllowercase9!"), /uppercase/);
    assert.match(validateCustomerPassword("NoNumberHere!"), /number/);
    assert.match(validateCustomerPassword("NoSymbol1234"), /symbol/);\n    assert.match(validateCustomerPassword("NoSymbol1234 "), /symbol/);
  });
});
