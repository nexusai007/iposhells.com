import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPlan } from "@/lib/catalog";
import { getChoiceByPaymentLink } from "@/lib/stripe-payment-links";

export async function POST(request: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !webhookSecret) return NextResponse.json({ error: "Stripe webhook is not configured." }, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing Stripe signature." }, { status: 400 });

  const stripe = new Stripe(secret);
  const raw = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: seen, error: seenError } = await admin.from("stripe_webhook_events")
      .select("event_id").eq("event_id", event.id).maybeSingle();
    if (seenError) throw seenError;
    if (seen) return NextResponse.json({ received: true, duplicate: true });

    let subscription: Stripe.Subscription | null = null;
    let accountId: string | null = null;
    let packageId: string | null = null;
    let interval: "month" | "year" | null = null;
    let completedSession: Stripe.Checkout.Session | null = null;

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;
      completedSession = session;

      if (session.mode !== "subscription" || typeof session.subscription !== "string") {
        throw new Error("Checkout is not a subscription session.");
      }
      // The paid subscriptions are card/Apple Pay/Link only. Never grant access for an unpaid or zero-total session.
      if (session.payment_status !== "paid") throw new Error("Checkout payment is not confirmed as paid.");

      const choice = getChoiceByPaymentLink(typeof session.payment_link === "string" ? session.payment_link : null);
      if (!choice) throw new Error("Unknown Stripe Payment Link: it is not one of the six approved Run Audit links.");
      if (!session.client_reference_id) throw new Error("Missing one-time checkout reference.");

      const { data: pending, error: pendingError } = await admin.from("pending_checkouts")
        .select("client_reference_id,user_id,package_id,billing_interval,payment_link_id,expires_at,stripe_checkout_session_id")
        .eq("client_reference_id", session.client_reference_id).maybeSingle();
      if (pendingError) throw pendingError;
      if (!pending) throw new Error("Checkout reference is unknown.");
      if (pending.payment_link_id !== choice.paymentLinkId ||
          pending.package_id !== choice.planId ||
          pending.billing_interval !== choice.interval) {
        throw new Error("Payment Link, package and billing interval do not match the server-created checkout reference.");
      }
      if (pending.stripe_checkout_session_id && pending.stripe_checkout_session_id !== session.id) {
        throw new Error("This one-time checkout reference has already been consumed by another session.");
      }
      if (!pending.stripe_checkout_session_id && new Date(pending.expires_at).getTime() < Date.now()) {
        throw new Error("Checkout reference expired.");
      }

      const [lineItems, linkItems] = await Promise.all([
        stripe.checkout.sessions.listLineItems(session.id, { limit: 2 }),
        stripe.paymentLinks.listLineItems(choice.paymentLinkId, { limit: 2 })
      ]);
      if (lineItems.data.length !== 1 || linkItems.data.length !== 1) {
        throw new Error("The Stripe checkout and configured Payment Link must each contain exactly one subscription item.");
      }
      const sessionPriceRaw = lineItems.data[0].price;
      const linkPriceRaw = linkItems.data[0].price;
      const [purchasedPrice, configuredLinkPrice] = await Promise.all([
        typeof sessionPriceRaw === "string" ? stripe.prices.retrieve(sessionPriceRaw) : Promise.resolve(sessionPriceRaw),
        typeof linkPriceRaw === "string" ? stripe.prices.retrieve(linkPriceRaw) : Promise.resolve(linkPriceRaw)
      ]);
      if (!purchasedPrice || !configuredLinkPrice ||
          purchasedPrice.id !== configuredLinkPrice.id ||
          purchasedPrice.currency !== "usd" ||
          purchasedPrice.unit_amount !== choice.amount * 100 ||
          purchasedPrice.recurring?.interval !== choice.interval ||
          (purchasedPrice.recurring?.interval_count ?? 1) !== 1) {
        throw new Error("The Checkout price ID, amount, currency or billing interval does not match the current Stripe Payment Link and approved package.");
      }

      const verifiedAccountId = pending.user_id;
      const verifiedPackageId = choice.planId;
      const verifiedInterval = choice.interval;
      const verifiedPlan = getPlan(verifiedPackageId);
      if (!verifiedPlan) throw new Error("The approved package is missing from the server catalog.");
      accountId = verifiedAccountId;
      packageId = verifiedPackageId;
      interval = verifiedInterval;

      const { data: authUser, error: userError } = await admin.auth.admin.getUserById(verifiedAccountId);
      if (userError || !authUser.user) throw new Error("The checkout reference is not linked to a valid Supabase account.");

      subscription = await stripe.subscriptions.retrieve(session.subscription);
      subscription = await stripe.subscriptions.update(subscription.id, {
        metadata: {
          ...subscription.metadata,
          supabase_user_id: verifiedAccountId,
          plan_id: verifiedPackageId,
          plan_name: verifiedPlan.name,
          billing_interval: verifiedInterval
        }
      });
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      subscription = event.data.object as Stripe.Subscription;
      accountId = subscription.metadata.supabase_user_id || null;
      packageId = subscription.metadata.plan_id || null;
      interval = subscription.metadata.billing_interval === "year" ? "year" :
        subscription.metadata.billing_interval === "month" ? "month" : null;

      // Stripe may deliver subscription lifecycle events before checkout completion.
      // The checkout event resolves the trusted pending reference and writes the initial subscription state.
      if (!accountId || !packageId || !interval) {
        return NextResponse.json({ received: true, deferred: true });
      }
    } else {
      const { error: logError } = await admin.from("stripe_webhook_events")
        .insert({ event_id: event.id, event_type: event.type });
      if (logError && logError.code !== "23505") throw logError;
      return NextResponse.json({ received: true, ignored: true });
    }

    const plan = packageId ? getPlan(packageId) : null;
    if (!subscription || !accountId || !plan || !interval) throw new Error("Verified checkout is missing subscription/account/package mapping.");

    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    const price = subscription.items.data[0]?.price;
    const periodEnd = (subscription as Stripe.Subscription & { current_period_end?: number }).current_period_end;

    const { error: upsertError } = await admin.from("subscriptions").upsert({
      user_id: accountId,
      stripe_customer_id: customerId,
      stripe_subscription_id: subscription.id,
      status: subscription.status,
      package_id: plan.id,
      plan_name: plan.name,
      billing_interval: interval,
      workflow_ids: [...plan.workflowIds],
      currency: price?.currency || "usd",
      amount_total: price?.unit_amount ?? null,
      trial_start: null,
      trial_end: null,
      current_period_end: typeof periodEnd === "number" ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: subscription.cancel_at_period_end,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (upsertError) throw upsertError;

    if (completedSession) {
      const { data: claimed, error: claimError } = await admin.from("pending_checkouts")
        .update({
          stripe_checkout_session_id: completedSession.id,
          stripe_subscription_id: subscription.id,
          completed_at: new Date().toISOString()
        })
        .eq("client_reference_id", completedSession.client_reference_id)
        .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + completedSession.id)
        .select("client_reference_id").maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) throw new Error("Checkout reference could not be safely claimed.");
    }

    const { error: logError } = await admin.from("stripe_webhook_events")
      .insert({ event_id: event.id, event_type: event.type });
    if (logError && logError.code !== "23505") throw logError;
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing failed", error);
    return NextResponse.json({ error: "Webhook processing failed; Stripe may retry." }, { status: 500 });
  }
}
