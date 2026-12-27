"use client";

import { FormEvent, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`;
      const { error } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (error) throw error;
      setMessage("If an account exists for that email address, a password-reset link has been sent. Check your inbox and spam folder.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not process the password-reset request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">ACCOUNT RECOVERY</p><h1>Forgot your password?</h1>
    <p>Enter the email address associated with your Run Audit account. If an account exists, we will send a secure reset link.</p>
    <form onSubmit={submit}>
      <label>Email address<input type="email" required autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)}/></label>
      <button className="button button-primary" disabled={busy}>{busy ? "Sending reset link…" : "Send reset link"}</button>
    </form>
    {message && <p role="status" className="auth-message">{message}</p>}
    <p><a href="/auth/login">Return to sign in</a></p>
  </section></main>;
}
