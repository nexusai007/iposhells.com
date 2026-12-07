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
};

export default function AccountPage() {
  const [email, setEmail] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.href = "/auth/login"; return; }
        setEmail(user.email || "");
        const { data, error } = await supabase.from("subscriptions")
          .select("status,plan_name,billing_interval,current_period_end,stripe_customer_id,cancel_at_period_end")
          .eq("user_id", user.id).maybeSingle();
        if (error) throw error;
        if (active) setSubscription(data as Subscription | null);
      } catch (err) {
        if (active) setMessage(err instanceof Error ? err.message : "Unable to load account details.");
      }
    })();
    return () => { active = false; };
  }, []);

  async function portal() {
    setBusy(true); setMessage("");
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
      {subscription.stripe_customer_id && <button className="button button-primary" disabled={busy} onClick={portal}>{busy ? "Opening portal…" : "Manage billing"}</button>}
    </> : <>
      <p>No paid subscription is linked to this account yet.</p>
      <a className="button button-primary" href="/pricing">Compare plans</a>
    </>}
    {message && <p role="alert" className="auth-message">{message}</p>}
    <button className="button button-secondary" onClick={signout}>Sign out</button>
  </section></main>;
}
