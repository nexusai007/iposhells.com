import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getRiskEventChargeId,
  getRiskEventCustomerIdFromPayload,
} from "../lib/stripe-risk-events.ts";

describe("Stripe risk-event reference extraction", () => {
  it("uses the Charge and customer already present in charge.refunded", () => {
    const charge = { id: "ch_refunded", customer: { id: "cus_run_audit" } };
    assert.equal(getRiskEventChargeId("charge.refunded", charge), "ch_refunded");
    assert.equal(getRiskEventCustomerIdFromPayload("charge.refunded", charge), "cus_run_audit");
  });

  it("supports string customer references in charge.refunded", () => {
    const charge = { id: "ch_refunded", customer: "cus_run_audit" };
    assert.equal(getRiskEventCustomerIdFromPayload("charge.refunded", charge), "cus_run_audit");
  });

  it("leaves dispute and early-fraud customer resolution to the charge lookup", () => {
    const dispute = { id: "dp_123", charge: { id: "ch_123" } };
    assert.equal(getRiskEventChargeId("charge.dispute.created", dispute), "ch_123");
    assert.equal(getRiskEventCustomerIdFromPayload("charge.dispute.created", dispute), null);
  });

  it("rejects missing or malformed references", () => {
    assert.equal(getRiskEventChargeId("charge.refunded", {}), null);
    assert.equal(getRiskEventCustomerIdFromPayload("charge.refunded", { customer: null }), null);
  });
});
