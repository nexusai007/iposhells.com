"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const db = createSupabaseBrowserClient();
    db.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setReady(Boolean(!error && data.session));
      if (error || !data.session) setMessage("This password-reset link is invalid or has expired. Request a new link to continue.");
    });
    const { data: listener } = db.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) { setMessage("The passwords do not match."); return; }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({ password });
      if (error) throw error;
      setMessage("Your password has been updated. You can now sign in with your new password.");
      setPassword("");
      setConfirm("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not update your password. Request a new reset link and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">SECURE ACCOUNT RECOVERY</p><h1>Choose a new password</h1>
    {ready ? <form onSubmit={submit}>
      <label>New password<input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={event=>setPassword(event.target.value)}/><small>Use at least 10 characters.</small></label>
      <label>Confirm new password<input type="password" required minLength={10} autoComplete="new-password" value={confirm} onChange={event=>setConfirm(event.target.value)}/></label>
      <button className="button button-primary" disabled={busy}>{busy ? "Updating password…" : "Update password"}</button>
    </form> : <p>Open the secure reset link sent to your email, or request a new one.</p>}
    {message && <p role="status" className="auth-message">{message}</p>}
    <p><a href="/auth/forgot-password">Request another reset link</a> · <a href="/auth/login">Sign in</a></p>
  </section></main>;
}
