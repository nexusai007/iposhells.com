import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPlan } from "@/lib/catalog";
import { getChoiceByPaymentLink, getPaymentChoice, getStripeMode, isStripeEventModeValid } from "@/lib/stripe-payment-links";
import { getRiskEventChargeId, getRiskEventCustomerIdFromPayload } from "@/lib/stripe-risk-events";
import { resolveRunAuditSubscriptionMapping } from "@/lib/stripe-subscription-mapping";
import type { StripeMode } from "@/lib/stripe-payment-links";

const INVOICE_EVENTS = new Set(["invoice.paid", "invoice.payment_failed"]);

const RISK_EVENTS = new Set([
  "charge.dispute.created",
  "charge.refunded",
  "radar.early_fraud_warning.created"
]);

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.collection_paused",
  "customer.subscription.collection_resumed",
  "customer.subscription.pending_update_applied",
  "customer.subscription.pending_update_expired"
]);

async function setEventState(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  eventId: string,
  status: "processed" | "failed",
  errorMessage?: string
) {
  const { error } = await admin.from("stripe_webhook_events").update({
    status,
    processing_started_at: null,
    last_error: status === "failed" ? (errorMessage || "Unknown webhook processing error").slice(0, 1000) : null,
    ...(status === "processed" ? { processed_at: new Date().toISOString() } : {})
  }).eq("event_id", eventId);
  if (error) throw error;
}

