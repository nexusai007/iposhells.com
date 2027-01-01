"use client";

import { FormEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";
import { validateCustomerPassword } from "@/lib/auth/password-policy";

function confirmationRedirect(next: string): string {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
  const callback = new URL("/auth/callback", baseUrl);
  callback.searchParams.set("next", next);
  return callback.toString();
}

export default function SignupPage() {
  const [next, setNext] = useState("/dashboard/command-center");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get("next")));
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setConfirmationPending(false);
    setExistingAccount(false);
    const passwordError = validateCustomerPassword(password);
    if (passwordError) { setMessage(passwordError); setBusy(false); return; }
    try {
      const screeningResponse = await fetch("/api/auth/password-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ password }),
      });
      if (!screeningResponse.ok) throw new Error("Password security screening is temporarily unavailable. Please try again.");
      const screening = await screeningResponse.json() as { compromised?: boolean };
      if (screening.compromised) {
        setMessage("This password appears in known data breaches. Choose a different password.");
        return;
      }
      const { data, error } = await createSupabaseBrowserClient().auth.signUp({
        email,
        password,
        options: { emailRedirectTo: confirmationRedirect(next) },
      });
      if (error) throw error;
      if (data.session) {
        window.location.href = next;
        return;
      }
      // Supabase returns an empty identities array for an already-registered
      // address when email enumeration protection is enabled. Do not tell the
      // customer a confirmation email was sent in that case.
      if (!data.user?.identities?.length) {
        setExistingAccount(true);
        setMessage("An account may already exist for this email address. Sign in, or reset your password if you cannot access it.");
        return;
      }
      setConfirmationPending(true);
      setMessage("Your registration request was accepted. If email confirmation is required, check your inbox and spam folder for the confirmation link.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "We couldn't complete registration. Check the details and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: confirmationRedirect(next) },
      });
      if (error) throw error;
      setMessage("If this address has an unconfirmed account, a new confirmation message was requested. Already-confirmed accounts should sign in or use password recovery.");
    } catch {
      setMessage("We couldn't request another confirmation email. If this account is already confirmed, use password recovery instead.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tool-page">
      <section className="auth-card">
        <a className="brand" href="/">
          <img src="/run-logo.jpg" width="44" height="44" alt="Run Audit" />
          <span>Run Audit</span>
        </a>
        <p className="eyebrow">SECURE CUSTOMER REGISTRATION</p>
        <h1>Create your account</h1>
        <p>Choose your Run Audit subscription and complete payment through secure Stripe checkout. Run Audit does not offer a free trial.</p>
        <form onSubmit={submit}>
          <label>
            Email address
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Password
            <input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <small>Use at least 10 characters, including uppercase and lowercase letters, a number and a symbol.</small>
          </label>
          <button className="button button-primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        </form>
        {message && <p role="status" className="auth-message">{message}</p>}
        {confirmationPending && (
          <button type="button" className="button button-secondary" disabled={busy} onClick={resend}>
            {busy ? "Requesting…" : "Resend confirmation email"}
          </button>
        )}
        {existingAccount && (
          <p>
            <a href={`/auth/login?next=${encodeURIComponent(next)}`}>Sign in</a>
            {" · "}
            <a href="/auth/forgot-password">Reset password</a>
          </p>
        )}
        <p>Already registered? <a href={`/auth/login?next=${encodeURIComponent(next)}`}>Sign in</a></p>
      </section>
    </main>
  );
}
