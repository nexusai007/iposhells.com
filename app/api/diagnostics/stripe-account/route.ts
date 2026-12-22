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
    const [link, price, endpoints] = await Promise.all([
      stripe.paymentLinks.retrieve("plink_1UkW0DPe8sXlte1vg1nzrHhN").catch(() => null),
      stripe.prices.retrieve("price_1UkVzfPe8sXlte1vrF9D6XF6").catch(() => null),
      stripe.webhookEndpoints.list({ limit: 100 }).catch(() => ({ data: [] }))
    ]);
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
      vercel_bypass_configured: Boolean(process.env.VERCEL_AUTOMATION_BYPASS_SECRET)
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 240) : "Diagnostic failed." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const expectedToken = process.env.RUN_AUDIT_DIAGNOSTIC_TOKEN;
  if (!expectedToken || request.headers.get("authorization") !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const stripe = stripeClient();
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!bypass) throw new Error("Vercel automation bypass system variable is unavailable.");
    const endpointId = "we_1UpGf5Pe8sXlte1vCSJKtvbf";
    const webhookUrl = new URL("/api/stripe/webhook", new URL(request.url).origin);
    webhookUrl.searchParams.set("x-vercel-protection-bypass", bypass);
    const before = await stripe.webhookEndpoints.retrieve(endpointId);
    const updated = await stripe.webhookEndpoints.update(endpointId, { url: webhookUrl.toString() });
    const sessionId = "cs_test_a0FYCJN8RpRcCaTn6JP1YTKR2sCbYnYhaazmlisuDZveC0TbR7iwL2Q6Ge";
    let session = await stripe.checkout.sessions.retrieve(sessionId);
    const beforeSessionStatus = session.status;
    if (session.status === "open") {
      session = await stripe.checkout.sessions.expire(sessionId);
    }
    return NextResponse.json({
      webhook: {
        id: updated.id,
        status: updated.status,
        url_origin: new URL(updated.url).origin,
        path: new URL(updated.url).pathname,
        has_vercel_bypass_parameter: new URL(updated.url).searchParams.has("x-vercel-protection-bypass"),
        before_url_origin: new URL(before.url).origin
      },
      pending_test_session: {
        id: session.id,
        status_before: beforeSessionStatus,
        status_after: session.status,
        payment_status: session.payment_status,
        subscription_present: Boolean(session.subscription)
      }
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 240) : "Repair failed." }, { status: 503 });
  }
}
