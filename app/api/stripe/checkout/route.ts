import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPlan, type BillingInterval } from "@/lib/catalog";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in before subscribing." }, { status: 401 });

    const secret = process.env.STRIPE_SECRET_KEY;
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (!secret || !site) return NextResponse.json({ error: "Stripe configuration is incomplete." }, { status: 503 });

    const body = await request.json();
    const planId = typeof body.planId === "string" ? body.planId : "";
    const interval = body.interval as BillingInterval;
    if (!["month", "year"].includes(interval)) {
      return NextResponse.json({ error: "Choose monthly or annual billing." }, { status: 400 });
    }
    const plan = getPlan(planId);
    if (!plan) return NextResponse.json({ error: "Choose a valid Run Audit plan." }, { status: 400 });

    const { data: existing, error: lookupError } = await supabase
      .from("subscriptions")
      .select("stripe_customer_id,status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing && ["active", "trialing", "past_due", "unpaid", "paused"].includes(existing.status)) {
      return NextResponse.json({ error: "An existing subscription is already linked to this account. Use Manage billing to change or renew it." }, { status: 409 });
    }

    const amount = interval === "year" ? plan.annualUsd : plan.monthlyUsd;
    const stripe = new Stripe(secret);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: amount * 100,
          product_data: { name: plan.name, metadata: { plan_id: plan.id } },
          recurring: { interval }
        }
      }],
      customer: existing?.stripe_customer_id || undefined,
      customer_email: existing?.stripe_customer_id ? undefined : user.email || undefined,
      payment_method_collection: "always",
      allow_promotion_codes: true,
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          plan_id: plan.id,
          plan_name: plan.name,
          workflow_ids: plan.workflowIds.join(","),
          billing_interval: interval
        }
      },
      metadata: { supabase_user_id: user.id, plan_id: plan.id, billing_interval: interval },
      success_url: `${site}/account?checkout=success`,
      cancel_url: `${site}/checkout?plan=${plan.id}&checkout=cancelled`
    });
    if (!session.url) return NextResponse.json({ error: "Stripe did not return a checkout URL." }, { status: 502 });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Stripe checkout error", error);
    return NextResponse.json({ error: "Unable to create checkout. Please try again or contact Run Audit." }, { status: 500 });
  }
}
