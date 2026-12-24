"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";

export default function LoginPage() {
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
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({ email, password });
      if (error) throw error;
      window.location.href = next;
    } catch {
      setMessage("We couldn't sign you in with those details. Check your email and password, or use Forgot password to reset it.");
    } finally { setBusy(false); }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">CUSTOMER ACCESS</p><h1>Sign in to Run Audit</h1>
    <form onSubmit={submit}>
      <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <p><a href={`/auth/forgot-password?next=${encodeURIComponent(next)}`}>Forgot password?</a></p>
      <button className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
    {message && <p role="alert" className="auth-message">{message}</p>}
    <p>New to Run Audit? <a href={`/auth/signup?next=${encodeURIComponent(next)}`}>Create an account</a></p>
  </section></main>;
}
