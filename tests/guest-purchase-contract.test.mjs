import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../supabase/migrations/20270101153631_runaudit_7_guest_purchases.sql");
const checkout = read("../app/api/stripe/guest-checkout/route.ts");
const claim = read("../app/api/stripe/guest-claim/route.ts");
const webhook = read("../app/api/stripe/webhook/route.ts");
const page = read("../app/checkout/claim/page.tsx");

test("guest purchase table is private and inaccessible to browser roles", () => {
  assert.match(migration, /alter table public\.pending_purchases enable row level security/i);
  assert.match(migration, /revoke all on public\.pending_purchases from anon, authenticated/i);
  assert.match(migration, /grant all on public\.pending_purchases to service_role/i);
});

test("atomic claim requires a confirmed matching auth email and a paid unclaimed purchase", () => {
  assert.match(migration, /email_confirmed_at/i);
  assert.match(migration, /verified_email <> lower\(trim\(purchase\.checkout_email\)\)/i);
  assert.match(migration, /purchase\.status <> 'paid'/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /claimed_at is null/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /grant execute on function public\.claim_run_audit_guest_purchase[\s\S]*to service_role/i);
});

test("visitor checkout is disabled unless explicitly enabled and uses server-owned prices", () => {
  assert.match(checkout, /ENABLE_GUEST_CHECKOUT !== "true"/);
  assert.match(checkout, /getPaymentChoice\(planId, interval, mode\)/);
  assert.match(checkout, /stripe\.prices\.retrieve\(choice\.priceId\)/);
  assert.match(checkout, /idempotencyKey: `runaudit-guest-/);
  assert.doesNotMatch(checkout, /payload\.priceId|payload\.amount/);
});

test("signed webhook records a guest purchase as paid without assigning an account entitlement", () => {
  assert.match(webhook, /guest_purchase_reference/);
  assert.match(webhook, /stripeCheckoutEmail !== guestPurchase.checkout_email/);
  assert.match(webhook, /lineItems\.data\[0\]\.quantity !== 1/);
  assert.match(webhook, /status: "paid"/);
  assert.match(webhook, /awaitingAccountClaim: true/);
  assert.match(webhook, /pending_purchases/);
  const guestBranch = webhook.slice(webhook.indexOf("const { data: guestPurchase"), webhook.indexOf('const { data: pending, error: pendingError }'));
  assert.doesNotMatch(guestBranch, /from\("subscriptions"\)\.upsert/);
  assert.doesNotMatch(guestBranch, /supabase_user_id:/);
});

test("claim endpoint requires an authenticated, email-confirmed user and re-verifies Stripe", () => {
  assert.match(claim, /supabase\.auth\.getUser/);
  assert.match(claim, /user\.email_confirmed_at/);
  assert.match(claim, /stripe\.checkout\.sessions\.retrieve/);
  assert.match(claim, /stripe\.subscriptions\.retrieve/);
  assert.match(claim, /claim_run_audit_guest_purchase/);
  assert.match(page, /same email address used at checkout/);
  assert.match(page, /has not yet confirmed this purchase as paid/);
  assert.match(page, /Do not pay again/);
});

test("customer value API is authenticated, tenant-filtered and distinguishes verified from estimated", () => {
  const summary = read("../app/api/workspace/value-summary/route.ts");
  assert.match(summary, /supabase\.auth\.getUser/);
  assert.match(summary, /\.eq\("user_id", user\.id\)/);
  assert.match(summary, /verification_status === "verified"/);
  assert.match(summary, /verification_status === "estimated"/);
  assert.match(summary, /state: "unavailable"/);
  assert.match(summary, /nextAction/);
});

test("financial evidence drill-down rechecks subscription, ownership and source-version tenant", () => {
  const detail = read("../app/api/workspace/evidence/[id]/route.ts");
  assert.match(detail, /supabase\.auth\.getUser/);
  assert.match(detail, /\.eq\("id", id\)\.eq\("user_id", user\.id\)/);
  assert.match(detail, /\.eq\("user_id", user\.id\)\.in\("id", sourceIds\)/);
  assert.match(detail, /coverageState/);
  assert.doesNotMatch(detail, /createSupabaseAdminClient/);
});

test("guest checkout serializes concurrent purchases and resumes the same Session", () => {
  const migration = read("../supabase/migrations/20270101154527_runaudit_7_guest_purchase_email_uniqueness.sql");
  assert.match(migration, /unique index[\s\S]*lower\(checkout_email\)/i);
  const route = read("../app/api/stripe/guest-checkout/route.ts");
  assert.match(route, /stripe\.checkout\.sessions\.retrieve/);
  assert.match(route, /previous\.status === "complete"/);
  assert.match(route, /runaudit-guest-\$\{reference\}/);
  assert.match(route, /insertError\.code === "23505"/);
  assert.match(route, /purchase is already in progress/i);
});

const guestCancel = read("../app/api/stripe/guest-cancel/route.ts");
const checkoutPage = read("../app/checkout/page.tsx");

test("guest cancellation expires only the matching unpaid checkout and preserves completed payments", () => {
  assert.ok(guestCancel.includes('headers.get("origin")'));
  assert.ok(guestCancel.includes("stripe.checkout.sessions.retrieve(sessionId)"));
  assert.ok(guestCancel.includes('.eq("purchase_reference", purchaseReference)'));
  assert.ok(guestCancel.includes("4[0-9a-f]{3}"));
  assert.ok(guestCancel.includes("session.client_reference_id !== purchase.purchase_reference"));
  assert.ok(guestCancel.includes("session.metadata?.guest_purchase_reference"));
  assert.ok(guestCancel.includes('session.status === "complete"'));
  assert.ok(guestCancel.includes("stripe.checkout.sessions.expire"));
  assert.ok(guestCancel.includes('.eq("status", "checkout_open")'));
  assert.ok(checkoutPage.includes("/api/stripe/guest-cancel"));
  assert.ok(checkout.includes('purchase_reference=" + encodeURIComponent(reference)'));
});

test("abandoned Stripe Sessions are reconciled before the database retention window blocks package switching", () => {
  const retrieve = checkout.indexOf("stripe.checkout.sessions.retrieve(existing.stripe_checkout_session_id)");
  const packageMismatch = checkout.indexOf("existing.package_id !== plan.id");
  assert.ok(retrieve >= 0 && packageMismatch > retrieve);
  assert.ok(checkout.includes('previous.status === "open"'));
  assert.ok(checkout.includes('previous.status === "complete"'));
  assert.ok(checkout.includes("Stripe's hosted Session expires after one hour"));
});

const paidClaimExpiryFix = read("../supabase/migrations/20270102132831_runaudit_7_paid_purchase_claim_expiry_fix.sql");
test("a Stripe-confirmed paid guest purchase does not expire before verified account claim", () => {
  assert.ok(paidClaimExpiryFix.includes("purchase.status <> 'paid'"));
  assert.ok(paidClaimExpiryFix.includes("purchase.claimed_at is not null"));
  assert.ok(paidClaimExpiryFix.includes("purchase.stripe_subscription_id is distinct from p_stripe_subscription_id"));
  assert.ok(!paidClaimExpiryFix.includes("purchase.expires_at < now()"));
  assert.ok(paidClaimExpiryFix.includes("for update"));
  assert.ok(paidClaimExpiryFix.includes("grant execute on function public.claim_run_audit_guest_purchase"));
});

const readinessProbe = read("../app/api/internal/release-readiness/route.ts");
test("Preview release-readiness probe is isolated, read-only and verifies the expected TEST service-role binding", () => {
  assert.ok(readinessProbe.includes('process.env.VERCEL_ENV !== "preview"'));
  assert.ok(readinessProbe.includes('const expectedProjectRef = "bylzhmpcsyexhibfzcmx"'));
  assert.ok(readinessProbe.includes("createSupabaseAdminClient"));
  assert.ok(readinessProbe.includes('from("pending_purchases").select("id", { head: true, count: "exact" })'));
  assert.ok(readinessProbe.includes('serviceRoleDatabaseAccess: "verified"'));
  assert.ok(!readinessProbe.includes("SUPABASE_SERVICE_ROLE_KEY:"));
});

test("guest checkout returns only its opaque purchase reference for safe cancellation", () => {
  assert.ok(checkout.includes("purchaseReference: existing.purchase_reference"));
  assert.ok(checkout.includes("purchaseReference: reference"));
});
