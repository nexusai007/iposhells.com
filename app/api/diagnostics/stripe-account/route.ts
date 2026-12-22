import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripeMode } from "@/lib/stripe-payment-links";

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
    const [link, price, endpoints, session, events] = await Promise.all([
      stripe.paymentLinks.retrieve("plink_1UkW0DPe8sXlte1vg1nzrHhN").catch(() => null),
      stripe.prices.retrieve("price_1UkVzfPe8sXlte1vrF9D6XF6").catch(() => null),
      stripe.webhookEndpoints.list({ limit: 100 }).catch(() => ({ data: [] })),
      stripe.checkout.sessions.retrieve(sessionId).catch(() => null),
      stripe.events.list({ type: "checkout.session.completed", limit: 100 }).catch(() => ({ data: [] }))
    ]);
    const completedEvent = events.data.find((item) =>
      (item.data.object as Stripe.Checkout.Session).id === sessionId
    );
    return NextResponse.json({
      mode: "test",
      expected_test_payment_link: link ? { id: link.id, active: link.active, livemode: link.livemode } : null,
      expected_test_price: price ? {
        id: price.id, active: price.active, livemode: price.livemode,
        unit_amount: price.unit_amount, currency: price.currency,
        recurring_interval: price.recurring?.interval
      } : null,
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
        subscription_id: typeof session.subscription === "string" ? session.subscription : session.subscription?.id || null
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

