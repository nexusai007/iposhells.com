"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function CheckoutClaimPage() {
  const [sessionId, setSessionId] = useState("");
  const [state, setState] = useState<"loading"|"signed_out"|"confirm_email"|"claiming"|"error">("loading");
  const [message, setMessage] = useState("Verifying your payment and account…");

  useEffect(() => {
    let active = true;
    const id = new URLSearchParams(window.location.search).get("session_id") || "";
    setSessionId(id);
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) {
      setState("error"); setMessage("The checkout reference is missing or invalid."); return;
    }
    async function run() {
      try {
        const { data: { user }, error } = await createSupabaseBrowserClient().auth.getUser();
        if (error) throw error;
        if (!active) return;
        if (!user) { setState("signed_out"); setMessage("Your payment is being verified. Create an account or sign in with the same email address used at checkout."); return; }
        if (!user.email_confirmed_at) { setState("confirm_email"); setMessage("Confirm your account email first. Then return to this page to securely claim your paid subscription."); return; }
        setState("claiming");
        for (let attempt = 0; attempt < 15; attempt += 1) {
          if (!active) return;
          setMessage(attempt === 0
            ? "Your payment is being verified. Linking your subscription to your verified account…"
            : "Waiting for Stripe's signed payment confirmation. You will not be charged again…");
          const response = await fetch("/api/stripe/guest-claim", {
            method: "POST",
            headers: { "content-type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({ sessionId: id })
          });
          const result = await response.json();
          if (response.ok && result?.ok === true) {
            window.location.replace("/dashboard/command-center");
            return;
          }
          if (response.status === 409 &&
              typeof result?.error === "string" &&
              result.error.includes("has not yet confirmed this purchase as paid")) {
            await new Promise(resolve => setTimeout(resolve, 2000));
            continue;
          }
          throw new Error(result?.error || "The paid purchase could not yet be claimed.");
        }
        throw new Error("Stripe confirmation is still pending. Do not pay again. Return to this page later to finish activation.");
      } catch (cause) {
        if (!active) return;
        setState("error");
        setMessage(cause instanceof Error ? cause.message : "We could not complete account activation.");
      }
    }
    void run();
    return () => { active = false; };
  }, []);

  const next = `/checkout/claim?session_id=${encodeURIComponent(sessionId)}`;
  const signup = `/auth/signup?next=${encodeURIComponent(next)}`;
  const login = `/auth/login?next=${encodeURIComponent(next)}`;

  return <main className="tool-page">
    <section className="auth-card">
      <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
      <p className="eyebrow">SECURE PURCHASE ACTIVATION</p>
      <h1>Activate your Run Audit workspace</h1>
      <p role="status" className="auth-message">{message}</p>
      {state === "signed_out" && <>
        <p>Use the same email address you entered at Stripe checkout. A verified email is required before subscription access can be activated.</p>
        <a className="button button-primary" href={signup}>Create your account</a>
        <p>Already have an account? <a href={login}>Sign in</a></p>
      </>}
      {state === "confirm_email" && <>
        <p>Open the confirmation message from Run Audit, confirm your email, then return here. Your payment will not be charged again.</p>
        <a href={login}>Return to sign in</a>
      </>}
      {state === "claiming" && <p>Keep this page open while activation completes. You will be taken to your private workspace automatically.</p>}
      {state === "error" && <p>Your payment is not being submitted again. If the issue persists, contact Run Audit support with your checkout reference.</p>}
      <p><a href="/pricing">View packages</a></p>
    </section>
  </main>;
}
