"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";

export default function LoginPage() {
  const [next, setNext] = useState("/dashboard/command-center");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [linkMessage, setLinkMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(safeNext(params.get("next")));
    const callbackError = params.get("error");
    if (callbackError === "confirmation" || callbackError === "access_denied") {
      setLinkMessage("That secure sign-in link could not be verified or has expired. Request a fresh sign-in link below. You do not need to reset your password.");
    }
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({ email, password });
      if (error) throw error;
      window.location.href = next;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function sendSignInLink() {
    setLinkBusy(true);
    setLinkMessage("");
    if (!email.trim() || !email.includes("@")) {
      setLinkMessage("Enter your account email address above first.");
      setLinkBusy(false);
      return;
    }
    try {
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
      const redirectTo = new URL("/auth/callback", baseUrl);
      redirectTo.searchParams.set("next", next);
      const { error } = await createSupabaseBrowserClient().auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: redirectTo.toString(),
          shouldCreateUser: false,
        },
      });
      if (error) throw error;
      setLinkMessage("If this address has an account, a secure sign-in link has been sent. Open the email link to enter your private 5.0 command centre. No password reset is needed.");
    } catch (err) {
      setLinkMessage(err instanceof Error ? err.message : "Unable to request a secure sign-in link. Please try again.");
    } finally {
      setLinkBusy(false);
    }
  }

  return <main className="tool-page"><section className="auth-card">
    <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
    <p className="eyebrow">CUSTOMER ACCESS</p>
    <h1>Sign in to Run Audit</h1>
    <p>Enter your account email and receive a secure sign-in link. You do not need to reset your password.</p>
    <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button type="button" className="button button-primary" disabled={linkBusy} onClick={sendSignInLink}>{linkBusy ? "Sending link…" : "Email me a secure sign-in link"}</button>
    {linkMessage && <p role="status" className="auth-message">{linkMessage}</p>}
    <div className="auth-divider" aria-hidden="true">or sign in with your password</div>
    <form onSubmit={submit}>
      <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <p><a href={`/auth/forgot-password?next=${encodeURIComponent(next)}`}>Forgot password?</a></p>
      <button className="button button-secondary" disabled={busy}>{busy ? "Signing in…" : "Sign in with password"}</button>
    </form>
    {message && <p role="alert" className="auth-message">{message}</p>}
    <p>New to Run Audit? <a href={`/auth/signup?next=${encodeURIComponent(next)}`}>Create an account</a></p>
  </section></main>;
}
