"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function establishRecoverySession() {
      const supabase = createSupabaseBrowserClient();
      const code = new URLSearchParams(window.location.search).get("code");
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError && active) setError("This password-reset link is invalid or has expired. Request a new one.");
      } else {
        const { data } = await supabase.auth.getSession();
        if (!data.session && active) setError("Open the secure reset link from your email, or request a new one.");
      }
      if (active) setReady(true);
    }
    void establishRecoverySession();
    return () => { active = false; };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await createSupabaseBrowserClient().auth.updateUser({ password });
      if (updateError) throw updateError;
      setMessage("Your password has been updated. You can now sign in.");
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update your password. Request a new reset link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tool-page">
      <section className="auth-card">
        <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
        <p className="eyebrow">CUSTOMER ACCESS</p>
        <h1>Choose a new password</h1>
        {!ready ? <p>Verifying your secure reset link…</p> : message ? <p role="status" className="auth-message">{message}</p> : !error || !error.startsWith("This password-reset") && !error.startsWith("Open the secure") ? (
          <form onSubmit={submit}>
            <label>New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/></label>
            <label>Confirm new password<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}/></label>
            <button className="button button-primary" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
          </form>
        ) : null}
        {error && <p role="alert" className="auth-message">{error}</p>}
        <p><Link href="/auth/forgot-password">Request another reset link</Link></p>
        <p><Link href="/auth/login">Back to sign in</Link></p>
      </section>
    </main>
  );
}
