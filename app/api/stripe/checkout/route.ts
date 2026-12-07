import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentChoice } from "@/lib/stripe-payment-links";
import { getPlan } from "@/lib/catalog";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Please sign in before subscribing." }, { status: 401 });

    const body = await request.json();
    const planId = typeof body.planId === "string" ? body.planId : "";
    const interval = typeof body.interval === "string" ? body.interval : "";
    const plan = getPlan(planId);
    const choice = getPaymentChoice(planId, interval);
    if (!plan || !choice) return NextResponse.json({ error: "Choose a valid Run Audit package and billing interval." }, { status: 400 });

    const { data: existing, error: lookupError } = await supabase
      .from("subscriptions").select("status").eq("user_id", user.id).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing && ["active", "trialing", "past_due", "unpaid", "paused"].includes(existing.status)) {
      return NextResponse.json({ error: "A subscription is already linked to this account. Use Manage billing to make changes." }, { status: 409 });
    }

    // Never expose the Supabase user ID in a customer-editable Stripe URL.
    // Store a random, short-lived reference that the signed webhook resolves server-side.
    const clientReferenceId = randomUUID();
    const admin = createSupabaseAdminClient();
    const { error: insertError } = await admin.from("pending_checkouts").insert({
      client_reference_id: clientReferenceId,
      user_id: user.id,
      package_id: plan.id,
      billing_interval: interval,
      payment_link_id: choice.paymentLinkId,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    });
    if (insertError) throw insertError;

    const checkoutUrl = new URL(choice.url);
    checkoutUrl.searchParams.set("client_reference_id", clientReferenceId);
    return NextResponse.json({ url: checkoutUrl.toString() });
  } catch (error) {
    console.error("Stripe Payment Link redirect error", error);
    return NextResponse.json({ error: "Unable to start secure checkout. Please try again or contact Run Audit." }, { status: 500 });
  }
}
