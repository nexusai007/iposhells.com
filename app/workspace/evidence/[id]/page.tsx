"use client";

import { useEffect, useState } from "react";

type EvidenceDetail = {
  evidence: {
    id: string;
    evidence_kind: string;
    amount_minor_units: number;
    currency: string;
    period_start: string;
    period_end: string;
    verification_status: string;
    calculation_version: string;
    confidence: number | null;
    methodology: Record<string, unknown>;
    created_at: string;
  };
  provenance: {
    sourceCount: number;
    sourceVersionsResolved: number;
    coverageState: string;
    sources: Array<{ id: string; role: string; contributionMinorUnits: number | null; sourceVersion: null | { id: string; connection_id: string; entity_type: string; source_record_id: string; source_fingerprint: string; created_at: string } }>;
  };
};

export default function FinancialEvidencePage() {
  const [data, setData] = useState<EvidenceDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const id = window.location.pathname.split("/").filter(Boolean).at(-1) || "";
    fetch("/api/workspace/evidence/" + encodeURIComponent(id), { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Evidence details are unavailable.");
        if (active) setData(result as EvidenceDetail);
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Evidence details are unavailable."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const money = (minor: number, currency: string) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);
  return <main className="tool-page">
    <section className="auth-card" style={{ maxWidth: 900 }}>
      <a className="brand" href="/dashboard/command-center"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit 7.0</span></a>
      <p className="eyebrow">FINANCIAL EVIDENCE · AUDIT TRAIL</p>
      <h1>Evidence details</h1>
      {loading && <p role="status">Loading source evidence…</p>}
      {error && <p role="alert" className="auth-message">{error}</p>}
      {data && <>
        <h2>{data.evidence.evidence_kind.replaceAll("_"," ")}</h2>
        <p style={{ fontSize: 30, fontWeight: 800 }}>{money(data.evidence.amount_minor_units, data.evidence.currency)}</p>
        <p><strong>Classification:</strong> {data.evidence.verification_status}</p>
        <p><strong>Period:</strong> {data.evidence.period_start} to {data.evidence.period_end}</p>
        <p><strong>Calculation version:</strong> {data.evidence.calculation_version}</p>
        <p><strong>Confidence:</strong> {data.evidence.confidence === null ? "Not established" : (data.evidence.confidence * 100).toFixed(1) + "%"}</p>
        <p><strong>Recorded:</strong> {new Date(data.evidence.created_at).toLocaleString()}</p>
        <h2>Methodology and assumptions</h2>
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#f4f7fb", padding: 14, borderRadius: 10 }}>{JSON.stringify(data.evidence.methodology, null, 2)}</pre>
        <h2>Source coverage</h2>
        <p>{data.provenance.sourceVersionsResolved} of {data.provenance.sourceCount} linked source versions resolved · {data.provenance.coverageState}</p>
        {data.provenance.sources.length ? <ul>{data.provenance.sources.map(source => <li key={source.id}><strong>{source.role}</strong> · {source.sourceVersion ? source.sourceVersion.entity_type + " · " + source.sourceVersion.source_record_id + " · observed " + new Date(source.sourceVersion.created_at).toLocaleString() : "Source version unavailable"}{source.contributionMinorUnits !== null ? " · contribution " + money(source.contributionMinorUnits, data.evidence.currency) : ""}</li>)}</ul> : <p>No source links are available. This evidence cannot be treated as fully source-supported.</p>}
        <p style={{ color: "#68778a", fontSize: 13 }}>Every request rechecks the signed-in account, active subscription and ownership of this evidence and its source versions. Missing evidence is disclosed rather than inferred.</p>
      </>}
      <a className="button button-secondary" href="/dashboard/command-center">Return to Command Centre</a>
    </section>
  </main>;
}