function stripeObjectId(value: string | { id: string } | null | undefined) {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

function invoiceSubscriptionId(invoice: Stripe.Invoice) {
  const current = invoice as unknown as {
    parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
    subscription?: string | { id: string } | null;
  };
  return stripeObjectId(current.parent?.subscription_details?.subscription) ||
    stripeObjectId(current.subscription);
}

async function resolveRunAuditSubscription(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  subscription: Stripe.Subscription,
  mode: StripeMode
): Promise<{ accountId: string; packageId: string; interval: "month" | "year" } | null> {
  const metadataMapping = resolveRunAuditSubscriptionMapping(subscription, mode);
  if (metadataMapping) return metadataMapping;

  // Stripe also delivers account-wide events for unrelated products. Resolve a
  // legacy Run Audit subscription through its verified Stripe ID mapping, but
  // still validate the actual Stripe price, currency, interval and no-trial rule.
  const { data: mapping, error } = await admin.from("subscriptions")
    .select("user_id,package_id,billing_interval")
    .eq("stripe_subscription_id", subscription.id)
    .maybeSingle();
  if (error) throw error;
  if (!mapping || !mapping.user_id || !mapping.package_id) return null;

  const interval = mapping.billing_interval === "year" ? "year" :
    mapping.billing_interval === "month" ? "month" : null;
  if (!interval) return null;

  return resolveRunAuditSubscriptionMapping(subscription, mode, {
    accountId: mapping.user_id,
    packageId: mapping.package_id,
    interval
  });
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const expectedMode = process.env.STRIPE_EXPECTED_MODE;
  if (!secret || !webhookSecret || (expectedMode !== "test" && expectedMode !== "live")) {
    return NextResponse.json({ error: "Stripe webhook is not configured for this deployment mode." }, { status: 503 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing Stripe signature." }, { status: 400 });

  const stripe = new Stripe(secret, { apiVersion: "2026-11-18.endive" });
  const rawBody = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid Stripe webhook signature." }, { status: 400 });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient> | null = null;
  let claimed = false;

  try {
    const mode = getStripeMode(secret, expectedMode);
    if (!isStripeEventModeValid(event.livemode, mode)) {
      return NextResponse.json({ error: "Stripe event mode does not match this deployment." }, { status: 400 });
    }
    // Safe operational breadcrumb: never log customer, payment, or subscription data.
    console.info("Stripe webhook signature verified", {
      eventId: event.id,
      eventType: event.type,
      livemode: event.livemode
    });
    admin = createSupabaseAdminClient();

    // The database function atomically claims an event and safely reclaims failed or stale work.
    const { data: claim, error: claimError } = await admin.rpc("claim_stripe_webhook_event", {
      p_event_id: event.id,
      p_event_type: event.type
    });
    if (claimError) throw claimError;
    if (claim === "processed") return NextResponse.json({ received: true, duplicate: true });
    if (claim !== "claimed") {
      // Another invocation owns this event. A 5xx asks Stripe to retry rather than losing it.
      return NextResponse.json({ error: "Webhook event is already being processed." }, { status: 500 });
    }
    claimed = true;

    let subscription: Stripe.Subscription | null = null;
    let accountId: string | null = null;
    let packageId: string | null = null;
    let interval: "month" | "year" | null = null;

    if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
      const expiredSession = event.data.object as Stripe.Checkout.Session;
      if (expiredSession.client_reference_id) {
        // The checkout route normally persists the Session ID before Stripe delivers
        // this event. The old NULL-only predicate therefore skipped the common case,
        // leaving a closed checkout marked as unfinished. Accept either the exact
        // Session ID or NULL (the narrow webhook-before-persist race), and persist
        // the ID atomically so a different Session can never close this reference.
        const { error: guestExpireError } = await admin.from("pending_purchases")
          .update({ status: event.type === "checkout.session.expired" ? "expired" : "payment_failed", updated_at: new Date().toISOString() })
          .eq("purchase_reference", expiredSession.client_reference_id)
          .in("status", ["created","checkout_open"]);
        if (guestExpireError) throw guestExpireError;
        const { error: expireError } = await admin.from("pending_checkouts")
          .update({
            stripe_checkout_session_id: expiredSession.id,
            completed_at: new Date().toISOString()
          })
          .eq("client_reference_id", expiredSession.client_reference_id)
          .is("completed_at", null)
          .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + expiredSession.id);
        if (expireError) throw expireError;
      }
      await setEventState(admin, event.id, "processed");
      return NextResponse.json({ received: true, checkoutClosed: true });
    }

    if (INVOICE_EVENTS.has(event.type)) {
      const eventInvoice = event.data.object as Stripe.Invoice;
      const invoice = await stripe.invoices.retrieve(eventInvoice.id, {
        expand: ["parent.subscription_details.subscription"]
      });
      const subscriptionId = invoiceSubscriptionId(invoice);
      if (!subscriptionId) {
        await setEventState(admin, event.id, "processed");
        return NextResponse.json({ received: true, ignored: true, reason: "invoice_not_linked_to_subscription" });
      }

      subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const mapping = await resolveRunAuditSubscription(admin, subscription, mode);
      if (!mapping) {
        await setEventState(admin, event.id, "processed");
        return NextResponse.json({ received: true, ignored: true, reason: "not_a_run_audit_subscription" });
      }
      accountId = mapping.accountId;
      packageId = mapping.packageId;
      interval = mapping.interval;
    }

    if (RISK_EVENTS.has(event.type)) {
      const riskObject = event.data.object as unknown as {
        id?: string;
        charge?: string | { id: string } | null;
        customer?: string | { id: string } | null;
        amount?: number;
        amount_refunded?: number;
        currency?: string;
        refunded?: boolean;
        status?: string;
        reason?: string;
        actionable?: boolean;
        fraud_type?: string;
        created?: number;
      };
      const chargeId = getRiskEventChargeId(event.type, riskObject);
      let customerId: string | null = getRiskEventCustomerIdFromPayload(event.type, riskObject);
      let invoiceId: string | null = null;
      let subscriptionId: string | null = null;
      let riskUserId: string | null = null;

      // charge.refunded includes its customer reference in the signed payload;
      // avoid an additional Stripe read permission for that event type.
      if (chargeId && !customerId) {
        const charge = await stripe.charges.retrieve(chargeId);
        customerId = stripeObjectId(charge.customer);
      }
      // Resolve the charge through the first-class Stripe Customer mapping.
      if (customerId) {
        const { data: mapping, error: mappingError } = await admin.from("subscriptions")
          .select("user_id,stripe_subscription_id")
          .eq("stripe_customer_id", customerId)
          .maybeSingle();
        if (mappingError) throw mappingError;
        if (mapping) {
          riskUserId = mapping.user_id;
          subscriptionId = mapping.stripe_subscription_id;
        }
      }

      const { error: riskInsertError } = await admin.from("stripe_risk_events").upsert({
        stripe_event_id: event.id,
        event_type: event.type,
        user_id: riskUserId,
        stripe_charge_id: chargeId,
        stripe_customer_id: customerId,
        stripe_invoice_id: invoiceId,
        stripe_subscription_id: subscriptionId,
        status: "needs_review",
        event_summary: {
          amount: riskObject.amount ?? null,
          amount_refunded: riskObject.amount_refunded ?? null,
          currency: riskObject.currency ?? null,
          refunded: riskObject.refunded ?? null,
          dispute_status: riskObject.status ?? null,
          dispute_reason: riskObject.reason ?? null,
          actionable: riskObject.actionable ?? null,
          fraud_type: riskObject.fraud_type ?? null,
          created: riskObject.created ?? null
        }
      }, { onConflict: "stripe_event_id" });
      if (riskInsertError) throw riskInsertError;

      if (riskUserId) {
        const { error: activityError } = await admin.from("automation_events").insert({
          user_id: riskUserId,
          event_type: "billing.risk_review_required",
          payload: {
            stripe_event_id: event.id,
            event_type: event.type,
            stripe_charge_id: chargeId,
            stripe_customer_id: customerId,
            stripe_invoice_id: invoiceId,
            stripe_subscription_id: subscriptionId
          }
        });
        if (activityError) throw activityError;
      }

      await setEventState(admin, event.id, "processed");
      return NextResponse.json({ received: true, riskReviewRecorded: true });
    }

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;

      const subscriptionId = stripeObjectId(session.subscription);
      if (session.mode !== "subscription" || !subscriptionId) {
        throw new Error("Checkout is not a subscription session.");
      }
      if (session.payment_status !== "paid") {
        throw new Error("Checkout payment is not confirmed as paid.");
      }

      const paymentLinkId = stripeObjectId(session.payment_link);
      // New checkouts use a server-created, idempotent Checkout Session so the Session
      // ID can be persisted before the customer pays. Older Payment Link sessions are
      // still accepted during the migration window.
      const choice = paymentLinkId
        ? getChoiceByPaymentLink(paymentLinkId, mode)
        : getPaymentChoice(session.metadata?.plan_id || "", session.metadata?.billing_interval || "", mode);
      if (!choice) throw new Error("Checkout does not map to one of the six approved Run Audit package prices.");
      if (!session.client_reference_id) throw new Error("Missing server-created checkout reference.");
      if (!paymentLinkId && !session.metadata?.supabase_user_id) {
        throw new Error("Server-created Checkout Session is missing its account binding.");
      }

      // Visitor-first 7.0 purchases are verified and recorded as paid, but are
      // deliberately NOT granted an account entitlement until a verified user claims them.
      const { data: guestPurchase, error: guestLookupError } = await admin.from("pending_purchases")
        .select("id,purchase_reference,checkout_email,package_id,billing_interval,payment_link_id,price_id,stripe_mode,amount_total,currency,status,expires_at,stripe_checkout_session_id,stripe_subscription_id")
        .eq("purchase_reference", session.client_reference_id)
        .maybeSingle();
      if (guestLookupError) throw guestLookupError;
      if (guestPurchase) {
        const stripeCheckoutEmail = (session.customer_details?.email || session.customer_email || "").trim().toLowerCase();
        if (stripeCheckoutEmail !== guestPurchase.checkout_email.trim().toLowerCase() ||
            session.metadata?.guest_purchase_reference !== guestPurchase.purchase_reference ||
            guestPurchase.stripe_mode !== mode ||
            guestPurchase.payment_link_id !== choice.paymentLinkId ||
            guestPurchase.price_id !== choice.priceId ||
            guestPurchase.package_id !== choice.planId ||
            guestPurchase.billing_interval !== choice.interval ||
            session.metadata?.plan_id !== guestPurchase.package_id ||
            session.metadata?.billing_interval !== guestPurchase.billing_interval ||
            session.metadata?.stripe_mode !== mode) {
          throw new Error("Guest checkout metadata does not match the durable purchase record.");
        }
        if (guestPurchase.stripe_checkout_session_id && guestPurchase.stripe_checkout_session_id !== session.id) {
          throw new Error("Guest purchase reference was already used by a different Stripe Session.");
        }
        if (guestPurchase.status === "claimed") {
          if (guestPurchase.stripe_subscription_id !== subscriptionId) throw new Error("Claimed purchase subscription mismatch.");
          await setEventState(admin, event.id, "processed");
          return NextResponse.json({ received: true, duplicate: true, alreadyClaimed: true });
        }
        if (guestPurchase.status === "paid") {
          if (guestPurchase.stripe_subscription_id !== subscriptionId || guestPurchase.stripe_checkout_session_id !== session.id) {
            throw new Error("Paid purchase cannot be rebound to another Stripe Session.");
          }
          await setEventState(admin, event.id, "processed");
          return NextResponse.json({ received: true, duplicate: true, awaitingAccountClaim: true });
        }
        if (!["created","checkout_open"].includes(guestPurchase.status) ||
            (!guestPurchase.stripe_checkout_session_id && new Date(guestPurchase.expires_at).getTime() < Date.now())) {
          throw new Error("Guest purchase reference is expired or no longer claimable.");
        }
        const lineItems = await stripe.checkout.sessions.listLineItems(session.id, { limit: 2 });
        if (lineItems.data.length !== 1 || lineItems.data[0].quantity !== 1 || stripeObjectId(lineItems.data[0].price) !== choice.priceId || session.currency !== guestPurchase.currency) {
          throw new Error("Guest checkout line item does not match the approved RunAudit price.");
        }
        const purchasedPrice = await stripe.prices.retrieve(choice.priceId);
        if (purchasedPrice.currency !== guestPurchase.currency ||
            purchasedPrice.unit_amount !== guestPurchase.amount_total ||
            purchasedPrice.recurring?.interval !== choice.interval ||
            (purchasedPrice.recurring?.interval_count ?? 1) !== 1) {
          throw new Error("Guest purchase amount, currency or billing interval failed verification.");
        }
        const guestSubscription = await stripe.subscriptions.retrieve(subscriptionId);
        const customerId = stripeObjectId(session.customer);
        if (guestSubscription.status !== "active" || guestSubscription.trial_start || guestSubscription.trial_end ||
            !customerId || stripeObjectId(guestSubscription.customer) !== customerId) {
          throw new Error("Guest subscription is not confirmed active, paid and without a trial.");
        }
        const { data: paidPurchase, error: paidError } = await admin.from("pending_purchases")
          .update({
            status: "paid",
            stripe_checkout_session_id: session.id,
            stripe_customer_id: customerId,
            stripe_subscription_id: subscriptionId,
            paid_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq("id", guestPurchase.id)
          .in("status", ["created","checkout_open"])
          .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + session.id)
          .select("id")
          .maybeSingle();
        if (paidError) throw paidError;
        if (!paidPurchase) throw new Error("Guest purchase could not be atomically marked paid.");
        await setEventState(admin, event.id, "processed");
        return NextResponse.json({ received: true, awaitingAccountClaim: true });
      }

      const { data: pending, error: pendingError } = await admin.from("pending_checkouts")
        .select("client_reference_id,request_key,user_id,package_id,billing_interval,payment_link_id,price_id,expires_at,stripe_checkout_session_id,completed_at")
        .eq("client_reference_id", session.client_reference_id)
        .maybeSingle();
      if (pendingError) throw pendingError;
      if (!pending) throw new Error("Checkout reference is unknown.");

      if (!pending.request_key || pending.payment_link_id !== choice.paymentLinkId ||
          pending.price_id !== choice.priceId ||
          pending.package_id !== choice.planId ||
          pending.billing_interval !== choice.interval) {
        throw new Error("The approved price, package and billing interval do not match the server-created checkout record.");
      }
      if (session.metadata?.supabase_user_id && session.metadata.supabase_user_id !== pending.user_id) {
        throw new Error("Checkout metadata does not match the account bound to the server-created reference.");
      }
      if (session.metadata?.plan_id && session.metadata.plan_id !== pending.package_id) {
        throw new Error("Checkout metadata package does not match the server-created reference.");
      }
      if (session.metadata?.billing_interval && session.metadata.billing_interval !== pending.billing_interval) {
        throw new Error("Checkout metadata billing interval does not match the server-created reference.");
      }
      if (pending.stripe_checkout_session_id && pending.stripe_checkout_session_id !== session.id) {
        throw new Error("This checkout reference has already been consumed by a different Stripe session.");
      }
      if (pending.completed_at && pending.stripe_checkout_session_id !== session.id) {
        throw new Error("This checkout reference is no longer open.");
      }
      if (!pending.stripe_checkout_session_id && new Date(pending.expires_at).getTime() < Date.now()) {
        throw new Error("Checkout reference expired.");
      }

      const [lineItems, linkItems, paymentLink] = await Promise.all([
        stripe.checkout.sessions.listLineItems(session.id, { limit: 2 }),
        paymentLinkId ? stripe.paymentLinks.listLineItems(choice.paymentLinkId, { limit: 2 }) : Promise.resolve(null),
        paymentLinkId ? stripe.paymentLinks.retrieve(choice.paymentLinkId) : Promise.resolve(null)
      ]);
      if (paymentLinkId) {
        if (!paymentLink || !paymentLink.active || !linkItems) {
          throw new Error("The configured Run Audit Payment Link is unavailable or inactive.");
        }
        const trialDays = paymentLink.subscription_data?.trial_period_days;
        if (typeof trialDays === "number" && trialDays > 0) {
          throw new Error("A free trial is not permitted for Run Audit subscriptions.");
        }
        if (linkItems.data.length !== 1 ||
            stripeObjectId(linkItems.data[0].price) !== choice.priceId) {
          throw new Error("The approved Payment Link no longer matches its configured Run Audit price.");
        }
      }
      if (lineItems.data.length !== 1) {
        throw new Error("Checkout must contain exactly one subscription item.");
      }

      const sessionPriceId = stripeObjectId(lineItems.data[0].price);
      if (!sessionPriceId || sessionPriceId !== choice.priceId) {
        throw new Error("The purchased price does not match the approved Run Audit price.");
      }

      const purchasedPrice = await stripe.prices.retrieve(sessionPriceId);
      if (purchasedPrice.currency !== "usd" ||
          purchasedPrice.unit_amount !== choice.amount * 100 ||
          purchasedPrice.recurring?.interval !== choice.interval ||
          (purchasedPrice.recurring?.interval_count ?? 1) !== 1) {
        throw new Error("The purchased price amount, currency or billing interval does not match the approved package.");
      }

      const plan = getPlan(choice.planId);
      if (!plan) throw new Error("The approved Run Audit package is missing from the server catalog.");

      const { data: authUser, error: userError } = await admin.auth.admin.getUserById(pending.user_id);
      if (userError || !authUser.user) throw new Error("The checkout reference is not linked to a valid Run Audit account.");

      subscription = await stripe.subscriptions.retrieve(subscriptionId);
      if (subscription.status !== "active" || subscription.trial_start || subscription.trial_end) {
        throw new Error("Stripe has not confirmed an active, paid, no-trial Run Audit subscription.");
      }
      const sessionCustomerId = stripeObjectId(session.customer);
      const subscriptionCustomerId = stripeObjectId(subscription.customer);
      if (!subscriptionCustomerId || (sessionCustomerId && sessionCustomerId !== subscriptionCustomerId)) {
        throw new Error("Checkout and subscription customer records do not match.");
      }

      accountId = pending.user_id;
      packageId = plan.id;
      interval = choice.interval;

      // Claim the exact one-time checkout reference BEFORE writing account metadata
      // to Stripe. Otherwise a failed claim could leave a subscription carrying trusted
      // RunAudit metadata; a later subscription.updated event could then grant access
      // despite the checkout reference never having been consumed successfully.
      const { data: claimedCheckout, error: checkoutClaimError } = await admin.from("pending_checkouts")
        .update({
          stripe_checkout_session_id: session.id,
          stripe_subscription_id: subscription.id,
          completed_at: new Date().toISOString()
        })
        .eq("client_reference_id", session.client_reference_id)
        .eq("user_id", pending.user_id)
        .eq("package_id", pending.package_id)
        .eq("billing_interval", pending.billing_interval)
        .eq("price_id", choice.priceId)
        .or("stripe_checkout_session_id.is.null,stripe_checkout_session_id.eq." + session.id)
        .or("stripe_subscription_id.is.null,stripe_subscription_id.eq." + subscription.id)
        .select("client_reference_id")
        .maybeSingle();
      if (checkoutClaimError) throw checkoutClaimError;
      if (!claimedCheckout) throw new Error("The one-time checkout reference could not be safely claimed.");

      // If metadata update or the subsequent entitlement write fails, Stripe retries
      // the same event. The same Session/Subscription claim is idempotently reusable.
      subscription = await stripe.subscriptions.update(subscription.id, {
        metadata: {
          ...subscription.metadata,
          supabase_user_id: accountId,
          plan_id: packageId,
          plan_name: plan.name,
          billing_interval: interval
        }
      });
    } else if (SUBSCRIPTION_EVENTS.has(event.type)) {
      const eventSubscription = event.data.object as Stripe.Subscription;
      // Always retrieve the latest state. Stripe can deliver lifecycle events out of order;
      // the event snapshot may predate metadata written by checkout.session.completed.
      subscription = await stripe.subscriptions.retrieve(eventSubscription.id);
      const mapping = await resolveRunAuditSubscription(admin, subscription, mode);
      if (!mapping) {
        await setEventState(admin, event.id, "processed");
        return NextResponse.json({ received: true, ignored: true, reason: "not_a_run_audit_subscription" });
      }
      accountId = mapping.accountId;
      packageId = mapping.packageId;
      interval = mapping.interval;
    } else if (!INVOICE_EVENTS.has(event.type)) {
      await setEventState(admin, event.id, "processed");
      return NextResponse.json({ received: true, ignored: true });
    }

    const plan = packageId ? getPlan(packageId) : null;
    if (!subscription || !accountId || !plan || !interval) {
      throw new Error("Verified checkout is missing its subscription, account or package mapping.");
    }

    const customerId = stripeObjectId(subscription.customer);
    const subscriptionItem = subscription.items.data[0];
    if (!customerId || !subscriptionItem) throw new Error("Stripe subscription is missing its customer or price item.");

    const itemPeriodEnd = (subscriptionItem as Stripe.SubscriptionItem & { current_period_end?: number }).current_period_end;
    const legacyPeriodEnd = (subscription as unknown as { current_period_end?: number }).current_period_end;
    const periodEnd = itemPeriodEnd ?? legacyPeriodEnd;

    const { error: upsertError } = await admin.from("subscriptions").upsert({
      user_id: accountId,
      stripe_customer_id: customerId,
      stripe_subscription_id: subscription.id,
      status: subscription.status,
      package_id: plan.id,
      plan_name: plan.name,
      billing_interval: interval,
      workflow_ids: [...plan.workflowIds],
      currency: subscriptionItem.price.currency || "usd",
      amount_total: subscriptionItem.price.unit_amount ?? null,
      trial_start: null,
      trial_end: null,
      current_period_end: typeof periodEnd === "number" ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: subscription.cancel_at_period_end,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (upsertError) throw upsertError;

    await setEventState(admin, event.id, "processed");
    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown webhook processing error";
    if (admin && claimed) {
      try {
        await setEventState(admin, event.id, "failed", message);
      } catch (stateError) {
        console.error("Unable to record failed Stripe webhook state", stateError);
      }
    }
    console.error("Stripe webhook processing failed", { eventId: event.id, eventType: event.type, message });
    return NextResponse.json({ error: "Webhook processing failed; Stripe may retry." }, { status: 500 });
  }
}
