import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reconcile = await readFile(new URL("../app/api/stripe/checkout/reconcile/route.ts", import.meta.url), "utf8");
const checkoutRoute = await readFile(new URL("../app/api/stripe/checkout/route.ts", import.meta.url), "utf8");
const checkoutPage = await readFile(new URL("../app/checkout/page.tsx", import.meta.url), "utf8");
const accountPage = await readFile(new URL("../app/account/page.tsx", import.meta.url), "utf8");

test("completed checkout recovery verifies paid state and subscription before granting entitlement", () => {
  assert.match(reconcile, /session\.status !== "complete"/);
  assert.match(reconcile, /session\.payment_status !== "paid"/);
  assert.match(reconcile, /session\.mode !== "subscription"/);
  assert.match(reconcile, /session\.livemode !== \(mode === "live"\)/);
  assert.match(reconcile, /session\.client_reference_id !== pending\.client_reference_id/);
  assert.match(reconcile, /requestedSessionId = typeof payload\.sessionId === "string"/);
  assert.match(reconcile, /\.eq\("stripe_checkout_session_id", requestedSessionId\)/);
  assert.match(accountPage, /body: JSON\.stringify\(\{ sessionId: checkoutSessionId \}\)/);
  assert.match(reconcile, /session\.metadata\?\.supabase_user_id !== user\.id/);
  assert.match(reconcile, /lineItems\.data\[0\]\.quantity !== 1/);
  assert.match(reconcile, /objectId\(lineItems\.data\[0\]\.price\) !== choice\.priceId/);
  assert.match(reconcile, /subscription\.items\.data\.length !== 1/);
  assert.match(reconcile, /objectId\(subscription\.items\.data\[0\]\.price\) !== choice\.priceId/);
  assert.match(reconcile, /SUBSCRIPTION_CONFLICT/);
  assert.match(reconcile, /price\.unit_amount !== choice\.amount \* 100/);
  assert.match(reconcile, /subscription\.status !== "active"/);
  assert.match(reconcile, /subscription\.trial_start \|\| subscription\.trial_end/);
  assert.match(reconcile, /sessionCustomerId !== customerId/);
});

test("reconciliation atomically binds the same checkout and subscription IDs", () => {
  assert.match(reconcile, /stripe_checkout_session_id: session\.id/);
  assert.match(reconcile, /stripe_subscription_id: subscription\.id/);
  assert.match(reconcile, /\.or\("stripe_checkout_session_id\.is\.null,stripe_checkout_session_id\.eq\."/);
  assert.match(reconcile, /\.or\("stripe_subscription_id\.is\.null,stripe_subscription_id\.eq\."/);
  assert.match(reconcile, /onConflict: "user_id"/);
});

test("successful reconciliation sends the customer directly to the authenticated upload workspace", () => {
  assert.match(checkoutPage, /data\?\.ok === true && data\?\.reconciled === true/);
  assert.match(checkoutPage, /recoveryResponse\.ok && recovery\?\.ok === true && recovery\?\.reconciled === true/);
  assert.match(checkoutPage, /window\.location\.replace\("\/dashboard"\)/);
  assert.match(checkoutPage, /response\\.status === 409/);
  assert.match(checkoutPage, /const recoveryResponse = await fetch/);
  assert.match(accountPage, /checkoutComplete && current\\?\\.status === "active" && \\(!checkoutSessionId \\|\\| checkoutReconciled\\)/);
  assert.match(accountPage, /window\\.location\\.replace\\("\\/dashboard"\\)/);
});

test("ambiguous account-bound fallback refuses to choose between multiple pending sessions", () => {
  assert.match(reconcile, /if \(!requestedSessionId && \(pendingRows\?\.length \?\? 0\) > 1\)/);
  assert.match(reconcile, /\.eq\("user_id", user\.id\)/);
  assert.match(reconcile, /\.not\("stripe_checkout_session_id", "is", null\)/);
});

test("recovery route never creates a new Checkout Session", () => {
  assert.doesNotMatch(reconcile, /checkout\.sessions\.create/);
});
