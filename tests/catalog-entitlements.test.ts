import test from "node:test";
import assert from "node:assert/strict";
import {
  getChoiceByPaymentLink,
  getPaymentChoice,
  getStripeMode,
  STRIPE_PAYMENT_LINKS,
  STRIPE_TEST_PAYMENT_LINKS,
} from "../lib/stripe-payment-links.ts";

test("all six approved package/interval choices are unique across modes", () => {
  const liveIds = new Set<string>();
  const testIds = new Set<string>();
  for (const [planId, intervals] of Object.entries(STRIPE_PAYMENT_LINKS)) {
    for (const interval of ["month", "year"] as const) {
      const live = getPaymentChoice(planId, interval, "live");
      const sandbox = getPaymentChoice(planId, interval, "test");
      assert.ok(live);
      assert.ok(sandbox);
      assert.equal(live.amount, sandbox.amount);
      assert.ok(!live.url.includes("/test_"));
      assert.ok(sandbox.url.includes("/test_"));
      assert.equal(getChoiceByPaymentLink(live.paymentLinkId, "live")?.planId, planId);
      assert.equal(getChoiceByPaymentLink(sandbox.paymentLinkId, "test")?.planId, planId);
      assert.equal(getChoiceByPaymentLink(live.paymentLinkId, "test"), null);
      assert.equal(getChoiceByPaymentLink(sandbox.paymentLinkId, "live"), null);
      liveIds.add(live.paymentLinkId);
      testIds.add(sandbox.paymentLinkId);
    }
  }
  assert.equal(liveIds.size, 6);
  assert.equal(testIds.size, 6);
  assert.equal([...liveIds].some((id) => testIds.has(id)), false);
});

test("deployment mode rejects mismatched or malformed Stripe keys", () => {
  assert.equal(getStripeMode("sk_test_example", "test"), "test");
  assert.equal(getStripeMode("rk_test_example", "test"), "test");
  assert.equal(getStripeMode("sk_live_example", "live"), "live");
  assert.equal(getStripeMode("rk_live_example", "live"), "live");
  assert.throws(() => getStripeMode("sk_test_example", "live"));
  assert.throws(() => getStripeMode("sk_live_example", "test"));
  assert.throws(() => getStripeMode("pk_test_example", "test"));
  assert.throws(() => getStripeMode("", "test"));
});
