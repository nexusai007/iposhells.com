import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPlan } from "@/lib/catalog";
import { getPaymentChoice, getStripeMode } from "@/lib/stripe-payment-links";

export const runtime = "nodejs";
export const maxDuration = 60;

function stripeObjectId(value: string | { id: string } | null | undefined) {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to claim your paid purchase." }, { status: 401 });
    if (!user.email || !user.email_confirmed_at) {
      return NextResponse.json({ error: "Confirm your email address before claiming this purchase." }, { status: 403, headers: { "cache-control": "no-store" } });
    }

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
      return NextResponse.json({ error: "A valid Stripe Checkout Session is required." }, { status: 400 });
    }
    const secret = process.env.STRIPE_SECRET_KEY;
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    if (!secret || (expectedMode !== "test" && expectedMode !== "live")) {
      return NextResponse.json({ error: "Purchase claiming is not configured." }, { status: 503 });
    }
    const mode = getStripeMode(secret, expectedMode);
    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const admin = createSupabaseAdminClient();
    const { data: purchase, error: purchaseError } = await admin.from("pending_purchases")
      .select("purchase_reference,checkout_email,package_id,billing_interval,payment_link_id,price_id,stripe_mode,amount_total,currency,status,stripe_checkout_session_id,stripe_customer_id,stripe_subscription_id")
      .eq("stripe_checkout_session_id", sessionId)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase) return NextResponse.json({ error: "We could not find a paid purchase for this Checkout Session." }, { status: 404 });
    if (purchase.status === "claimed") {
      const { data: current } = await admin.from("subscriptions").select("status,stripe_subscription_id").eq("user_id", user.id).maybeSingle();
      if (current?.status === "active" && current.stripe_subscription_id === purchase.stripe_subscription_id) return NextResponse.json({ ok: true, alreadyClaimed: true });
      return NextResponse.json({ error: "This purchase has already been claimed by an account." }, { status: 409 });
    }
    if (purchase.status !== "paid" || purchase.stripe_mode !== mode) {
      return NextResponse.json({ error: "Stripe has not yet confirmed this purchase as paid in the current deployment mode." }, { status: 409 });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const stripeCheckoutEmail = (session.customer_details?.email || session.customer_email || "").trim().toLowerCase();
    if (stripeCheckoutEmail !== purchase.checkout_email.trim().toLowerCase() ||
        session.mode !== "subscription" || session.payment_status !== "paid" ||
        session.client_reference_id !== purchase.purchase_reference ||
        session.metadata?.guest_purchase_reference !== purchase.purchase_reference ||
        session.metadata?.plan_id !== purchase.package_id ||
        session.metadata?.billing_interval !== purchase.billing_interval ||
        session.metadata?.stripe_mode !== mode) {
      return NextResponse.json({ error: "Checkout Session verification failed." }, { status: 409 });
    }
    const subscriptionId = stripeObjectId(session.subscription);
    const customerId = stripeObjectId(session.customer);
    if (!subscriptionId || !customerId || subscriptionId !== purchase.stripe_subscription_id ||
        customerId !== purchase.stripe_customer_id) {
      return NextResponse.json({ error: "The Stripe customer or subscription does not match the paid purchase." }, { status: 409 });
    }

    const [subscription, lineItems] = await Promise.all([
      stripe.subscriptions.retrieve(subscriptionId),
      stripe.checkout.sessions.listLineItems(sessionId, { limit: 2 })
    ]);
    const choice = getPaymentChoice(purchase.package_id, purchase.billing_interval, mode);
    const plan = getPlan(purchase.package_id);
    if (!choice || !plan || choice.priceId !== purchase.price_id ||
        lineItems.data.length !== 1 || lineItems.data[0].quantity !== 1 ||
        stripeObjectId(lineItems.data[0].price) !== purchase.price_id ||
        session.currency !== purchase.currency ||
        subscription.status !== "active" || subscription.trial_start || subscription.trial_end ||
        stripeObjectId(subscription.customer) !== customerId) {
      return NextResponse.json({ error: "The paid subscription did not pass RunAudit package verification." }, { status: 409 });
    }
    const price = await stripe.prices.retrieve(purchase.price_id);
    if (price.currency !== purchase.currency || price.unit_amount !== purchase.amount_total ||
        price.recurring?.interval !== purchase.billing_interval ||
        (price.recurring?.interval_count ?? 1) !== 1) {
      return NextResponse.json({ error: "The subscription price does not match the recorded purchase." }, { status: 409 });
    }

    const item = subscription.items.data[0];
    if (!item) throw new Error("The verified subscription has no subscription item.");
    const periodEnd = (item as Stripe.SubscriptionItem & { current_period_end?: number }).current_period_end ??
      (subscription as unknown as { current_period_end?: number }).current_period_end;
    const { data: claimed, error: claimError } = await admin.rpc("claim_run_audit_guest_purchase", {
      p_purchase_reference: purchase.purchase_reference,
      p_user_id: user.id,
      p_stripe_customer_id: customerId,
      p_stripe_subscription_id: subscriptionId,
      p_status: subscription.status,
      p_current_period_end: typeof periodEnd === "number" ? new Date(periodEnd * 1000).toISOString() : null,
      p_currency: price.currency,
      p_amount_total: price.unit_amount,
      p_workflow_ids: [...plan.workflowIds]
    });
    if (claimError) throw claimError;
    if (claimed !== true) {
      return NextResponse.json({ error: "This purchase could not be claimed. Check that the signed-in account uses the same confirmed email used at checkout and has no other active subscription." }, { status: 409 });
    }

    // The database subscription mapping is authoritative even if this metadata update
    // temporarily fails; lifecycle webhooks can resolve by Stripe subscription ID.
    try {
      await stripe.subscriptions.update(subscriptionId, {
        metadata: {
          ...subscription.metadata,
          supabase_user_id: user.id,
          plan_id: plan.id,
          plan_name: plan.name,
          billing_interval: purchase.billing_interval
        }
      });
    } catch (metadataError) {
      console.error("RunAudit guest purchase claimed; Stripe metadata reconciliation pending", {
        subscriptionId,
        message: metadataError instanceof Error ? metadataError.message : "Unknown Stripe metadata error"
      });
    }
    return NextResponse.json({ ok: true, claimed: true });
  } catch (error) {
    console.error("RunAudit guest purchase claim failed", {
      message: error instanceof Error ? error.message : "Unknown claim error"
    });
    return NextResponse.json({ error: "We could not complete purchase claiming. Your payment is not being charged again; please retry." }, { status: 500 });
  }
}
