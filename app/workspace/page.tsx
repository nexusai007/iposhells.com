"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Subscription = { status: string; plan_name: string | null; billing_interval: string; workflow_ids: string[] };
type Run = { id: string; status: string; row_count: number; findings_count: number; started_at: string; completed_at: string | null };
type Finding = { id: string; severity: string; title: string; description: string; category: string; audit_run_id: string };
type Report = { id: string; created_at: string; metadata: Record<string, unknown> };
type Asset = { id: string; original_filename: string; status: string; created_at: string; size_bytes: number };
type Ticket = { id: string; severity: string; title: string; description: string; queue: string; status: string; sla_due_at: string; sla_breached_at: string | null };
type QB = { configuration: { configured: boolean; environment: string; missing: string[] }; connection: { id: string; display_name: string | null; status: string; last_synced_at: string | null; last_error: string | null } | null; sync: { normalizedRecordCount: number; recentRuns: Array<{ id: string; sync_mode: string; status: string; source_counts: Record<string, number>; normalized_counts: Record<string, number>; quarantined_counts: Record<string, number>; error_message: string | null; started_at: string; completed_at: string | null }>; recentJobs: Array<{ id: string; status: string; attempts: number; max_attempts: number; last_error: string | null; created_at: string }> } | null };
type Improvement = { objectives: Array<{ id: string; title: string; description: string | null; metric_key: string | null; target_value: number | null; unit: string | null; priority: number; status: string }>; interventions: Array<{ id: string; intervention_type: string; status: string; planned_action: string; actual_action: string | null; approval_required: boolean; approved_at: string | null; implemented_at: string | null; verified_at: string | null }>; measurements: Array<{ id: string; measurement_type: string; metric_key: string; period_start: string; period_end: string; numeric_value: number; unit: string; currency: string | null; sample_size: number | null; outcome_state: string; method: string; measured_at: string }>; verifiedFinancialEvidence: Array<{ id: string; evidence_kind: string; amount_minor_units: number; currency: string; period_start: string; period_end: string; confidence: number | null }>; };

const date = (value: string) => new Date(value).toLocaleString();
const label = (value: string) => value.replaceAll("_", " ").replaceAll("-", " ");

