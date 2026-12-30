import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Stripe checkout webhook claims the one-time reference before writing trusted subscription metadata", async () => {
  const source = await readFile(new URL("../app/api/stripe/webhook/route.ts", import.meta.url), "utf8");
  const claim = source.indexOf('const { data: claimedCheckout, error: checkoutClaimError }');
  const metadataWrite = source.indexOf('stripe.subscriptions.update(subscription.id, {');
  assert.notEqual(claim, -1, "webhook must atomically claim the pending checkout");
  assert.notEqual(metadataWrite, -1, "webhook must write verified account metadata");
  assert.ok(claim < metadataWrite,
    "a failed checkout-reference claim must not leave trusted RunAudit metadata on a Stripe subscription");
});
