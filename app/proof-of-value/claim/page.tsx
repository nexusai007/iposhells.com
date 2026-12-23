"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

export default function ProofOfValueClaimPage() {
  const [companyName, setCompanyName] = useState("");
  const [companyDomain, setCompanyDomain] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [claimed, setClaimed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/proof-of-value/claim", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName, companyDomain })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to reserve your sample.");
      setClaimed(true);
      setMessage("Your company's one-time sample entitlement is reserved. The limited CSV upload and report workflow is the next implementation stage and is not yet available.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to reserve your sample.");
    } finally { setBusy(false); }
  }

  return (
    <main className="tool-page"><section className="auth-card">
      <Link className="brand" href="/"><img src="/run-logo.jpg" alt="Run Audit" width="44" height="44"/><span>Run Audit</span></Link>
      <p className="eyebrow">COMPANY ELIGIBILITY</p><h1>Claim your one-time sample</h1>
      <p>Use the company website domain that matches your verified business email address.</p>
      <form onSubmit={submit}>
        <label>Company or organization name<input required minLength={2} maxLength={160} value={companyName} onChange={event=>setCompanyName(event.target.value)} /></label>
        <label>Company website domain<input required placeholder="example.com" value={companyDomain} onChange={event=>setCompanyDomain(event.target.value)} /></label>
        <button className="button button-primary" disabled={busy || claimed}>{busy ? "Checking eligibility…" : claimed ? "Sample reserved" : "Check eligibility"}</button>
      </form>
      {message && <p className="auth-message" role="status">{message}</p>}
      <p className="fine-print" style={{color:"#667085"}}>One sample per verified business domain. This first version requires a verified company email; public email addresses are not eligible.</p>
    </section></main>
  );
}
