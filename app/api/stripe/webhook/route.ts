import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPlan } from "@/lib/catalog";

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

    let subscription: Stripe.Subscription | undefined;
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (typeof session.subscription === "string") {
        subscription = await stripe.subscriptions.retrieve(session.subscription);
      } else if (session.subscription && typeof session.subscription !== "string") {
        subscription = session.subscription as Stripe.Subscription;
      }
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      subscription = event.data.object as Stripe.Subscription;
    }

    if (subscription) {
      const userId = subscription.metadata.supabase_user_id;
      if (!userId) throw new Error("Subscription is missing account metadata.");
      const planId = subscription.metadata.plan_id || "";
      const plan = getPlan(planId);
      if (!plan) throw new Error("Subscription contains an unknown Run Audit plan.");
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
      const item = subscription.items.data[0];
      const price = item?.price;
      const { error } = await admin.from("subscriptions").upsert({
        user_id: userId,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscription.id,
        status: subscription.status,
        package_id: plan.id,
        plan_name: plan.name,
        billing_interval: subscription.metadata.billing_interval || price?.recurring?.interval || "month",
        workflow_ids: plan.workflowIds,
        currency: price?.currency || "usd",
        amount_total: price?.unit_amount ?? null,
        trial_start: null,
        trial_end: null,
        current_period_end: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
        cancel_at_period_end: subscription.cancel_at_period_end,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" });
      if (error) throw error;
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
