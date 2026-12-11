"use client";

import { ChangeEvent, useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Report = { id: string; created_at: string; metadata: Record<string, unknown> };
type Finding = { id: string; severity: string; title: string; description: string };
type Recommendation = { id: string; priority: string; title: string; description: string; expected_outcome: string };

export default function DashboardPage() {
  const [email, setEmail] = useState("");
  const [subscription, setSubscription] = useState<{ status: string; plan_name: string | null; billing_interval: string } | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) { window.location.href = "/auth/login"; return; }
    setEmail(user.email || "");
    const [sub, reportRows, runRows] = await Promise.all([
      supabase.from("subscriptions").select("status,plan_name,billing_interval").eq("user_id", user.id).maybeSingle(),
      supabase.from("executive_reports").select("id,created_at,metadata").eq("user_id", user.id).eq("status", "ready").order("created_at", { ascending: false }).limit(10),
      supabase.from("audit_runs").select("id").eq("user_id", user.id).eq("status", "completed").order("started_at", { ascending: false }).limit(1)
    ]);
    if (sub.error || reportRows.error || runRows.error) throw new Error("Your workspace could not load all account records.");
    setSubscription(sub.data);
    setReports((reportRows.data || []) as Report[]);
    const latestRun = runRows.data?.[0];
    if (latestRun) {
      const [f, r] = await Promise.all([
        supabase.from("audit_findings").select("id,severity,title,description").eq("user_id", user.id).eq("audit_run_id", latestRun.id).order("created_at", { ascending: false }).limit(20),
        supabase.from("audit_recommendations").select("id,priority,title,description,expected_outcome").eq("user_id", user.id).eq("audit_run_id", latestRun.id).order("created_at", { ascending: false }).limit(20)
      ]);
      if (f.error || r.error) throw new Error("The latest audit findings could not be loaded.");
      setFindings((f.data || []) as Finding[]);
      setRecommendations((r.data || []) as Recommendation[]);
    } else { setFindings([]); setRecommendations([]); }
  }, []);

  useEffect(() => { load().catch(e => setError(e instanceof Error ? e.message : "Workspace could not load.")).finally(() => setLoading(false)); }, [load]);

  async function upload(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    const form = event.currentTarget;
    const input = form.elements.namedItem("file") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) { setError("Choose a CSV file first."); return; }
    setBusy(true);
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch("/api/data/upload", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setMessage(`Audit complete: ${result.rowCount.toLocaleString()} rows screened, ${result.findingsCount} findings created, and your private PDF report is ready.`);
      form.reset();
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setBusy(false); }
  }

  async function signout() { await createSupabaseBrowserClient().auth.signOut(); window.location.href = "/"; }

  if (loading) return <main className="tool-page"><section className="tool-intro"><h1>Loading your Run Audit workspace…</h1></section></main>;
  return <main className="tool-page">
    <header className="tool-header">
      <a className="brand" href="/"><img src="/run-logo.jpg" alt="Run Audit" width="44" height="44"/><span>Run Audit</span></a>
      <nav><a href="/account">Account</a><button onClick={signout}>Sign out</button></nav>
    </header>
    <section className="tool-intro">
      <p className="eyebrow">CUSTOMER WORKSPACE</p>
      <h1>Your audit workspace</h1>
      <p>{email} · {subscription?.plan_name || "Subscription"} · {subscription?.billing_interval === "year" ? "Annual" : "Monthly"} · {subscription?.status || "No subscription"}</p>
    </section>
    {subscription?.status !== "active" ? <section className="calculator-card"><h2>Active subscription required</h2><p>Your workspace opens after Stripe confirms your paid subscription.</p><a className="button button-primary" href="/pricing">View packages</a></section> : <>
      <section className="checkout-layout">
        <div className="calculator-card">
          <p className="eyebrow">UPLOAD YOUR DATA</p><h2>Start your first screening</h2>
          <p>Upload a CSV export. Run Audit profiles data completeness, duplicate rows, status exceptions and date freshness. Your file and results remain private to your account.</p>
          <form onSubmit={upload}>
            <label>CSV file<input type="file" name="file" accept=".csv,text/csv" required /></label>
            <button className="button button-primary" disabled={busy}>{busy ? "Uploading and analyzing…" : "Upload and run screening"}</button>
          </form>
          <p className="fine-print">CSV only · Maximum 10 MB · Up to 50,000 rows. Direct accounting integrations are not enabled in this initial release.</p>
          {message && <p role="status" className="success-message">{message}</p>}
          {error && <p role="alert" className="auth-message">{error}</p>}
        </div>
        <aside className="results-card">
          <p className="eyebrow">PRIVATE REPORTS</p><h2>Your executive reports</h2>
          {reports.length ? reports.map(report => <p key={report.id}><a href={`/api/reports/${report.id}`}>Download PDF report</a> · {new Date(report.created_at).toLocaleString()} · {String(report.metadata.findings_count || 0)} findings</p>) : <p>No reports yet. Complete your first CSV screening to create a report.</p>}
        </aside>
      </section>
      <section className="enterprise-why">
        <p className="eyebrow">LATEST FINDINGS</p><h2>What the screening identified</h2>
        {findings.length ? findings.map(f => <article key={f.id}><strong>{f.severity.toUpperCase()} · {f.title}</strong><p>{f.description}</p></article>) : <p>No completed screening yet.</p>}
      </section>
      <section className="enterprise-why">
        <p className="eyebrow">RECOMMENDATIONS</p><h2>Suggested next steps</h2>
        {recommendations.length ? recommendations.map(r => <article key={r.id}><strong>{r.priority.toUpperCase()} · {r.title}</strong><p>{r.description}</p><small>Expected outcome: {r.expected_outcome}</small></article>) : <p>Recommendations appear after your first screening.</p>}
      </section>
    </>}
    <footer className="site-footer"><a href="/pricing">Plan details</a> · <a href="/account">Account settings</a></footer>
  </main>;
}
