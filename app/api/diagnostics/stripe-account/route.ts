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
  // One-time repair/replay tooling is confined to a Vercel-protected Preview TEST deployment.
  try {
    const stripe = stripeClient();
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!bypass || !webhookSecret) throw new Error("Preview TEST webhook/bypass configuration is incomplete.");

    const endpointId = "we_1UpGf5Pe8sXlte1vCSJKtvbf";
    const webhookUrl = new URL("/api/stripe/webhook", new URL(request.url).origin);
    webhookUrl.searchParams.set("x-vercel-protection-bypass", bypass);
    const endpoint = await stripe.webhookEndpoints.retrieve(endpointId);
    const updatedEndpoint = endpoint.url === webhookUrl.toString()
      ? endpoint
      : await stripe.webhookEndpoints.update(endpointId, { url: webhookUrl.toString() });

    const body = await request.json().catch(() => ({}));
    if (body?.action !== "replay_paid_checkout") {
      return NextResponse.json({
        webhook: {
          id: updatedEndpoint.id,
          status: updatedEndpoint.status,
          origin: new URL(updatedEndpoint.url).origin,
          path: new URL(updatedEndpoint.url).pathname,
          has_vercel_bypass_parameter: new URL(updatedEndpoint.url).searchParams.has("x-vercel-protection-bypass")
        },
        message: "Webhook endpoint URL is aligned to the protected Preview TEST deployment."
      });
    }

    const sessionId = "cs_test_a0FYCJN8RpRcCaTn6JP1YTKR2sCbYnYhaazmlisuDZveC0TbR7iwL2Q6Ge";
    const events = await stripe.events.list({ type: "checkout.session.completed", limit: 100 });
    const event = events.data.find((item) =>
      (item.data.object as Stripe.Checkout.Session).id === sessionId
    );
    if (!event) return NextResponse.json({ error: "No completed Checkout event found for the paid TEST session." }, { status: 404 });

    const rawBody = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = createHmac("sha256", webhookSecret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
    const signature = `t=${timestamp},v1=${digest}`;
    const response = await fetch(webhookUrl.toString(), {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": signature },
      body: rawBody,
      cache: "no-store"
    });
    const responseBody = await response.json().catch(() => ({}));
    return NextResponse.json({
      webhook_endpoint_id: updatedEndpoint.id,
      webhook_endpoint_status: updatedEndpoint.status,
      replayed_event_id: event.id,
      replayed_event_type: event.type,
      webhook_http_status: response.status,
      webhook_response: responseBody,
      event_signature_verified_by_handler: response.status === 200
    }, { status: response.status === 200 ? 200 : 502 });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message.slice(0, 240) : "Preview TEST webhook replay failed."
    }, { status: 503 });
  }
}
