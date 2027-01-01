import test from "node:test";
import assert from "node:assert/strict";
import { getPaymentChoice } from "../lib/stripe-payment-links.ts";
import { resolveRunAuditSubscriptionMapping } from "../lib/stripe-subscription-mapping.ts";

const plans = [
  ["core-ops-controls", "month"],
  ["core-ops-controls", "year"],
  ["finance-data-governance", "month"],
  ["finance-data-governance", "year"],
  ["enterprise-suite", "month"],
  ["enterprise-suite", "year"]
];

function subscriptionFor(planId, interval, mode = "test") {
  const choice = getPaymentChoice(planId, interval, mode);
  return {
    id: "sub_test_mapping",
    status: "active",
    trial_start: null,
    trial_end: null,
    metadata: {
      supabase_user_id: "d164fc12-75c4-4697-95f5-aeea0216c8ea",
      plan_id: planId,
      billing_interval: interval
    },
    items: {
      data: [{
        price: {
          id: choice.priceId,
          currency: "usd",
          unit_amount: choice.amount * 100,
          recurring: { interval, interval_count: 1 }
        }
      }]
    }
  };
}

for (const [planId, interval] of plans) {
  test(`accepts only the approved ${planId} ${interval} subscription price`, () => {
    const result = resolveRunAuditSubscriptionMapping(subscriptionFor(planId, interval), "test");
    assert.deepEqual(result, {
      accountId: "d164fc12-75c4-4697-95f5-aeea0216c8ea",
      packageId: planId,
      interval
    });
  });
}

test("rejects a metadata package upgrade when the actual Stripe price is a lower package", () => {
  const subscription = subscriptionFor("enterprise-suite", "month");
  const lower = getPaymentChoice("core-ops-controls", "month", "test");
  subscription.items.data[0].price = {
    id: lower.priceId,
    currency: "usd",
    unit_amount: lower.amount * 100,
    recurring: { interval: "month", interval_count: 1 }
  };
  assert.equal(resolveRunAuditSubscriptionMapping(subscription, "test"), null);
});

test("rejects incorrect amount, currency, interval and multi-interval prices", () => {
  const cases = [
    (s) => { s.items.data[0].price.unit_amount = 100; },
    (s) => { s.items.data[0].price.currency = "cad"; },
    (s) => { s.items.data[0].price.recurring.interval = "year"; },
    (s) => { s.items.data[0].price.recurring.interval_count = 2; },
    (s) => { s.items.data.push(s.items.data[0]); }
  ];
  for (const mutate of cases) {
    const subscription = subscriptionFor("core-ops-controls", "month");
    mutate(subscription);
    assert.equal(resolveRunAuditSubscriptionMapping(subscription, "test"), null);
  }
});

test("rejects every trial state, including a trialing status without timestamps", () => {
  for (const mutate of [
    (s) => { s.status = "trialing"; },
    (s) => { s.trial_start = 1; },
    (s) => { s.trial_end = 2; }
  ]) {
    const subscription = subscriptionFor("enterprise-suite", "month");
    mutate(subscription);
    assert.equal(resolveRunAuditSubscriptionMapping(subscription, "test"), null);
  }
});

test("legacy database mapping is accepted only when its actual price matches", () => {
  const storedMapping = {
    accountId: "user-from-verified-db-link",
    packageId: "finance-data-governance",
    interval: "year"
  };
  const subscription = {
    ...subscriptionFor("finance-data-governance", "year"),
    metadata: {}
  };
  assert.deepEqual(
    resolveRunAuditSubscriptionMapping(subscription, "test", storedMapping),
    storedMapping
  );

  const wrongPrice = subscriptionFor("core-ops-controls", "year");
  wrongPrice.metadata = {};
  assert.equal(
    resolveRunAuditSubscriptionMapping(wrongPrice, "test", storedMapping),
    null
  );
});

test("rejects test prices in live mode and incomplete metadata without a verified DB mapping", () => {
  const subscription = subscriptionFor("core-ops-controls", "month", "test");
  assert.equal(resolveRunAuditSubscriptionMapping(subscription, "live"), null);
  subscription.metadata = { plan_id: "core-ops-controls", billing_interval: "month" };
  assert.equal(resolveRunAuditSubscriptionMapping(subscription, "test"), null);
});
