"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";
import { validateCustomerPassword } from "@/lib/auth/password-policy";

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [next, setNext] = useState("/dashboard/command-center");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function establishRecoverySession() {
      const supabase = createSupabaseBrowserClient();
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      if (active) setNext(safeNext(params.get("next")));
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
    const passwordError = validateCustomerPassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const screeningResponse = await fetch("/api/auth/password-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ password }),
      });
      if (!screeningResponse.ok) throw new Error("Password security screening is temporarily unavailable. Please try again.");
      const screening = await screeningResponse.json() as { compromised?: boolean };
      if (screening.compromised) throw new Error("This password appears in known data breaches. Choose a different password.");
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
            <label>New password<input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/><small>Use at least 10 characters, including uppercase and lowercase letters, a number and a symbol.</small></label>
            <label>Confirm new password<input type="password" required minLength={10} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}/></label>
            <button className="button button-primary" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
          </form>
        ) : null}
        {error && <p role="alert" className="auth-message">{error}</p>}
        <p><Link href={`/auth/forgot-password?next=${encodeURIComponent(next)}`}>Request another reset link</Link></p>
        <p><Link href={`/auth/login?next=${encodeURIComponent(next)}`}>Back to sign in</Link></p>
      </section>
    </main>
  );
}
