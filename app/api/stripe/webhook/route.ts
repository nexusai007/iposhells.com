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

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription" || typeof session.subscription !== "string") {
        throw new Error("Completed checkout is not a subscription session.");
      }
      const choice = getChoiceByPaymentLink(typeof session.payment_link === "string" ? session.payment_link : null);
      if (!choice) throw new Error("Checkout session does not match one of the six approved Run Audit payment links.");
      if (!session.client_reference_id) throw new Error("Checkout session is missing its authenticated account reference.");

      const lineItems = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10 });
      if (lineItems.data.length !== 1) throw new Error("Checkout must contain exactly one approved subscription line item.");
      const purchasedPrice = lineItems.data[0].price;
      if (!purchasedPrice || purchasedPrice.currency !== "usd" ||
          purchasedPrice.unit_amount !== choice.amount * 100 ||
          purchasedPrice.recurring?.interval !== choice.interval) {
        throw new Error("Stripe checkout amount or billing interval does not match the approved Run Audit package.");
      }

      accountId = session.client_reference_id;
      packageId = choice.planId;
      interval = choice.interval;
      const { data: authUser, error: userError } = await admin.auth.admin.getUserById(accountId);
      if (userError || !authUser.user) throw new Error("Checkout account reference does not match a Supabase user.");

      subscription = await stripe.subscriptions.retrieve(session.subscription);
      subscription = await stripe.subscriptions.update(subscription.id, {
        metadata: {
          ...subscription.metadata,
          supabase_user_id: accountId,
          plan_id: packageId,
          plan_name: getPlan(packageId)!.name,
          billing_interval: interval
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

      // Stripe can deliver subscription.created before checkout.session.completed.
      // The completed checkout event supplies the trusted account and package mapping.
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
    if (!subscription || !accountId || !plan || !interval) {
      throw new Error("Verified checkout is missing its subscription, account, or package mapping.");
    }

    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    const item = subscription.items.data[0];
    const price = item?.price;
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

    const { error: logError } = await admin.from("stripe_webhook_events")
      .insert({ event_id: event.id, event_type: event.type });
    if (logError && logError.code !== "23505") throw logError;
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing failed", error);
    return NextResponse.json({ error: "Webhook processing failed; Stripe may retry." }, { status: 500 });
  }
}
