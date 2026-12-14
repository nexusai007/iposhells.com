import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripeMode } from "@/lib/stripe-payment-links";

export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Sign in to safely close the cancelled checkout." }, { status: 401 });
    }

    const secret = process.env.STRIPE_SECRET_KEY;
    const expectedMode = process.env.STRIPE_EXPECTED_MODE;
    if (!secret || (expectedMode !== "test" && expectedMode !== "live")) {
      return NextResponse.json({ error: "Checkout cancellation is not configured." }, { status: 503 });
    }
    getStripeMode(secret, expectedMode);

    const admin = createSupabaseAdminClient();
    const { data: pending, error: pendingError } = await admin.from("pending_checkouts")
      .select("client_reference_id,stripe_checkout_session_id,completed_at")
      .eq("user_id", user.id)
      .is("completed_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pendingError) throw pendingError;
    if (!pending) return NextResponse.json({ ok: true, alreadyClosed: true });
    if (!pending.stripe_checkout_session_id) {
      const { error } = await admin.from("pending_checkouts").update({
        completed_at: new Date().toISOString()
      }).eq("client_reference_id", pending.client_reference_id).is("completed_at", null);
      if (error) throw error;
      return NextResponse.json({ ok: true, alreadyClosed: false });
    }

    const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
    const session = await stripe.checkout.sessions.retrieve(pending.stripe_checkout_session_id);
    if (session.status === "complete") {
      return NextResponse.json({
        error: "Stripe reports this checkout as completed. Check your account for payment confirmation; do not submit another payment."
      }, { status: 409 });
    }
    if (session.status === "open") {
      await stripe.checkout.sessions.expire(session.id);
    }

    const { error: closeError } = await admin.from("pending_checkouts").update({
      completed_at: new Date().toISOString()
    })
      .eq("client_reference_id", pending.client_reference_id)
      .eq("stripe_checkout_session_id", session.id)
      .is("completed_at", null);
    if (closeError) throw closeError;

    return NextResponse.json({ ok: true, alreadyClosed: false });
  } catch (error) {
    console.error("Cancelled checkout reconciliation failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({
      error: "We could not confirm the previous checkout was closed. Do not start another payment yet; refresh your account or contact support."
    }, { status: 500 });
  }
}
