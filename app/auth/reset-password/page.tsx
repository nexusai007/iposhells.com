"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    createSupabaseBrowserClient().auth.getSession().then(({ data }) => {
      if (active) setReady(Boolean(data.session));
    });
    return () => { active = false; };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (password !== confirm) { setMessage("The passwords do not match."); return; }
    setBusy(true); setMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({ password });
      if (error) throw error;
      setMessage("Your password has been updated. You can now sign in.");
      window.setTimeout(() => { window.location.href = "/auth/login"; }, 1200);
    } catch {
      setMessage("This reset link may have expired or already been used. Request a new password-reset email and try again.");
    } finally { setBusy(false); }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">ACCOUNT RECOVERY</p><h1>Choose a new password</h1>
    {!ready ? <p role="status">Open this page using the latest password-reset link in your email. If the link expired, request another one.</p> : <form onSubmit={submit}>
      <label>New password<input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/><small>Use at least 10 characters.</small></label>
      <label>Confirm new password<input type="password" required minLength={10} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
      <button className="button button-primary" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
    </form>}
    {message && <p role="status" className="auth-message">{message}</p>}
    <p><a href="/auth/forgot-password">Request another reset link</a></p>
  </section></main>;
}
