import test from "node:test";
import assert from "node:assert/strict";
import {
  getChoiceByPaymentLink,
  getPaymentChoice,
  getStripeMode,
  isStripeEventModeValid,
  STRIPE_PAYMENT_LINKS,
  STRIPE_TEST_PAYMENT_LINKS
} from "../lib/stripe-payment-links.ts";

const cases = [
  {
    plan: "core-ops-controls", interval: "month", amount: 249,
    liveLink: "plink_1UjKy5Pe8sXlte1v4QGjKeLE", livePrice: "price_1UixuGPe8sXlte1vGgFkFKAD",
    testLink: "plink_1UqxZoDd0PrmDARoZw34Dapg", testPrice: "price_1UqxZWDd0PrmDARo5Xvubj06"
  },
  {
    plan: "core-ops-controls", interval: "year", amount: 2490,
    liveLink: "plink_1UjKyoPe8sXlte1vVC51usIh", livePrice: "price_1UjIRwPe8sXlte1vyy2oL3lE",
    testLink: "plink_1UqxZqDd0PrmDARogilIoGss", testPrice: "price_1UqxZXDd0PrmDARoHAT0LfQa"
  },
  {
    plan: "finance-data-governance", interval: "month", amount: 699,
    liveLink: "plink_1UjKvqPe8sXlte1v1PgNjtxn", livePrice: "price_1UixvmPe8sXlte1vyEGtl46L",
    testLink: "plink_1UqxZrDd0PrmDARojFADPlKQ", testPrice: "price_1UqxZZDd0PrmDARowa9ZqiEY"
  },
  {
    plan: "finance-data-governance", interval: "year", amount: 6990,
    liveLink: "plink_1UjKxFPe8sXlte1v5IchwasH", livePrice: "price_1UjIT2Pe8sXlte1v3aaf0O2t",
    testLink: "plink_1UqxZtDd0PrmDARofo5ehwxR", testPrice: "price_1UqxZaDd0PrmDARoWrhu7g2s"
  },
  {
    plan: "enterprise-suite", interval: "month", amount: 1199,
    liveLink: "plink_1UjJHDPe8sXlte1vMVnGmcGT", livePrice: "price_1Uixx6Pe8sXlte1v7SsGkA6B",
    testLink: "plink_1UqxZvDd0PrmDARoPdjQUuaT", testPrice: "price_1UqxZcDd0PrmDARotKaGVAG3"
  },
  {
    plan: "enterprise-suite", interval: "year", amount: 11990,
    liveLink: "plink_1UjKlEPe8sXlte1vqsyFNxmN", livePrice: "price_1UjITuPe8sXlte1vQ2uMSyMR",
    testLink: "plink_1UqxZwDd0PrmDARoRDO9dp6F", testPrice: "price_1UqxZdDd0PrmDARoHXAG29Iu"
  }
];

test("Stripe webhook event livemode must match the configured deployment mode", () => {
  assert.equal(isStripeEventModeValid(false, "test"), true);
  assert.equal(isStripeEventModeValid(true, "live"), true);
  assert.equal(isStripeEventModeValid(false, "live"), false);
  assert.equal(isStripeEventModeValid(true, "test"), false);
});

test("Stripe secret-key prefixes select the correct isolated mode", () => {
  assert.equal(getStripeMode("sk_test_example", "test"), "test");
  assert.equal(getStripeMode("sk_live_example", "live"), "live");
  assert.throws(() => getStripeMode("sk_test_example", "live"));
  assert.throws(() => getStripeMode("sk_test_example", ""));
  assert.throws(() => getStripeMode("pk_test_example", "test"));
  assert.throws(() => getStripeMode("", "test"));
});

for (const item of cases) {
  test(`${item.plan} ${item.interval} resolves to the verified live and test resources`, () => {
    const live = getPaymentChoice(item.plan, item.interval, "live");
    const testMode = getPaymentChoice(item.plan, item.interval, "test");

    assert.equal(live.amount, item.amount);
    assert.equal(live.paymentLinkId, item.liveLink);
    assert.equal(live.priceId, item.livePrice);
    assert.ok(live.url.startsWith("https://buy.stripe.com/"));
    assert.ok(!live.url.includes("/test_"));

    assert.equal(testMode.amount, item.amount);
    assert.equal(testMode.paymentLinkId, item.testLink);
    assert.equal(testMode.priceId, item.testPrice);
    assert.ok(testMode.url.startsWith("https://buy.stripe.com/test_"));

    assert.equal(getChoiceByPaymentLink(item.liveLink, "live")?.planId, item.plan);
    assert.equal(getChoiceByPaymentLink(item.testLink, "test")?.interval, item.interval);
    assert.equal("trialPeriodDays" in live, false);
    assert.equal("trialPeriodDays" in testMode, false);
  });
}

test("unknown plans, intervals and Payment Links are rejected", () => {
  assert.equal(getPaymentChoice("unknown", "month", "live"), null);
  assert.equal(getPaymentChoice("enterprise-suite", "weekly", "live"), null);
  assert.equal(getChoiceByPaymentLink("plink_not_approved", "live"), null);
});

test("the live and test catalogs each contain exactly six active package/interval mappings", () => {
  const count = (catalog) => Object.values(catalog).reduce((sum, plan) => sum + Object.keys(plan).length, 0);
  assert.equal(count(STRIPE_PAYMENT_LINKS), 6);
  assert.equal(count(STRIPE_TEST_PAYMENT_LINKS), 6);
});
