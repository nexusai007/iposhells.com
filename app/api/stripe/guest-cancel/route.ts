import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripeMode } from "@/lib/stripe-payment-links";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    const origin = request.headers.get("origin");
    if (!site || !origin || new URL(origin).origin !== new URL(site).origin) {
      return NextResponse.json({ error: "Checkout cancellation must come from the RunAudit site." }, { status: 403 });
    }

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const purchaseReference = typeof body?.purchaseReference === "string" ? body.purchaseReference : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(purchaseReference)) {
      return NextResponse.json({ error: "A valid purchase reference is required." }, { status: 400 });
    }

    const secret = process.env.STRIPE_SECRET_KEY;
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    if (!secret || (expectedMode !== "test" && expectedMode !== "live")) {
      return NextResponse.json({ error: "Checkout cancellation is not configured." }, { status: 503 });
    }
    const mode = getStripeMode(secret, expectedMode);
    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const admin = createSupabaseAdminClient();

    const { data: purchase, error: purchaseError } = await admin.from("pending_purchases")
      .select("purchase_reference,checkout_email,stripe_mode,status,stripe_checkout_session_id")
      .eq("purchase_reference", purchaseReference)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    const sessionId = purchase?.stripe_checkout_session_id || "";
    if (!purchase || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId) || purchase.stripe_mode !== mode) {
      return NextResponse.json({ error: "The checkout could not be matched to an active RunAudit purchase." }, { status: 404 });
    }
    if (purchase.status === "paid" || purchase.status === "claimed") {
      return NextResponse.json({ error: "Payment has already been confirmed. Continue to secure account activation; do not pay again.", code: "PURCHASE_CONFIRMATION_PENDING", claimUrl: "/checkout/claim?session_id=" + encodeURIComponent(sessionId) }, { status: 409 });
    }
    if (purchase.status !== "checkout_open") {
      return NextResponse.json({ error: "This checkout is no longer open. You can choose a package again." }, { status: 409 });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const sessionEmail = (session.customer_details?.email || session.customer_email || "").trim().toLowerCase();
    if (session.livemode !== (mode === "live") ||
        session.mode !== "subscription" ||
        session.client_reference_id !== purchase.purchase_reference ||
        session.metadata?.guest_purchase_reference !== purchase.purchase_reference ||
        session.metadata?.stripe_mode !== mode ||
        sessionEmail !== purchase.checkout_email.trim().toLowerCase()) {
      return NextResponse.json({ error: "The checkout does not match the pending RunAudit purchase." }, { status: 409 });
    }
    if (session.status === "complete") {
      return NextResponse.json({ error: "Stripe reports this checkout as complete. Continue to secure account activation; do not pay again.", code: "PURCHASE_CONFIRMATION_PENDING", claimUrl: "/checkout/claim?session_id=" + encodeURIComponent(sessionId) }, { status: 409 });
    }
    if (session.status === "open") await stripe.checkout.sessions.expire(sessionId);

    const { error: updateError } = await admin.from("pending_purchases")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("purchase_reference", purchase.purchase_reference)
      .eq("stripe_checkout_session_id", sessionId)
      .eq("status", "checkout_open");
    if (updateError) throw updateError;
    return NextResponse.json({ ok: true, cancelled: true });
  } catch (error) {
    console.error("RunAudit guest checkout cancellation failed", {
      message: error instanceof Error ? error.message : "Unknown error"
    });
    return NextResponse.json({ error: "The previous checkout could not be closed safely. Do not submit another payment until its status is confirmed." }, { status: 500 });
  }
}
