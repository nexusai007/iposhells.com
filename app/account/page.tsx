"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Subscription = {
  status: string;
  plan_name: string | null;
  billing_interval: string;
  current_period_end: string | null;
  stripe_customer_id: string | null;
  cancel_at_period_end: boolean;
  workflow_ids: string[];
};

function readableWorkflow(id: string) {
  return id.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

export default function AccountPage() {
  const [email, setEmail] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const checkoutState = new URLSearchParams(window.location.search).get("checkout");
    const checkoutComplete = checkoutState === "success" || checkoutState === "complete";
    const checkoutSessionId = new URLSearchParams(window.location.search).get("session_id") || "";

    async function loadAccount() {
      if (!active) return;
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!user) {
          window.location.href = "/auth/login";
          return;
        }

        setEmail(user.email || "");
        let checkoutReconciled = false;
        if (checkoutComplete && checkoutSessionId) {
          // Recover only the exact Session Stripe returned for this customer.
          // This call never creates a new Checkout Session or initiates a charge.
          try {
            const response = await fetch("/api/stripe/checkout/reconcile", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ sessionId: checkoutSessionId })
            });
            const result = await response.json().catch(() => null);
            checkoutReconciled = response.ok && result?.ok === true && result?.reconciled === true;
          } catch {
            checkoutReconciled = false;
          }
        }
        const { data, error } = await supabase.from("subscriptions")
          .select("status,plan_name,billing_interval,current_period_end,stripe_customer_id,cancel_at_period_end,workflow_ids")
          .eq("user_id", user.id)
          .maybeSingle();
        if (error) throw error;
        if (!active) return;

        const current = data as Subscription | null;
        setSubscription(current);

        // Only bypass the account overview when this exact returned Stripe
        // Session was independently reconciled and the account now has an
        // active subscription. Pending, failed, canceled, or ambiguous checkouts
        // remain on this page with the existing safe guidance.
        // The authenticated account's active subscription is the final workspace
        // entitlement gate. If the signed webhook wins the race with recovery,
        // do not strand the customer on Account waiting for another manual click.
        if (checkoutComplete && current?.status === "active") {
          window.location.replace("/dashboard");
          return;
        }

        const waiting = checkoutComplete && (!current || current.status === "incomplete");
        if (waiting && attempts < 30) {
          setMessage("Payment was submitted. Run Audit is waiting for Stripe's signed confirmation. Please do not submit another payment; this page will update automatically.");
          attempts += 1;
          timer = setTimeout(loadAccount, 2000);
        } else if (waiting) {
          setMessage("Payment was submitted, but subscription activation has not yet been confirmed. Do not pay again. Contact Run Audit support so the payment can be reconciled.");
        } else if (current?.status === "active") {
          setMessage("Your subscription is active. Your selected Run Audit package is ready.");
        } else if (current && ["past_due", "unpaid"].includes(current.status)) {
          setMessage("Your subscription needs a billing update. Open Manage billing to review your payment method.");
        } else if (!current) {
          setMessage("");
        }
      } catch (err) {
        if (active) setMessage(err instanceof Error ? err.message : "Unable to load account details.");
      }
    }

    void loadAccount();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  async function portal() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not open billing portal.");
      window.location.href = data.url;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not open billing portal.");
      setBusy(false);
    }
  }

  async function signout() {
    await createSupabaseBrowserClient().auth.signOut();
    window.location.href = "/";
  }

  return <main className="tool-page"><section className="auth-card account-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">YOUR ACCOUNT</p><h1>Account overview</h1><p>{email}</p>
    <h2>Subscription</h2>
    {subscription ? <>
      <p>Plan: <strong>{subscription.plan_name || "Run Audit subscription"}</strong></p>
      <p>Status: <strong>{subscription.status}</strong></p>
      <p>Billing: {subscription.billing_interval === "year" ? "Annual" : "Monthly"}</p>
      {subscription.current_period_end && <p>Current period ends: {new Date(subscription.current_period_end).toLocaleDateString()}</p>}
      {subscription.cancel_at_period_end && <p>Your subscription is scheduled to end at the close of the current billing period.</p>}
      {subscription.status === "active" && subscription.workflow_ids?.length > 0 && <>
        <h2>Included workflows</h2>
        <ul>{subscription.workflow_ids.map((id) => <li key={id}>{readableWorkflow(id)}</li>)}</ul>
        <h2>Getting started</h2>
        <p>Your subscription is active. Keep this account page as your billing and package reference. Use Manage billing for invoices, payment methods, or subscription changes.</p>
      </>}
      {subscription.stripe_customer_id && <button className="button button-primary" disabled={busy} onClick={portal}>{busy ? "Opening portal…" : "Manage billing"}</button>}
      {subscription.status === "active" && <a className="button button-secondary" href="/dashboard">Open audit workspace</a>}
    </> : <>
      <p>No paid subscription is linked to this account yet.</p>
      <a className="button button-primary" href="/pricing">Compare plans</a>
    </>}
    {message && <p role="status" className="auth-message">{message}</p>}
    <button className="button button-secondary" onClick={signout}>Sign out</button>
  </section></main>;
}
