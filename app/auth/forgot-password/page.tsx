"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/auth/safe-next";

export default function ForgotPasswordPage() {
  const [next, setNext] = useState("/dashboard/command-center");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(safeNext(params.get("next")));
    if (params.get("error") === "reset_link_invalid") {
      setError("That reset link could not be verified or has expired. Request a new reset link below; it will return to this password-change flow.");
    }
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
      const callbackUrl = new URL("/auth/callback", baseUrl);
      callbackUrl.searchParams.set("next", "/auth/reset-password");
      const { error: resetError } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email, {
        redirectTo: callbackUrl.toString(),
      });
      if (resetError) throw resetError;
      setMessage("If an account exists for that email, a secure reset link has been sent. Open it to reach the password-change page. Check your inbox and spam folder.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to request a password reset. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tool-page">
      <section className="auth-card">
        <a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a>
        <p className="eyebrow">CUSTOMER ACCESS</p>
        <h1>Reset your password</h1>
        <p>Enter the email address associated with your Run Audit account. We’ll email you a secure reset link.</p>
        <form onSubmit={submit}>
          <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>
          <button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        </form>
        {message && <p role="status" className="auth-message">{message}</p>}
        {error && <p role="alert" className="auth-message">{error}</p>}
        <p><Link href={`/auth/login?next=${encodeURIComponent(next)}`}>Back to sign in</Link></p>
      </section>
    </main>
  );
}
