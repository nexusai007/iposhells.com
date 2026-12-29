import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import Stripe from "stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENABLED_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "checkout.session.async_payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.collection_paused",
  "customer.subscription.collection_resumed",
  "customer.subscription.pending_update_applied",
  "customer.subscription.pending_update_expired",
  "invoice.paid",
  "invoice.payment_failed",
  "charge.dispute.created",
  "charge.refunded",
  "radar.early_fraud_warning.created",
];

export async function GET(request: Request) {
  const supplied = new URL(request.url).searchParams.get("token") || "";
  const expected = process.env.TEMP_STRIPE_WEBHOOK_SETUP_TOKEN || "";
  if (!expected || supplied.length !== expected.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return NextResponse.json({ error: "Not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const secret = process.env.STRIPE_SECRET_KEY || "";
  if (process.env.STRIPE_EXPECTED_MODE !== "test" || !secret.startsWith("sk_test_")) {
    return NextResponse.json({ error: "This endpoint only runs against the configured Stripe TEST account." }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const bypass = process.env.TEMP_PREVIEW_BYPASS_TOKEN;
  if (!site || !bypass) {
    return NextResponse.json({ error: "Preview webhook URL is not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const endpointUrl = new URL("/api/stripe/webhook", site);
  endpointUrl.searchParams.set("x-vercel-protection-bypass", bypass);
  endpointUrl.searchParams.set("x-vercel-set-bypass-cookie", "true");

  try {
    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const existing = await stripe.webhookEndpoints.list({ limit: 100 });
    if (existing.data.some((endpoint) => endpoint.url === endpointUrl.toString())) {
      return NextResponse.json({ error: "An endpoint with this exact URL already exists. No duplicate was created." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }

    const endpoint = await stripe.webhookEndpoints.create({
      url: endpointUrl.toString(),
      enabled_events: ENABLED_EVENTS,
      api_version: "2026-11-18.endive",
      description: "RunAudit 5.0 isolated TEST Preview webhook",
    });

    return NextResponse.json({
      endpointId: endpoint.id,
      livemode: endpoint.livemode,
      enabledEventCount: endpoint.enabled_events.length,
      signingSecret: endpoint.secret,
    }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } });
  } catch {
    return NextResponse.json({ error: "Stripe TEST webhook endpoint creation failed." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
