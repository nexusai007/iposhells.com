"use client";

import { useEffect, useState } from "react";
import { PLANS, type BillingInterval } from "@/lib/catalog";

export default function CheckoutPage() {
  const [planId, setPlanId] = useState("enterprise-suite");
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancellationReady, setCancellationReady] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedPlan = params.get("plan");
    if (requestedPlan && PLANS.some(item => item.id === requestedPlan)) setPlanId(requestedPlan);
    const requestedInterval = params.get("interval");
    if (requestedInterval === "month" || requestedInterval === "year") setInterval(requestedInterval);
    if (params.get("checkout") !== "cancelled") {
      // Recover only an existing account-bound paid Session; never create another charge.
      void fetch("/api/stripe/checkout/reconcile", { method: "POST" })
        .then(async response => {
          const data = await response.json();
          if (response.ok && data?.ok === true && data?.reconciled === true) {
            window.location.replace("/dashboard/command-center");
          }
        })
        .catch(() => null);
    }
    if (params.get("checkout") === "cancelled") {
      setNotice("Closing the previous Stripe checkout safely…");
      setCancelling(true);
      setCancellationReady(false);
      const purchaseReference = params.get("purchase_reference") || "";
      if (!purchaseReference) {
        setNotice("Your previous purchase reference was not returned. Do not pay again from another tab; refresh this page and resume the same package if it is still open.");
        setCancellationReady(true);
        setCancelling(false);
        return;
      }
      fetch("/api/stripe/guest-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purchaseReference })
      })
        .then(async response => {
          const data = await response.json();
          if (response.status === 409 && data.code === "PURCHASE_CONFIRMATION_PENDING" && data.claimUrl) {
            window.location.replace(data.claimUrl);
            return;
          }
          if (!response.ok) throw new Error(data.error || "Previous checkout could not be closed safely.");
          setNotice("Checkout cancelled. No payment was taken. You can safely choose another package or billing interval.");
          setCancellationReady(true);
        })
        .catch(cause => setError(cause instanceof Error ? cause.message : "Previous checkout could not be closed."))
        .finally(() => setCancelling(false));
    }
  }, []);

  const plan = PLANS.find(item => item.id === planId) || PLANS[2];
  const amount = interval === "year" ? plan.annualUsd : plan.monthlyUsd;

  async function checkout() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/stripe/guest-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id, interval, email })
      });
      const data = await response.json();
      if (response.status === 409 && data.code === "CHECKOUT_RECONCILIATION_REQUIRED") {
        const recoveryResponse = await fetch("/api/stripe/checkout/reconcile", { method: "POST" });
        const recovery = await recoveryResponse.json();
        if (recoveryResponse.ok && recovery?.ok === true && recovery?.reconciled === true) {
          window.location.replace("/dashboard/command-center");
          return;
        }
        throw new Error(recovery.error || "Payment could not yet be confirmed. Do not submit another payment.");
      }
      if ((response.status === 409 && (data.code === "PURCHASE_AWAITING_CLAIM" || data.code === "PURCHASE_CONFIRMATION_PENDING")) && data.claimUrl) {
        window.location.replace(data.claimUrl);
        return;
      }
      if (!response.ok) throw new Error(data.error || "Unable to start secure checkout.");
      if (!data.url) throw new Error("Checkout URL was not returned.");
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout could not be started.");
      setBusy(false);
    }
  }

  return <main className="tool-page">
    <header className="tool-header">
      <a className="brand" href="/"><img src="/run-logo.jpg" alt="Run Audit logo" width="44" height="44"/><span>Run Audit</span></a>
      <nav><a href="/pricing">Pricing</a><a href="/auth/login">Sign in</a></nav>
    </header>
    <section className="tool-intro">
      <p className="eyebrow">SECURE SUBSCRIPTION CHECKOUT</p>
      <h1>Choose your Run Audit plan.</h1>
      <p>Review your package and billing interval. Payment is collected securely through Stripe. All prices are in USD. There is no free trial.</p>
    </section>
    <section className="checkout-layout">
      <div className="calculator-card">
        <label className="billing-choice">Subscription package
          <select value={plan.id} onChange={e=>setPlanId(e.target.value)}>
            {PLANS.map(item=><option key={item.id} value={item.id}>{item.name} — ${item.monthlyUsd.toLocaleString("en-US")} / month</option>)}
          </select>
        </label>
        <label className="billing-choice">Billing interval
          <select value={interval} onChange={e=>setInterval(e.target.value as BillingInterval)}>
            <option value="month">Monthly</option>
            <option value="year">Annual — pay for 10 months, receive 12</option>
          </select>
        </label>
        <p className="fine-print">There are no free trials or trial subscriptions.</p>
      </div>
      <aside className="results-card">
        <p className="eyebrow">ORDER SUMMARY</p>
        <h2>{plan.name}</h2>
        <div className="result-line"><span>Billing</span><strong>{interval === "month" ? "Monthly" : "Annual"}</strong></div>
        <div className="result-line"><span>Subscription price</span><strong>${amount.toLocaleString("en-US")} / {interval === "month" ? "month" : "year"}</strong></div>
        {interval === "year" && <p className="fine-print">Annual price reflects 10 months of the monthly rate for 12 months of service.</p>}
        <label className="billing-choice">Email address
          <input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/>
        </label>
        <p className="fine-print">After payment, create or sign in to a Run Audit account using this same email address. We verify your email before activating your private workspace.</p>
        <button className="button button-primary" disabled={busy || cancelling || !cancellationReady || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onClick={checkout}>{cancelling ? "Closing previous checkout…" : busy ? "Opening secure checkout…" : "Continue to secure payment"}</button>
        <p className="fine-print">Your payment details are entered on Stripe’s secure checkout page. Listed prices are in USD; applicable taxes are not included in the displayed subscription price.</p>
        {notice && <p className="auth-message" role="status">{notice}</p>}
        {error && <p className="auth-message" role="alert">{error}</p>}
        <p><a href="/pricing">Return to plan comparison</a></p>
      </aside>
    </section>
  </main>;
}
