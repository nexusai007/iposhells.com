import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentChoice, getStripeMode } from "@/lib/stripe-payment-links";
import { getPlan } from "@/lib/catalog";

export const runtime = "nodejs";
export const maxDuration = 60;

function objectId(value: string | { id: string } | null | undefined) {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

/**
 * Recover a completed Checkout Session when Stripe's webhook delivery was missed.
 * This endpoint never creates a charge or a new Checkout Session. It only grants
 * entitlement after independently verifying the existing paid Session and its
 * exact account, package, price, amount, interval, customer and subscription.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Sign in to reconcile your completed checkout." }, { status: 401 });
    }

    let requestedSessionId = "";
    try {
      const payload = await request.json() as { sessionId?: unknown };
      requestedSessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
    } catch {
      // The checkout page's recovery fallback may not have the Stripe return URL.
      // In that case, resolve only a unique pending Session already bound to this
      // authenticated user; never search by email or accept a caller-supplied user ID.
    }
    if (requestedSessionId && !/^cs_(test|live)_[A-Za-z0-9]+$/.test(requestedSessionId)) {
      return NextResponse.json({ error: "A valid Stripe Checkout Session reference is required.", code: "SESSION_REQUIRED" }, { status: 400 });
    }

    const secret = process.env.STRIPE_SECRET_KEY;
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    if (!secret || (expectedMode !== "test" && expectedMode !== "live")) {
      return NextResponse.json({ error: "Checkout reconciliation is not configured." }, { status: 503 });
    }
    const mode = getStripeMode(secret, expectedMode);
    const admin = createSupabaseAdminClient();

    let pendingQuery = admin.from("pending_checkouts")
      .select("client_reference_id,user_id,package_id,billing_interval,payment_link_id,price_id,stripe_checkout_session_id,stripe_subscription_id,completed_at")
      .eq("user_id", user.id)
      .not("stripe_checkout_session_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(requestedSessionId ? 1 : 2);
    if (requestedSessionId) pendingQuery = pendingQuery.eq("stripe_checkout_session_id", requestedSessionId);
    const { data: pendingRows, error: pendingError } = await pendingQuery;
    if (pendingError) throw pendingError;
    if (!requestedSessionId && (pendingRows?.length ?? 0) > 1) {
      return NextResponse.json({ error: "More than one checkout needs reconciliation. Contact support; do not pay again.", code: "AMBIGUOUS_CHECKOUT" }, { status: 409 });
    }
    const pending = pendingRows?.[0] ?? null;
    if (!pending || !pending.stripe_checkout_session_id) {
      return NextResponse.json({ error: "No completed checkout was found for this account.", code: "NO_CHECKOUT" }, { status: 404 });
    }

    const choice = getPaymentChoice(pending.package_id, pending.billing_interval, mode);
    const plan = getPlan(pending.package_id);
    if (!choice || !plan || pending.user_id !== user.id ||
        pending.payment_link_id !== choice.paymentLinkId || pending.price_id !== choice.priceId) {
      return NextResponse.json({ error: "The pending checkout does not match an approved Run Audit package.", code: "CHECKOUT_MISMATCH" }, { status: 409 });
    }

    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const session = await stripe.checkout.sessions.retrieve(pending.stripe_checkout_session_id);
    if (session.livemode !== (mode === "live")) {
      return NextResponse.json({ error: "The Stripe checkout mode does not match this deployment.", code: "MODE_MISMATCH" }, { status: 409 });
    }
    if (session.status !== "complete") {
      return NextResponse.json({ error: "Stripe has not marked this checkout complete. Do not submit another payment.", code: "PAYMENT_NOT_CONFIRMED" }, { status: 409 });
    }
    if (session.payment_status !== "paid" || session.mode !== "subscription") {
      return NextResponse.json({ error: "Stripe has not confirmed a paid subscription for this checkout. Do not submit another payment.", code: "PAYMENT_NOT_CONFIRMED" }, { status: 409 });
    }
    if (session.client_reference_id !== pending.client_reference_id) {
      return NextResponse.json({ error: "The Stripe checkout reference does not match this account.", code: "CHECKOUT_MISMATCH" }, { status: 409 });
    }
    if (session.metadata?.supabase_user_id !== user.id ||
        session.metadata?.plan_id !== plan.id ||
        session.metadata?.billing_interval !== pending.billing_interval) {
      return NextResponse.json({ error: "The Stripe checkout metadata does not match this account and package.", code: "CHECKOUT_MISMATCH" }, { status: 409 });
    }

    const subscriptionId = objectId(session.subscription);
    if (!subscriptionId) {
      return NextResponse.json({ error: "The completed checkout has no linked subscription. Do not pay again.", code: "SUBSCRIPTION_NOT_FOUND" }, { status: 409 });
    }
    if (pending.stripe_subscription_id && pending.stripe_subscription_id !== subscriptionId) {
      return NextResponse.json({ error: "The checkout is already bound to a different subscription.", code: "CHECKOUT_MISMATCH" }, { status: 409 });
    }

    const [lineItems, subscription] = await Promise.all([
      stripe.checkout.sessions.listLineItems(session.id, { limit: 2 }),
      stripe.subscriptions.retrieve(subscriptionId)
    ]);
    if (lineItems.data.length !== 1 || lineItems.data[0].quantity !== 1 ||
        objectId(lineItems.data[0].price) !== choice.priceId) {
      return NextResponse.json({ error: "The purchased Stripe price does not match the approved package.", code: "PRICE_MISMATCH" }, { status: 409 });
    }

    const price = await stripe.prices.retrieve(choice.priceId);
    if (price.currency !== "usd" || price.unit_amount !== choice.amount * 100 ||
        price.recurring?.interval !== choice.interval ||
        (price.recurring?.interval_count ?? 1) !== 1) {
      return NextResponse.json({ error: "The Stripe price amount or billing interval does not match the approved package.", code: "PRICE_MISMATCH" }, { status: 409 });
    }
    if (subscription.items.data.length !== 1 ||
        objectId(subscription.items.data[0].price) !== choice.priceId) {
      return NextResponse.json({ error: "The Stripe subscription price does not match the approved package.", code: "PRICE_MISMATCH" }, { status: 409 });
    }
    if (subscription.status !== "active" || subscription.trial_start || subscription.trial_end) {
      return NextResponse.json({ error: "Stripe has not confirmed an active, paid, no-trial subscription. Do not pay again.", code: "SUBSCRIPTION_NOT_ACTIVE" }, { status: 409 });
    }

    const sessionCustomerId = objectId(session.customer);
    const customerId = objectId(subscription.customer);
    if (!customerId || !sessionCustomerId || sessionCustomerId !== customerId) {
      return NextResponse.json({ error: "The checkout and subscription customer records do not match.", code: "CUSTOMER_MISMATCH" }, { status: 409 });
    }

    const { data: authUser, error: userError } = await admin.auth.admin.getUserById(user.id);
    if (userError || !authUser.user) {
      return NextResponse.json({ error: "The checkout is not linked to a valid Run Audit account.", code: "ACCOUNT_NOT_FOUND" }, { status: 409 });
    }

    const { data: existingSubscription, error: existingSubscriptionError } = await admin.from("subscriptions")
      .select("stripe_subscription_id,status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (existingSubscriptionError) throw existingSubscriptionError;
    if (existingSubscription?.stripe_subscription_id &&
        existingSubscription.stripe_subscription_id !== subscription.id &&
        ["active", "trialing", "past_due", "unpaid", "paused"].includes(existingSubscription.status)) {
      return NextResponse.json({ error: "A different subscription is already linked to this account. Contact support before changing billing.", code: "SUBSCRIPTION_CONFLICT" }, { status: 409 });
    }

    // Claim the exact Session before granting entitlements. A retry of this same
    // Session is idempotent; a different Session cannot consume this reference.
    const { data: claimed, error: claimError } = await admin.from("pending_checkouts")
      .update({
        stripe_checkout_session_id: session.id,
        stripe_subscription_id: subscription.id,
        completed_at: pending.completed_at || new Date().toISOString()
      })
      .eq("client_reference_id", pending.client_reference_id)
      .eq("user_id", user.id)
      .eq("package_id", plan.id)
      .eq("billing_interval", choice.interval)
      .eq("price_id", choice.priceId)
      .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + session.id)
      .or("stripe_subscription_id.is.null,stripe_subscription_id.eq." + subscription.id)
      .select("client_reference_id")
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claimed && !(pending.completed_at && pending.stripe_checkout_session_id === session.id &&
        pending.stripe_subscription_id === subscription.id)) {
      return NextResponse.json({ error: "The checkout reference could not be safely claimed. Contact support; do not pay again.", code: "CLAIM_CONFLICT" }, { status: 409 });
    }

    const subscriptionItem = subscription.items.data[0];
    if (!subscriptionItem) throw new Error("Stripe subscription has no price item.");
    const periodEnd = (subscriptionItem as Stripe.SubscriptionItem & { current_period_end?: number }).current_period_end ??
      (subscription as unknown as { current_period_end?: number }).current_period_end;

    const { error: upsertError } = await admin.from("subscriptions").upsert({
      user_id: user.id,
      stripe_customer_id: customerId,
      stripe_subscription_id: subscription.id,
      status: subscription.status,
      package_id: plan.id,
      plan_name: plan.name,
      billing_interval: choice.interval,
      workflow_ids: [...plan.workflowIds],
      currency: subscriptionItem.price.currency || "usd",
      amount_total: subscriptionItem.price.unit_amount ?? null,
      trial_start: null,
      trial_end: null,
      current_period_end: typeof periodEnd === "number" ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: subscription.cancel_at_period_end,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (upsertError) throw upsertError;

    return NextResponse.json({ ok: true, reconciled: true, plan: plan.name, status: subscription.status });
  } catch (error) {
    console.error("Stripe checkout reconciliation failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({
      error: "We could not safely reconcile this checkout yet. Do not submit another payment; Run Audit support must review it."
    }, { status: 500 });
  }
}
