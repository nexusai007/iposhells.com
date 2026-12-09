import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentChoice, getStripeMode } from "@/lib/stripe-payment-links";
import { getPlan } from "@/lib/catalog";

type PendingCheckout = {
  client_reference_id: string;
  package_id: string;
  billing_interval: string;
  payment_link_id: string;
  price_id: string;
  expires_at: string;
};

function sameChoice(pending: PendingCheckout, planId: string, interval: string, paymentLinkId: string, priceId: string) {
  return pending.package_id === planId &&
    pending.billing_interval === interval &&
    pending.payment_link_id === paymentLinkId &&
    pending.price_id === priceId;
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Please sign in before subscribing." }, { status: 401 });
    }

    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) return NextResponse.json({ error: "Secure checkout is not configured yet." }, { status: 503 });

    const body = await request.json();
    const planId = typeof body.planId === "string" ? body.planId : "";
    const interval = typeof body.interval === "string" ? body.interval : "";
    const plan = getPlan(planId);
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    if (expectedMode !== "test" && expectedMode !== "live") {
      return NextResponse.json({ error: "Stripe mode is not configured for this deployment." }, { status: 503 });
    }
    const choice = getPaymentChoice(planId, interval, getStripeMode(secret, expectedMode));
    if (!plan || !choice) {
      return NextResponse.json({ error: "Choose a valid Run Audit package and billing interval." }, { status: 400 });
    }

    const { data: existingSubscription, error: subscriptionError } = await supabase
      .from("subscriptions")
      .select("status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (existingSubscription && ["active", "trialing", "past_due", "unpaid", "paused"].includes(existingSubscription.status)) {
      return NextResponse.json({
        error: "A subscription is already linked to this account. Use Manage billing to make changes."
      }, { status: 409 });
    }

    const admin = createSupabaseAdminClient();
    const now = Date.now();
    const { data: pending, error: pendingError } = await admin
      .from("pending_checkouts")
      .select("client_reference_id,package_id,billing_interval,payment_link_id,price_id,expires_at")
      .eq("user_id", user.id)
      .is("completed_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pendingError) throw pendingError;

    let clientReferenceId: string;
    if (pending && new Date(pending.expires_at).getTime() > now) {
      if (!sameChoice(pending, plan.id, interval, choice.paymentLinkId, choice.priceId)) {
        return NextResponse.json({
          error: "A checkout is already in progress for this account. Complete it or wait for the secure checkout reference to expire before selecting another package."
        }, { status: 409 });
      }
      // Reuse the same server-owned reference on a retry, rather than creating conflicting pending rows.
      clientReferenceId = pending.client_reference_id;
    } else {
      if (pending) {
        const { error: expireError } = await admin
          .from("pending_checkouts")
          .update({ completed_at: new Date().toISOString() })
          .eq("client_reference_id", pending.client_reference_id)
          .is("completed_at", null);
        if (expireError) throw expireError;
      }

      clientReferenceId = randomUUID();
      const { error: insertError } = await admin.from("pending_checkouts").insert({
        client_reference_id: clientReferenceId,
        request_key: randomUUID(),
        user_id: user.id,
        package_id: plan.id,
        billing_interval: interval,
        payment_link_id: choice.paymentLinkId,
        price_id: choice.priceId,
        expires_at: new Date(now + 24 * 60 * 60 * 1000).toISOString()
      });

      if (insertError) {
        // A concurrent checkout request can win the one-open-checkout-per-user index.
        if (insertError.code === "23505") {
          const { data: concurrent, error: concurrentError } = await admin
            .from("pending_checkouts")
            .select("client_reference_id,package_id,billing_interval,payment_link_id,price_id,expires_at")
            .eq("user_id", user.id)
            .is("completed_at", null)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (concurrentError) throw concurrentError;
          if (concurrent && new Date(concurrent.expires_at).getTime() > Date.now() &&
              sameChoice(concurrent, plan.id, interval, choice.paymentLinkId, choice.priceId)) {
            clientReferenceId = concurrent.client_reference_id;
          } else {
            return NextResponse.json({ error: "Another checkout is already being prepared for this account. Please retry in a moment." }, { status: 409 });
          }
        } else {
          throw insertError;
        }
      }
    }

    const checkoutUrl = new URL(choice.url);
    checkoutUrl.searchParams.set("client_reference_id", clientReferenceId);
    return NextResponse.json({ url: checkoutUrl.toString() });
  } catch (error) {
    console.error("Stripe Payment Link redirect error", error);
    return NextResponse.json({
      error: "Unable to start secure checkout. Please try again or contact Run Audit."
    }, { status: 500 });
  }
}
