import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentChoice, getStripeMode } from "@/lib/stripe-payment-links";
import { getPlan } from "@/lib/catalog";

export const runtime = "nodejs";
export const maxDuration = 60;

type PendingCheckout = {
  client_reference_id: string;
  request_key: string;
  package_id: string;
  billing_interval: string;
  payment_link_id: string;
  price_id: string;
  expires_at: string;
  stripe_checkout_session_id: string | null;
};

function sameChoice(pending: PendingCheckout, planId: string, interval: string, paymentLinkId: string, priceId: string) {
  return pending.package_id === planId &&
    pending.billing_interval === interval &&
    pending.payment_link_id === paymentLinkId &&
    pending.price_id === priceId;
}

function stripeObjectId(value: string | { id: string } | null | undefined) {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

async function loadOpenCheckout(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  userId: string
) {
  return admin.from("pending_checkouts")
    .select("client_reference_id,request_key,package_id,billing_interval,payment_link_id,price_id,expires_at,stripe_checkout_session_id")
    .eq("user_id", userId)
    .is("completed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Please sign in before subscribing." }, { status: 401 });
    }

    const secret = process.env.STRIPE_SECRET_KEY;
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (!secret || (expectedMode !== "test" && expectedMode !== "live") || !site) {
      return NextResponse.json({ error: "Secure checkout is not configured for this deployment." }, { status: 503 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Checkout request must contain valid JSON." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Checkout request must be a JSON object." }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    const planId = typeof payload.planId === "string" ? payload.planId : "";
    const interval = typeof payload.interval === "string" ? payload.interval : "";
    const mode = getStripeMode(secret, expectedMode);
    const choice = getPaymentChoice(planId, interval, mode);
    const plan = getPlan(planId);
    if (!plan || !choice) {
      return NextResponse.json({ error: "Choose a valid Run Audit package and billing interval." }, { status: 400 });
    }

    const siteUrl = new URL(site);
    if (siteUrl.protocol !== "https:" && siteUrl.hostname !== "localhost") {
      return NextResponse.json({ error: "The canonical application URL must use HTTPS." }, { status: 503 });
    }

    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const [existingSubscriptionResult, paymentLink, paymentLinkItems] = await Promise.all([
      supabase.from("subscriptions").select("status").eq("user_id", user.id).maybeSingle(),
      stripe.paymentLinks.retrieve(choice.paymentLinkId),
      stripe.paymentLinks.listLineItems(choice.paymentLinkId, { limit: 2 })
    ]);
    if (existingSubscriptionResult.error) throw existingSubscriptionResult.error;
    const existingSubscription = existingSubscriptionResult.data;
    if (existingSubscription && ["active", "trialing", "past_due", "unpaid", "paused"].includes(existingSubscription.status)) {
      return NextResponse.json({
        error: "A subscription is already linked to this account. Use Manage billing to make changes."
      }, { status: 409 });
    }

    if (!paymentLink.active) {
      return NextResponse.json({ error: "This Run Audit package is temporarily unavailable. Please contact support." }, { status: 503 });
    }
    const trialDays = paymentLink.subscription_data?.trial_period_days;
    if (typeof trialDays === "number" && trialDays > 0) {
      throw new Error("The approved Run Audit checkout must not include a free trial.");
    }
    if (paymentLinkItems.data.length !== 1 ||
        stripeObjectId(paymentLinkItems.data[0].price) !== choice.priceId) {
      throw new Error("The configured Stripe Payment Link no longer matches the approved Run Audit price.");
    }
    const price = await stripe.prices.retrieve(choice.priceId);
    if (price.currency !== "usd" ||
        price.unit_amount !== choice.amount * 100 ||
        price.recurring?.interval !== interval ||
        (price.recurring?.interval_count ?? 1) !== 1) {
      throw new Error("The configured Stripe price amount, currency or billing interval does not match the approved package.");
    }

    const admin = createSupabaseAdminClient();
    let { data: pending, error: pendingError } = await loadOpenCheckout(admin, user.id);
    if (pendingError) throw pendingError;

    let reference = "";
    let requestKey = "";
    const expirePending = async (row: PendingCheckout) => {
      const { error } = await admin.from("pending_checkouts")
        .update({ completed_at: new Date().toISOString() })
        .eq("client_reference_id", row.client_reference_id)
        .is("completed_at", null);
      if (error) throw error;
    };

    if (pending && new Date(pending.expires_at).getTime() > Date.now()) {
      if (!sameChoice(pending, plan.id, interval, choice.paymentLinkId, choice.priceId)) {
        return NextResponse.json({
          error: "A checkout is already in progress for this account. Complete it or cancel it before selecting another package."
        }, { status: 409 });
      }
      reference = pending.client_reference_id;
      requestKey = pending.request_key;

      if (pending.stripe_checkout_session_id) {
        const existingSession = await stripe.checkout.sessions.retrieve(pending.stripe_checkout_session_id);
        if (existingSession.status === "open" && existingSession.url) {
          return NextResponse.json({ url: existingSession.url });
        }
        if (existingSession.status === "complete") {
          return NextResponse.json({
            error: "Payment is being confirmed for this account. Refresh your account page before starting another checkout."
          }, { status: 409 });
        }
        await expirePending(pending);
        pending = null;
      }
    } else {
      if (pending) await expirePending(pending);
      pending = null;
    }

    if (!pending) {
      reference = randomUUID();
      requestKey = randomUUID();
      const { error: insertError } = await admin.from("pending_checkouts").insert({
        client_reference_id: reference,
        request_key: requestKey,
        user_id: user.id,
        package_id: plan.id,
        billing_interval: interval,
        payment_link_id: choice.paymentLinkId,
        price_id: choice.priceId,
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      });

      if (insertError) {
        if (insertError.code !== "23505") throw insertError;
        const concurrentResult = await loadOpenCheckout(admin, user.id);
        if (concurrentResult.error) throw concurrentResult.error;
        const concurrent = concurrentResult.data as PendingCheckout | null;
        if (!concurrent || new Date(concurrent.expires_at).getTime() <= Date.now() ||
            !sameChoice(concurrent, plan.id, interval, choice.paymentLinkId, choice.priceId)) {
          return NextResponse.json({ error: "Another checkout is already being prepared for this account. Please retry in a moment." }, { status: 409 });
        }
        reference = concurrent.client_reference_id;
        requestKey = concurrent.request_key;
        if (concurrent.stripe_checkout_session_id) {
          const existingSession = await stripe.checkout.sessions.retrieve(concurrent.stripe_checkout_session_id);
          if (existingSession.status === "open" && existingSession.url) {
            return NextResponse.json({ url: existingSession.url });
          }
          return NextResponse.json({
            error: "Another checkout is already being confirmed or closed for this account. Refresh your account page and retry."
          }, { status: 409 });
        }
      }
    }

    if (!reference || !requestKey) {
      throw new Error("Checkout could not establish a stable account reference and idempotency key.");
    }

    const metadata = {
      supabase_user_id: user.id,
      plan_id: plan.id,
      plan_name: plan.name,
      billing_interval: interval
    };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: reference,
      customer_email: user.email || undefined,
      line_items: [{ price: choice.priceId, quantity: 1 }],
      integration_identifier: `runaudit_checkout_${requestKey.replace(/-/g, "").slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit)))}` ,
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      success_url: new URL("/account?checkout=success&session_id={CHECKOUT_SESSION_ID}", siteUrl).toString(),
      cancel_url: (() => {
        const cancelUrl = new URL("/checkout", siteUrl);
        cancelUrl.searchParams.set("plan", plan.id);
        cancelUrl.searchParams.set("interval", interval);
        cancelUrl.searchParams.set("checkout", "cancelled");
        return cancelUrl.toString();
      })(),
      allow_promotion_codes: false,
      billing_address_collection: paymentLink.automatic_tax.enabled ? "required" : "auto",
      automatic_tax: { enabled: paymentLink.automatic_tax.enabled },
      metadata,
      subscription_data: { metadata }
    }, { idempotencyKey: `runaudit-${user.id}-${requestKey}` });

    if (!session.url) throw new Error("Stripe did not return a hosted Checkout URL.");

    const { data: stored, error: storeError } = await admin.from("pending_checkouts")
      .update({ stripe_checkout_session_id: session.id })
      .eq("client_reference_id", reference)
      .is("completed_at", null)
      .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + session.id)
      .select("client_reference_id")
      .maybeSingle();
    if (storeError) throw storeError;
    if (!stored) {
      const latest = await admin.from("pending_checkouts")
        .select("stripe_checkout_session_id,completed_at")
        .eq("client_reference_id", reference)
        .maybeSingle();
      if (latest.error) throw latest.error;
      if (latest.data?.stripe_checkout_session_id !== session.id || latest.data?.completed_at) {
        throw new Error("The checkout Session could not be safely attached to its one-time account reference.");
      }
    }

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Run Audit secure checkout initiation failed", error);
    return NextResponse.json({
      error: "Secure checkout could not be started. Please try again or contact Run Audit."
    }, { status: 500 });
  }
}
