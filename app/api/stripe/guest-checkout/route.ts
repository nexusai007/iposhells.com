import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPaymentChoice, getStripeMode } from "@/lib/stripe-payment-links";
import { getPlan } from "@/lib/catalog";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    if (process.env.ENABLE_GUEST_CHECKOUT !== "true") {
      return NextResponse.json({ error: "Visitor checkout is not enabled on this deployment yet." }, { status: 503 });
    }
    const secret = process.env.STRIPE_SECRET_KEY;
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (!secret || !site || (expectedMode !== "test" && expectedMode !== "live")) {
      return NextResponse.json({ error: "Secure checkout is not configured." }, { status: 503 });
    }

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const planId = typeof body?.planId === "string" ? body.planId : "";
    const interval = typeof body?.interval === "string" ? body.interval : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    const mode = getStripeMode(secret, expectedMode);
    const choice = getPaymentChoice(planId, interval, mode);
    const plan = getPlan(planId);
    if (!choice || !plan) return NextResponse.json({ error: "Choose a valid Run Audit package and billing interval." }, { status: 400 });

    const siteUrl = new URL(site);
    if (siteUrl.protocol !== "https:" && siteUrl.hostname !== "localhost") {
      return NextResponse.json({ error: "The canonical application URL must use HTTPS." }, { status: 503 });
    }

    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const [paymentLink, linkItems, price] = await Promise.all([
      stripe.paymentLinks.retrieve(choice.paymentLinkId),
      stripe.paymentLinks.listLineItems(choice.paymentLinkId, { limit: 2 }),
      stripe.prices.retrieve(choice.priceId)
    ]);
    if (!paymentLink.active || linkItems.data.length !== 1 ||
        (typeof linkItems.data[0].price === "string" ? linkItems.data[0].price : linkItems.data[0].price?.id) !== choice.priceId) {
      throw new Error("The approved Stripe payment configuration is not active or does not match the package.");
    }
    if ((paymentLink.subscription_data?.trial_period_days ?? 0) > 0 ||
        price.currency !== "usd" || price.unit_amount !== choice.amount * 100 ||
        price.recurring?.interval !== interval || (price.recurring?.interval_count ?? 1) !== 1) {
      throw new Error("The approved Stripe price failed server-side validation.");
    }

    const authClient = await createSupabaseServerClient();
    const { data: { user } } = await authClient.auth.getUser();
    if (user) {
      if (!user.email_confirmed_at || !user.email || user.email.toLowerCase() !== email) {
        return NextResponse.json({ error: "When signed in, use the same confirmed email address as your Run Audit account." }, { status: 403 });
      }
    }

    const admin = createSupabaseAdminClient();
    if (user) {
      const { data: activeSubscription, error: subscriptionError } = await admin.from("subscriptions")
        .select("status")
        .eq("user_id", user.id)
        .maybeSingle();
      if (subscriptionError) throw subscriptionError;
      if (activeSubscription && ["active","trialing","past_due","unpaid","paused"].includes(activeSubscription.status)) {
        return NextResponse.json({ error: "This account already has a subscription. Open your account to manage billing instead of starting another purchase." }, { status: 409 });
      }
    }

    const { data: existingResult, error: existingError } = await admin.from("pending_purchases")
      .select("purchase_reference,package_id,billing_interval,stripe_checkout_session_id,status,expires_at")
      .eq("checkout_email", email)
      .in("status", ["created","checkout_open","paid"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingError) throw existingError;
    let existing = existingResult;
    if (existing?.status === "paid") {
      return NextResponse.json({ error: "A payment is already confirmed for this email. Create or sign in to the verified account for this email to claim it.", code: "PURCHASE_AWAITING_CLAIM", claimUrl: existing.stripe_checkout_session_id ? "/checkout/claim?session_id=" + encodeURIComponent(existing.stripe_checkout_session_id) : null }, { status: 409 });
    }
    if (existing?.stripe_checkout_session_id) {
      const previous = await stripe.checkout.sessions.retrieve(existing.stripe_checkout_session_id);
      if (previous.status === "complete") {
        return NextResponse.json({ error: "Payment is being verified. Do not submit another payment; continue to secure activation.", code: "PURCHASE_CONFIRMATION_PENDING", claimUrl: "/checkout/claim?session_id=" + encodeURIComponent(existing.stripe_checkout_session_id) }, { status: 409 });
      }
      if (previous.status === "open" && previous.url) {
        if (existing.package_id !== plan.id || existing.billing_interval !== interval) {
          return NextResponse.json({ error: "A checkout is already open for this email. Return to that checkout and cancel it before choosing another package.", code: "CHECKOUT_ALREADY_OPEN" }, { status: 409 });
        }
        return NextResponse.json({ url: previous.url, resumed: true, purchaseReference: existing.purchase_reference });
      }
      // Stripe's hosted Session expires after one hour. Reconcile that authoritative
      // state before enforcing the longer database retention window, so abandoned
      // checkouts do not lock an email out of package selection for 24 hours.
      await admin.from("pending_purchases").update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("purchase_reference", existing.purchase_reference).in("status", ["created","checkout_open"]);
      existing = null;
    } else if (existing && new Date(existing.expires_at).getTime() <= Date.now()) {
      await admin.from("pending_purchases").update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("purchase_reference", existing.purchase_reference).in("status", ["created","checkout_open"]);
      existing = null;
    }
    if (existing && (existing.package_id !== plan.id || existing.billing_interval !== interval)) {
      return NextResponse.json({ error: "A purchase is already in progress for this email. Complete it or allow it to expire before selecting another package." }, { status: 409 });
    }

    const reference = existing?.purchase_reference || randomUUID();
    if (!existing) {
      const { error: insertError } = await admin.from("pending_purchases").insert({
        purchase_reference: reference,
        checkout_email: email,
        package_id: plan.id,
        billing_interval: interval,
        payment_link_id: choice.paymentLinkId,
        price_id: choice.priceId,
        stripe_mode: mode,
        amount_total: choice.amount * 100,
        currency: "usd",
        status: "created",
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      });
      if (insertError) {
        if (insertError.code === "23505") {
          return NextResponse.json({ error: "A purchase is already being prepared for this email. Refresh the page and resume checkout." }, { status: 409 });
        }
        throw insertError;
      }
    }

    const metadata = {
      guest_purchase_reference: reference,
      plan_id: plan.id,
      billing_interval: interval,
      stripe_mode: mode
    };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: reference,
      customer_email: email,
      line_items: [{ price: choice.priceId, quantity: 1 }],
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      success_url: new URL("/checkout/claim?session_id={CHECKOUT_SESSION_ID}", siteUrl).toString(),
      cancel_url: new URL("/checkout?checkout=cancelled&purchase_reference=" + encodeURIComponent(reference), siteUrl).toString(),
      allow_promotion_codes: false,
      billing_address_collection: paymentLink.automatic_tax.enabled ? "required" : "auto",
      automatic_tax: { enabled: paymentLink.automatic_tax.enabled },
      metadata,
      subscription_data: { metadata }
    }, { idempotencyKey: `runaudit-guest-${reference}` });

    if (!session.url) throw new Error("Stripe did not return a hosted Checkout URL.");
    const { error: updateError } = await admin.from("pending_purchases")
      .update({ stripe_checkout_session_id: session.id, status: "checkout_open", updated_at: new Date().toISOString() })
      .eq("purchase_reference", reference)
      .in("status", ["created","checkout_open"])
      .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + session.id);
    if (updateError) throw updateError;
    return NextResponse.json({ url: session.url, purchaseReference: reference });
  } catch (error) {
    console.error("RunAudit guest checkout initiation failed", {
      message: error instanceof Error ? error.message : "Unknown error"
    });
    return NextResponse.json({ error: "Secure checkout could not be started. Please try again." }, { status: 500 });
  }
}
