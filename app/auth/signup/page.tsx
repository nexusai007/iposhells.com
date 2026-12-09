"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/account";
}

export default function SignupPage() {
  const [next, setNext] = useState("/account");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get("next")));
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const callback = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { data, error } = await createSupabaseBrowserClient().auth.signUp({
        email, password, options: { emailRedirectTo: callback }
      });
      if (error) throw error;
      // Supabase returns a session immediately when email confirmation is disabled.
      // Continue straight to the requested destination instead of leaving the customer
      // on a misleading "check your email" message with an already-authenticated session.
      if (data.session) {
        window.location.href = next;
        return;
      }
      setMessage("Check your email to confirm your account. You will then continue to secure checkout to pay for your selected plan.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to create account.");
    } finally { setBusy(false); }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">SECURE CUSTOMER REGISTRATION</p><h1>Create your account</h1>
    <p>Choose your Run Audit subscription and complete payment through secure Stripe checkout. Run Audit does not offer a free trial.</p>
    <form onSubmit={submit}>
      <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Password<input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/><small>Use at least 10 characters.</small></label>
      <button className="button button-primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
    </form>
    {message && <p role="status" className="auth-message">{message}</p>}
    <p>Already registered? <a href={`/auth/login?next=${encodeURIComponent(next)}`}>Sign in</a></p>
  </section></main>;
}
