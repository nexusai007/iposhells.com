import test from "node:test";
import assert from "node:assert/strict";
import { PLANS, getPlan } from "../lib/catalog.ts";
import { STRIPE_PAYMENT_LINKS, STRIPE_TEST_PAYMENT_LINKS } from "../lib/stripe-payment-links.ts";

test("catalog exposes exactly the three approved packages", () => {
  assert.deepEqual(PLANS.map((plan) => plan.id), [
    "core-ops-controls",
    "finance-data-governance",
    "enterprise-suite",
  ]);
  assert.equal(new Set(PLANS.map((plan) => plan.id)).size, PLANS.length);
});

test("package prices stay aligned with the approved six LIVE and six TEST Stripe mappings", () => {
  for (const plan of PLANS) {
    const live = STRIPE_PAYMENT_LINKS[plan.id];
    const testMode = STRIPE_TEST_PAYMENT_LINKS[plan.id];
    assert.ok(live && testMode, `missing Stripe mapping for ${plan.id}`);
    assert.equal(plan.monthlyUsd, live.month.amount);
    assert.equal(plan.annualUsd, live.year.amount);
    assert.equal(testMode.month.amount, live.month.amount);
    assert.equal(testMode.year.amount, live.year.amount);
    assert.notEqual(live.month.paymentLinkId, testMode.month.paymentLinkId);
    assert.notEqual(live.year.paymentLinkId, testMode.year.paymentLinkId);
  }
});

test("each package has a non-empty, duplicate-free workflow entitlement set", () => {
  for (const plan of PLANS) {
    assert.ok(plan.workflowIds.length > 0, `${plan.id} has no workflows`);
    assert.equal(new Set(plan.workflowIds).size, plan.workflowIds.length,
      `${plan.id} contains duplicate workflow entitlements`);
  }
});

test("package lookup rejects unknown package identifiers", () => {
  assert.equal(getPlan("unknown-package"), undefined);
  for (const plan of PLANS) assert.equal(getPlan(plan.id)?.id, plan.id);
});
