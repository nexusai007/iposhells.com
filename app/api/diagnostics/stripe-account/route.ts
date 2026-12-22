import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripeMode, STRIPE_TEST_PAYMENT_LINKS } from "@/lib/stripe-payment-links";

export const runtime = "nodejs";

function stripeClient() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.STRIPE_EXPECTED_MODE !== "test") {
    throw new Error("Preview TEST only.");
  }
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) throw new Error("Stripe TEST key missing.");
  getStripeMode(secret, process.env.STRIPE_EXPECTED_MODE || "");
  return new Stripe(secret, { apiVersion: "2026-11-18.endive" });
}

export async function GET() {
  try {
    const stripe = stripeClient();
    const sessionId = "cs_test_a0FYCJN8RpRcCaTn6JP1YTKR2sCbYnYhaazmlisuDZveC0TbR7iwL2Q6Ge";
    const choices = Object.entries(STRIPE_TEST_PAYMENT_LINKS).flatMap(([planId, intervals]) =>
      Object.entries(intervals).map(([interval, choice]) => ({ planId, interval, ...choice }))
    );
    const [linkChecks, endpoints, session, events] = await Promise.all([
      Promise.all(choices.map(async (choice) => {
        const [link, price] = await Promise.all([
          stripe.paymentLinks.retrieve(choice.paymentLinkId).catch(() => null),
          stripe.prices.retrieve(choice.priceId).catch(() => null)
        ]);
        return {
          plan_id: choice.planId,
          interval: choice.interval,
          payment_link_found: Boolean(link),
          payment_link_active: link?.active ?? false,
          price_found: Boolean(price),
          price_active: price?.active ?? false,
          price_amount_matches: price?.unit_amount === choice.amount * 100,
          currency: price?.currency ?? null,
          recurring_interval: price?.recurring?.interval ?? null
        };
      })),
      stripe.webhookEndpoints.list({ limit: 100 }).catch(() => ({ data: [] })),
      stripe.checkout.sessions.retrieve(sessionId).catch(() => null),
      stripe.events.list({ type: "checkout.session.completed", limit: 100 }).catch(() => ({ data: [] }))
    ]);
    const completedEvent = events.data.find((item) =>
      (item.data.object as Stripe.Checkout.Session).id === sessionId
    );
    const subscriptionId = session && typeof session.subscription === "string" ? session.subscription : null;
    const subscription = subscriptionId ? await stripe.subscriptions.retrieve(subscriptionId).catch(() => null) : null;
    return NextResponse.json({
      mode: "test",
      test_package_price_checks: linkChecks,
      test_webhook_endpoints: endpoints.data.filter((endpoint) => endpoint.status === "enabled").map((endpoint) => {
        const endpointUrl = new URL(endpoint.url);
        return {
          id: endpoint.id,
          origin: endpointUrl.origin,
          path: endpointUrl.pathname,
          has_vercel_bypass_parameter: endpointUrl.searchParams.has("x-vercel-protection-bypass"),
          status: endpoint.status,
          enabled_event_count: endpoint.enabled_events.length
        };
      }),
      webhook_secret_configured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      vercel_bypass_configured: Boolean(process.env.VERCEL_AUTOMATION_BYPASS_SECRET),
      paid_test_session: session ? {
        id: session.id,
        status: session.status,
        payment_status: session.payment_status,
        amount_total: session.amount_total,
        currency: session.currency,
        subscription_id: subscriptionId
      } : null,
      test_subscription: subscription ? {
        id: subscription.id,
        status: subscription.status,
        cancel_at_period_end: subscription.cancel_at_period_end,
        trial_start: subscription.trial_start,
        trial_end: subscription.trial_end,
        current_period_end: (subscription as unknown as { current_period_end?: number; items?: { data?: Array<{ current_period_end?: number }> } }).current_period_end ??
          (subscription as unknown as { items?: { data?: Array<{ current_period_end?: number }> } }).items?.data?.[0]?.current_period_end ?? null
      } : null,
      completed_event: completedEvent ? {
        id: completedEvent.id,
        type: completedEvent.type,
        created: completedEvent.created
      } : null
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 240) : "Diagnostic failed." }, { status: 503 });
  }
}

