"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";

export default function SignupPage() {
  const [next, setNext] = useState("/account");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get("next")));
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage(""); setConfirmationPending(false);
    try {
      const callback = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { data, error } = await createSupabaseBrowserClient().auth.signUp({
        email, password, options: { emailRedirectTo: callback }
      });
      if (error) throw error;
      if (data.session) { window.location.href = next; return; }
      setConfirmationPending(true);
      setMessage("If this address is eligible for registration, a confirmation email has been sent. Check your inbox and spam folder.");
    } catch {
      setMessage("We couldn't complete registration. Check the details and try again.");
    } finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true); setMessage("");
    try {
      const callback = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { error } = await createSupabaseBrowserClient().auth.resend({
        type: "signup", email, options: { emailRedirectTo: callback }
      });
      if (error) throw error;
      setMessage("If this address has an unconfirmed account, a fresh confirmation email has been requested. Check your inbox and spam folder.");
    } catch {
      setMessage("We couldn't request another confirmation email just now. Wait a moment and try again.");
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
    {confirmationPending && <button type="button" className="button button-secondary" disabled={busy} onClick={resend}>{busy ? "Requesting…" : "Resend confirmation email"}</button>}
    <p>Already registered? <a href={`/auth/login?next=${encodeURIComponent(next)}`}>Sign in</a></p>
  </section></main>;
}
