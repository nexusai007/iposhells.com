"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";

export default function ForgotPasswordPage() {
  const [next, setNext] = useState("/account");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setNext(safeNext(new URLSearchParams(window.location.search).get("next"))), []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`;
      const { error } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      setMessage("If an account exists for that address, a password-reset email has been requested. Check your inbox and spam folder.");
    } catch {
      setMessage("We couldn't request a reset email just now. Please wait a moment and try again.");
    } finally { setBusy(false); }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">ACCOUNT RECOVERY</p><h1>Reset your password</h1>
    <p>Enter the email address associated with your account. We'll send a secure reset link if an account is registered.</p>
    <form onSubmit={submit}>
      <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
    </form>
    {message && <p role="status" className="auth-message">{message}</p>}
    <p><a href={`/auth/login?next=${encodeURIComponent(next)}`}>Back to sign in</a></p>
  </section></main>;
}
