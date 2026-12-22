import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripeMode } from "@/lib/stripe-payment-links";

export const runtime = "nodejs";

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.STRIPE_EXPECTED_MODE !== "test") {
    return NextResponse.json({ error: "Not available." }, { status: 404 });
  }
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "Stripe TEST key missing." }, { status: 503 });
  try {
    const mode = getStripeMode(secret, process.env.STRIPE_EXPECTED_MODE || "");
    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const [account, link, price, endpoints] = await Promise.all([
      stripe.accounts.retrieve(),
      stripe.paymentLinks.retrieve("plink_1UkW0DPe8sXlte1vg1nzrHhN").catch(() => null),
      stripe.prices.retrieve("price_1UkVzfPe8sXlte1vrF9D6XF6").catch(() => null),
      stripe.webhookEndpoints.list({ limit: 100 }).catch(() => ({ data: [] }))
    ]);
    return NextResponse.json({
      mode,
      account_id: account.id,
      account_name: account.business_profile?.name || account.settings?.dashboard?.display_name || null,
      account_livemode: account.livemode,
      expected_test_payment_link_found: Boolean(link),
      expected_test_price_found: Boolean(price),
      test_webhook_endpoints: endpoints.data.map((endpoint) => ({
        id: endpoint.id,
        url: endpoint.url,
        status: endpoint.status,
        enabled_events: endpoint.enabled_events
      })),
      webhook_secret_configured: Boolean(process.env.STRIPE_WEBHOOK_SECRET)
    });
  } catch (error) {
    return NextResponse.json({
      error: "Unable to inspect the configured TEST Stripe account.",
      detail: error instanceof Error ? error.message.slice(0, 240) : "unknown"
    }, { status: 503 });
  }
}