export default function WorkspacePage() {
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<Subscription | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [qb, setQb] = useState<QB | null>(null);
  const [improvement, setImprovement] = useState<Improvement | null>(null);
  const [busy, setBusy] = useState(false);
  const [ticketBusy, setTicketBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const db = createSupabaseBrowserClient();
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError) throw authError;
    if (!user) { window.location.assign("/auth/login"); return; }
    setEmail(user.email || "");
    const [sub, runRows, reportRows, assetRows] = await Promise.all([
      db.from("subscriptions").select("status,plan_name,billing_interval,workflow_ids").eq("user_id", user.id).maybeSingle(),
      db.from("audit_runs").select("id,status,row_count,findings_count,started_at,completed_at").eq("user_id", user.id).order("started_at", { ascending: false }).limit(8),
      db.from("executive_reports").select("id,created_at,metadata").eq("user_id", user.id).eq("status", "ready").order("created_at", { ascending: false }).limit(5),
      db.from("customer_data_assets").select("id,original_filename,status,created_at,size_bytes").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5)
    ]);
    if (sub.error || runRows.error || reportRows.error || assetRows.error) throw new Error("Workspace data could not be loaded. Please refresh.");
    setPlan(sub.data as Subscription | null);
    setRuns((runRows.data || []) as Run[]);
    setReports((reportRows.data || []) as Report[]);
    setAssets((assetRows.data || []) as Asset[]);
    const [opsResponse, qbResponse, improvementResponse] = await Promise.all([
      sub.data?.status === "active" && (sub.data.workflow_ids || []).includes("ticket-triage-routing") ? fetch("/api/workspace/operations", { cache: "no-store" }) : Promise.resolve(null),
      sub.data?.status === "active" && (sub.data.workflow_ids || []).includes("multi-system-sync") ? fetch("/api/integrations/quickbooks/status", { cache: "no-store" }) : Promise.resolve(null),
      sub.data?.status === "active" ? fetch("/api/workspace/improvement", { cache: "no-store" }) : Promise.resolve(null)
    ]);
    if (opsResponse) {
      const ops = await opsResponse.json();
      if (!opsResponse.ok) throw new Error(ops.error || "Action centre could not be loaded.");
      setTickets((ops.tickets || []) as Ticket[]);
    } else setTickets([]);
    if (qbResponse) {
      const data = await qbResponse.json();
      if (!qbResponse.ok) throw new Error(data.error || "Connector status could not be loaded.");
      setQb(data as QB);
    } else setQb(null);
    if (improvementResponse) {
      const data = await improvementResponse.json();
      if (!improvementResponse.ok) throw new Error(data.error || "Improvement outcomes could not be loaded.");
      setImprovement(data as Improvement);
    } else setImprovement(null);
    const latest = (runRows.data || []).find((r) => r.status === "completed");
    if (latest) {
      const result = await db.from("audit_findings").select("id,severity,title,description,category,audit_run_id")
        .eq("user_id", user.id).eq("audit_run_id", latest.id).order("created_at", { ascending: false }).limit(12);
      if (result.error) throw new Error("Findings could not be loaded.");
      setFindings((result.data || []) as Finding[]);
    } else setFindings([]);
  }, []);

  useEffect(() => {
    refresh().then(async () => {
      try {
        const response = await fetch("/api/integrations/csv/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const result = await response.json();
        if (response.ok && result.status === "imported") {
          setNotice("Previously uploaded operational data has now been added to the 5.0 graph: " + result.sourceRecordsImported + " records, " + result.graphEntitiesUpserted + " entities and " + result.relationshipsUpserted + " assignments.");
        } else if (response.ok && result.status === "unsupported_schema") {
          setNotice("The latest uploaded CSV is available for screening, but its columns are not a supported 5.0 operational feed. No graph data was inferred.");
        }
      } catch {
        // The classic workspace remains available if optional 5.0 backfill cannot run.
      }
    }).catch((e) => setError(e instanceof Error ? e.message : "Workspace unavailable.")).finally(() => setLoading(false));
  }, [refresh]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = event.currentTarget;
    const file = (form.elements.namedItem("file") as HTMLInputElement).files?.[0];
    if (!file) { setError("Choose a CSV file."); setBusy(false); return; }
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch("/api/data/upload", { method: "POST", body });
      const data = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(data.error || "Upload failed.");
      if (!data.reportId) throw new Error(data.error || "Report creation was not confirmed. Check the workspace before retrying.");
      let intelligenceMessage = "";
      if (data.assetId) {
        try {
          const importResponse = await fetch("/api/integrations/csv/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ assetId: data.assetId }),
          });
          const importData = await importResponse.json();
          if (importResponse.ok && importData.status === "imported") {
            intelligenceMessage = " 5.0 graph updated with " + importData.sourceRecordsImported + " operational records, " + importData.graphEntitiesUpserted + " entities and " + importData.relationshipsUpserted + " evidence-linked assignments.";
          } else if (importData.status === "unsupported_schema") {
            intelligenceMessage = " This file was screened, but its columns are not a supported 5.0 operational feed; no graph data was inferred.";
          } else {
            intelligenceMessage = " Classic screening completed; 5.0 import needs review. The screening report remains available.";
          }
        } catch {
          intelligenceMessage = " Classic screening completed; 5.0 import could not be confirmed. The screening report remains available.";
        }
      }
      setNotice("Source processed. " + Number(data.rowCount).toLocaleString() + " rows reviewed; " + data.findingsCount + " findings recorded." + intelligenceMessage);
      form.reset(); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setBusy(false); }
  }

  async function moveTicket(id: string, status: string) {
    setTicketBusy(id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/workspace/operations/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Action could not be updated.");
      setNotice("Action status updated."); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Update failed."); }
    finally { setTicketBusy(""); }
  }

  async function signOut() {
    await createSupabaseBrowserClient().auth.signOut();
    window.location.assign("/");
  }

  if (loading) return <main className="tool-page"><section className="tool-intro"><h1>Preparing your RunAudit command centre…</h1></section></main>;
  if (plan?.status !== "active") return <main className="tool-page"><section className="workspace-panel"><h1>Active subscription required</h1><p>Your secure RunAudit workspace becomes available when Stripe confirms an active subscription.</p><a className="button button-primary" href="/pricing">View packages</a></section></main>;

  const open = tickets.filter((t) => !["resolved", "closed"].includes(t.status));
  const breached = tickets.filter((t) => Boolean(t.sla_breached_at)).length;
  const high = findings.filter((f) => ["high", "critical"].includes(f.severity.toLowerCase())).length;

  return <main className="tool-page workspace-page">
    <header className="tool-header"><a className="brand" href="/"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit</span></a><nav><a href="/account">Account & billing</a><a href="/dashboard">Classic screening</a><button onClick={signOut}>Sign out</button></nav></header>
    <section className="tool-intro"><p className="eyebrow">RUNAUDIT · ENTERPRISE COMMAND CENTRE</p><h1>Find. Fix. Prove. Improve.</h1><p>{email} · {plan.plan_name || "Paid subscription"} · {plan.billing_interval === "year" ? "Annual" : "Monthly"} · {label(plan.status)}</p><p>One workspace for business signals, accountable action, evidence and measurable improvement.</p></section>
    {notice && <p className="workspace-success" role="status">{notice}</p>}{error && <p className="auth-message" role="alert">{error}</p>}
    <section className="workspace-stats">
      <article><span>Priority findings</span><strong>{high}</strong><small>High or critical in latest completed run</small></article>
      <article><span>Open actions</span><strong>{open.length}</strong><small>{breached} recorded SLA breaches</small></article>
      <article><span>Evidence sources</span><strong>{assets.length}</strong><small>Recent source files</small></article>
      <article><span>Executive reports</span><strong>{reports.length}</strong><small>Ready for secure delivery</small></article>
    </section>
    <section className="workspace-panel"><p className="eyebrow">01 · FIND</p><h2>Business signals & findings</h2><p>Review traceable signals from completed screening runs. These findings are deterministic screening outputs, not an assurance opinion or verified savings.</p>
      {findings.length ? <ul className="workspace-findings">{findings.map((f) => <li key={f.id}><span>{label(f.severity).toUpperCase()}</span><strong>{f.title}</strong><small>{label(f.category)}</small><p>{f.description}</p></li>)}</ul> : <p>No findings are available yet. Import a source file or connect a verified system to begin.</p>}
    </section>
    <section className="workspace-panel"><p className="eyebrow">02 · FIX</p><h2>Action centre</h2><p>Move findings into accountable work. Status changes are recorded through the existing workspace operations API.</p>
      {!(plan.workflow_ids || []).includes("ticket-triage-routing") ? <p>Action-centre workflows are not included in this subscription.</p> : tickets.length ? <ul className="workspace-list">{tickets.map((t) => <li key={t.id}><div><strong>{t.severity.toUpperCase()} · {t.title}</strong><small>{label(t.queue)} · {label(t.status)} · due {date(t.sla_due_at)}{t.sla_breached_at ? " · SLA BREACHED" : ""}</small><p>{t.description}</p></div><div>{t.status === "open" && <button className="button button-secondary" disabled={ticketBusy === t.id} onClick={() => moveTicket(t.id, "acknowledged")}>Acknowledge</button>}{["open", "acknowledged"].includes(t.status) && <button className="button button-secondary" disabled={ticketBusy === t.id} onClick={() => moveTicket(t.id, "in_progress")}>Start work</button>}{["acknowledged", "in_progress"].includes(t.status) && <button className="button button-primary" disabled={ticketBusy === t.id} onClick={() => moveTicket(t.id, "resolved")}>Resolve</button>}</div></li>)}</ul> : <p>No actions are open. New actionable findings will appear here when generated.</p>}
    </section>
    <section className="workspace-panel"><p className="eyebrow">03 · PROVE</p><h2>Evidence, sources & reports</h2><p>Source files and private reports currently available to this workspace.</p>
      <h3>Recent source files</h3>{assets.length ? <ul className="workspace-list">{assets.map((a) => <li key={a.id}><div><strong>{a.original_filename}</strong><small>{label(a.status)} · {date(a.created_at)} · {(a.size_bytes / 1024).toFixed(1)} KB</small></div><a className="button button-secondary" href={"/api/data/normalize?assetId=" + encodeURIComponent(a.id)}>Normalized copy</a></li>)}</ul> : <p>No source files yet.</p>}
      <h3>Executive reports</h3>{reports.length ? <ul className="workspace-list">{reports.map((r) => <li key={r.id}><div><strong>RunAudit executive report</strong><small>{date(r.created_at)} · {String(r.metadata.source_records_reviewed || 0)} records · {String(r.metadata.findings_count || 0)} findings</small></div><a className="button button-secondary" href={"/api/reports/" + r.id}>Download private PDF</a></li>)}</ul> : <p>No reports ready yet.</p>}
      <h3>Recent screening history</h3>{runs.length ? <ul className="workspace-list">{runs.map((r) => <li key={r.id}><div><strong>{label(r.status).toUpperCase()} · {r.row_count.toLocaleString()} records · {r.findings_count} findings</strong><small>{date(r.started_at)} · {r.id}</small></div></li>)}</ul> : <p>No completed runs yet.</p>}
    </section>
    <section className="workspace-panel"><p className="eyebrow">04 · IMPROVE</p><h2>Continuous improvement</h2><p>Track customer objectives, accountable interventions, before-and-after measurements, and verified financial evidence. Estimates and observations are not presented as realized savings.</p><h3>Business objectives</h3>{improvement?.objectives.length ? <ul className="workspace-list">{improvement.objectives.map((o) => <li key={o.id}><div><strong>{o.title}</strong><small>{label(o.status)} · Priority {o.priority}{o.metric_key ? " · " + label(o.metric_key) : ""}{o.target_value !== null ? " · Target " + o.target_value + (o.unit ? " " + o.unit : "") : ""}</small>{o.description && <p>{o.description}</p>}</div></li>)}</ul> : <p>No customer objectives have been recorded yet. Objectives can be added as the organization defines measurable improvement priorities.</p>}<h3>Improvement actions</h3>{improvement?.interventions.length ? <ul className="workspace-list">{improvement.interventions.map((i) => <li key={i.id}><div><strong>{label(i.intervention_type)} · {label(i.status)}</strong><small>{i.approval_required ? (i.approved_at ? "Approval recorded" : "Approval required") : "No approval required"}{i.verified_at ? " · Outcome verification recorded" : ""}</small><p>{i.actual_action || i.planned_action}</p></div></li>)}</ul> : <p>No improvement interventions have been created yet.</p>}<h3>Measured outcomes</h3>{improvement?.measurements.length ? <ul className="workspace-list">{improvement.measurements.slice(0,8).map((m) => <li key={m.id}><div><strong>{label(m.measurement_type)} · {label(m.metric_key)}</strong><small>{m.numeric_value} {m.unit}{m.currency ? " " + m.currency : ""} · {m.period_start} to {m.period_end} · {label(m.outcome_state)}</small><p>{m.method}</p></div></li>)}</ul> : <p>No baseline or follow-up measurements are recorded yet. Outcomes remain unverified until measurements and evidence are captured.</p>}<h3>Verified financial evidence</h3>{improvement?.verifiedFinancialEvidence.length ? <ul className="workspace-list">{improvement.verifiedFinancialEvidence.map((e) => { const formatter = new Intl.NumberFormat(undefined,{style:"currency",currency:e.currency}); const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2; return <li key={e.id}><div><strong>{formatter.format(Number(e.amount_minor_units) / (10 ** digits))}</strong><small>{label(e.evidence_kind)} · {e.currency} · {e.period_start} to {e.period_end} · verified</small>{e.confidence !== null && <p>Recorded confidence: {Math.round(Number(e.confidence) * 100)}%</p>}</div></li>; })}</ul> : <p>No financial evidence has been marked verified. RunAudit will not claim realized savings without verified, traceable evidence.</p>}</section>
    <section className="workspace-panel"><p className="eyebrow">CONNECTED SYSTEMS</p><h2>QuickBooks Online</h2>{qb?.connection ? <><p>{qb.connection.display_name || "QuickBooks company"} · {label(qb.connection.status)} · {qb.configuration.environment}</p>{qb.connection.last_synced_at && <p>Last successful sync: {date(qb.connection.last_synced_at)}</p>}{qb.connection.last_error && <p className="auth-message">{qb.connection.last_error}</p>}{qb.sync && <><p><strong>{qb.sync.normalizedRecordCount.toLocaleString()}</strong> normalized source records currently retained.</p><h3>Recent synchronization runs</h3>{qb.sync.recentRuns.length ? <ul className="workspace-list">{qb.sync.recentRuns.map((run) => <li key={run.id}><div><strong>{label(run.sync_mode)} · {label(run.status)}</strong><small>{date(run.started_at)}{run.completed_at ? " · completed " + date(run.completed_at) : " · still running"}</small><small>Source: {JSON.stringify(run.source_counts)} · Normalized: {JSON.stringify(run.normalized_counts)} · Quarantined: {JSON.stringify(run.quarantined_counts)}</small>{run.error_message && <p>{run.error_message}</p>}</div></li>)}</ul> : <p>No synchronization run has completed yet. Connection status alone is not an integration certification.</p>}</>}</> : <p>No QuickBooks company is connected.</p>}{qb?.configuration.configured ? <form action="/api/integrations/quickbooks/connect" method="post"><button className="button button-primary">Connect QuickBooks Sandbox</button></form> : <><p>Connection is unavailable until all provider settings are configured and verified.</p><small>Missing settings: {qb?.configuration.missing.join(", ") || "Not enabled for this subscription or not yet checked."}</small></>}<p className="workspace-disclaimer">A credential check or OAuth callback alone does not certify synchronization. Initial sync, signed webhooks, replay safety and scheduled refresh must pass first.</p></section>
    {(plan.workflow_ids || []).includes("csv-data-screening") ? <section className="workspace-panel"><p className="eyebrow">DATA INTAKE · CSV FALLBACK</p><h2>Bring your business data</h2><p>CSV remains a supported source path. Files are screened and stored in your private workspace; originals are not overwritten.</p><form className="workspace-upload" onSubmit={upload}><label>Choose a CSV file<input type="file" name="file" accept=".csv,text/csv" required/></label><button className="button button-primary" disabled={busy}>{busy ? "Processing source…" : "Upload and screen CSV"}</button><small>CSV only · 10 MB maximum · 50,000 rows · 250 columns</small></form><p className="workspace-disclaimer">This is deterministic data screening, not a full audit, assurance engagement, compliance certification, or verified savings calculation.</p></section> : <section className="workspace-panel"><p className="eyebrow">DATA INTAKE</p><h2>CSV screening is not included</h2><p>Your current package does not include the CSV data-screening workflow. Your workspace remains available for the capabilities included in your subscription.</p></section>}
  </main>;
}
