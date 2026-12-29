"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Subscription = { status: string; plan_name: string | null; billing_interval: string; workflow_ids: string[] };
type QuickBooksStatus = { configuration: { configured: boolean; environment: string; missing: string[] }; connection: { id: string; display_name: string | null; status: string; last_synced_at: string | null; last_error: string | null } | null };
type Run = { id: string; status: string; row_count: number; findings_count: number; started_at: string; completed_at: string | null };
type Report = { id: string; created_at: string; metadata: Record<string, unknown> };
type Finding = { id: string; severity: string; title: string; description: string; category: string };
type Asset = { id: string; original_filename: string; size_bytes: number; created_at: string; status: string };
type Optimization = { status: string; cadence_days: number; last_run_at: string | null; next_run_at: string | null; last_error: string | null };
type OperationalTicket = { id: string; severity: string; category: string; title: string; description: string; queue: string; status: string; sla_due_at: string; sla_breached_at: string | null };
type WorkflowEvent = { id: string; event_type: string; payload: Record<string, unknown>; created_at: string };

const when = (value: string) => new Date(value).toLocaleString();

export default function DashboardPage() {
  const [email, setEmail] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [optimization, setOptimization] = useState<Optimization | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [tickets, setTickets] = useState<OperationalTicket[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowEvent[]>([]);
  const [ticketBusy, setTicketBusy] = useState<string | null>(null);
  const [quickBooksStatus, setQuickBooksStatus] = useState<QuickBooksStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [newReportId, setNewReportId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!user) {
      window.location.href = "/auth/login";
      return;
    }
    setEmail(user.email || "");

    const [sub, runResult, reportResult, assetResult, optimizationResult] = await Promise.all([
      supabase.from("subscriptions").select("status,plan_name,billing_interval,workflow_ids").eq("user_id", user.id).maybeSingle(),
      supabase.from("audit_runs").select("id,status,row_count,findings_count,started_at,completed_at").eq("user_id", user.id).order("started_at", { ascending: false }).limit(10),
      supabase.from("executive_reports").select("id,created_at,metadata").eq("user_id", user.id).eq("status", "ready").order("created_at", { ascending: false }).limit(10),
      supabase.from("customer_data_assets").select("id,original_filename,size_bytes,created_at,status").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
      supabase.from("optimization_programs").select("status,cadence_days,last_run_at,next_run_at,last_error").eq("user_id", user.id).maybeSingle()
    ]);

    if (sub.error || runResult.error || reportResult.error || assetResult.error || optimizationResult.error) {
      throw new Error("We could not load all of your workspace data. Refresh the page or contact support.");
    }

    setSubscription(sub.data as Subscription | null);
    setRuns((runResult.data || []) as Run[]);
    setReports((reportResult.data || []) as Report[]);
    setAssets((assetResult.data || []) as Asset[]);
    setOptimization(optimizationResult.data as Optimization | null);

    const operationsResponse = await fetch("/api/workspace/operations");
    const operationsData = await operationsResponse.json();
    if (!operationsResponse.ok) throw new Error(operationsData.error || "Operational workflows could not be loaded.");
    setTickets((operationsData.tickets || []) as OperationalTicket[]);
    setWorkflowEvents((operationsData.events || []) as WorkflowEvent[]);

    if (sub.data?.status === "active" && sub.data.workflow_ids?.includes("multi-system-sync")) {
      const integrationResponse = await fetch("/api/integrations/quickbooks/status");
      const integrationData = await integrationResponse.json();
      if (!integrationResponse.ok) throw new Error(integrationData.error || "Integration status could not be loaded.");
      setQuickBooksStatus(integrationData as QuickBooksStatus);
    } else {
      setQuickBooksStatus(null);
    }

    const latest = (runResult.data || []).find((run) => run.status === "completed");
    if (latest) {
      const { data, error: findingError } = await supabase.from("audit_findings")
        .select("id,severity,title,description,category")
        .eq("user_id", user.id)
        .eq("audit_run_id", latest.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (findingError) throw findingError;
      setFindings((data || []) as Finding[]);
    } else {
      setFindings([]);
    }
  }, []);

  useEffect(() => {
    refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Workspace could not load."))
      .finally(() => setLoading(false));
  }, [refresh]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const input = form.elements.namedItem("file") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      setError("Choose a CSV file first.");
      return;
    }

    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/data/upload", { method: "POST", body });
      const result = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(result.error || "Upload failed.");
      if (!result.reportId) throw new Error(result.error || "The report was not confirmed. Do not upload the same file again until the workspace has refreshed.");
      setMessage(`Report ready: ${Number(result.rowCount).toLocaleString()} rows reviewed and ${result.findingsCount} findings created.`);
      setNewReportId(String(result.reportId));
      form.reset();
      // Keep the report link usable immediately; refresh the larger workspace in the background.
      void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Workspace refresh is still pending."));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function updateTicket(ticketId: string, status: string) {
    setTicketBusy(ticketId);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/workspace/operations/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Ticket update failed.");
      setMessage("Operational ticket updated.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ticket update failed.");
    } finally {
      setTicketBusy(null);
    }
  }

  async function signout() {
    await createSupabaseBrowserClient().auth.signOut();
    window.location.href = "/";
  }

  if (loading) {
    return <main className="tool-page"><section className="tool-intro"><h1>Loading your Run Audit workspace…</h1></section></main>;
  }

  return (
    <main className="tool-page workspace-page">
      <header className="tool-header">
        <a className="brand" href="/"><img src="/run-logo.jpg" alt="Run Audit" width="44" height="44" /><span>Run Audit</span></a>
        <nav><a href="/account">Account</a><a href="/pricing">Packages</a><button onClick={signout}>Sign out</button></nav>
      </header>

      <section className="tool-intro">
        <p className="eyebrow">CUSTOMER WORKSPACE</p>
        <h1>Your audit and report centre</h1>
        <p>{email} · {subscription?.plan_name || "Run Audit subscription"} · {subscription?.billing_interval === "year" ? "Annual" : "Monthly"} billing · {subscription?.status || "No subscription"}</p>
      </section>

      {subscription?.status !== "active" ? (
        <section className="workspace-panel">
          <h2>An active paid subscription is required</h2>
          <p>Your secure workspace becomes available after Stripe confirms your subscription.</p>
          <a className="button button-primary" href="/pricing">View packages</a>
        </section>
      ) : (
        <>
          <section className="workspace-panel">
            <p className="eyebrow">SUPPORTED INITIAL WORKFLOW</p>
            <h2>Upload a CSV data export</h2>
            <p>Run Audit screens the file for missing values, exact duplicate rows, recognized status exceptions, and older date records. Results are saved to your private workspace and a downloadable PDF report is generated.</p>
            <form className="workspace-upload" onSubmit={upload}>
              <label>Choose a CSV file<input type="file" name="file" accept=".csv,text/csv" required /></label>
              <button className="button button-primary" disabled={busy}>{busy ? "Uploading and generating report…" : "Upload and run screening"}</button>
              <small>CSV only · 10 MB maximum · 50,000 rows · 250 columns</small>
            </form>
            {message && <p className="workspace-success" role="status">{message}</p>}
            {newReportId && <p><a className="button button-secondary" href={`/api/reports/${newReportId}`}>Download your PDF report</a></p>}
            {error && <p className="auth-message" role="alert">{error}</p>}
            <p className="workspace-disclaimer">This is deterministic data screening, not a full audit, assurance engagement, compliance certification, or verified savings calculation. Review all findings in business context.</p>
          </section>

          <section className="workspace-stats">
            <article><span>Source files</span><strong>{assets.length}</strong></article>
            <article><span>Audit runs</span><strong>{runs.length}</strong></article>
            <article><span>Reports ready</span><strong>{reports.length}</strong></article>
          </section>

          {subscription?.workflow_ids?.includes("multi-system-sync") && (
            <section className="workspace-panel">
              <p className="eyebrow">FINANCE & ENTERPRISE · CONNECTED SYSTEMS</p>
              <h2>QuickBooks Online</h2>
              {quickBooksStatus?.connection ? (
                <>
                  <p>Connection: <strong>{quickBooksStatus.connection.status.replaceAll("_", " ")}</strong> · {quickBooksStatus.configuration.environment}</p>
                  {quickBooksStatus.connection.last_synced_at && <p>Last successful sync: {when(quickBooksStatus.connection.last_synced_at)}.</p>}
                  {quickBooksStatus.connection.last_error && <p className="auth-message">Integration attention required: {quickBooksStatus.connection.last_error}</p>}
                </>
              ) : <p>No QuickBooks company is connected to this workspace yet.</p>}
              {quickBooksStatus?.configuration.configured ? (
                <form action="/api/integrations/quickbooks/connect" method="post">
                  <button className="button button-primary" type="submit">
                    {quickBooksStatus.connection?.status === "connected" ? "Connect another QuickBooks company" : "Connect QuickBooks"}
                  </button>
                </form>
              ) : (
                <>
                  <p>Production OAuth and webhook credentials are not fully configured. The integration is not available to customers until all required credentials are added and verified.</p>
                  <small>Missing production settings: {quickBooksStatus?.configuration.missing.join(", ") || "Checking configuration…"}</small>
                </>
              )}
              <p className="workspace-disclaimer">QuickBooks synchronization is separate from CSV screening. Do not rely on this connection until its OAuth authorization, initial synchronization, webhook delivery and scheduled refresh have all been verified.</p>
            </section>
          )}

          {subscription?.workflow_ids?.includes("data-validation-cleansing") && (
            <section className="workspace-panel">
              <p className="eyebrow">FINANCE & GOVERNANCE · DATA QUALITY</p>
              <h2>Normalize a source CSV</h2>
              <p>Create a separate normalized copy with leading and trailing whitespace removed from headers and cell values and consistent CSV quoting. Original files, missing values and duplicate rows are preserved; no source data is overwritten or silently deleted.</p>
              {assets.filter((asset) => asset.status === "ready").length ? (
                <ul className="workspace-list">
                  {assets.filter((asset) => asset.status === "ready").map((asset) => (
                    <li key={asset.id}>
                      <div><strong>{asset.original_filename}</strong><small>{when(asset.created_at)} · {(asset.size_bytes / 1024).toFixed(1)} KB</small></div>
                      <a className="button button-secondary" href={`/api/data/normalize?assetId=${asset.id}`}>Download normalized CSV</a>
                    </li>
                  ))}
                </ul>
              ) : <p>Upload a CSV source file to create a normalized copy.</p>}
            </section>
          )}

          {subscription?.workflow_ids?.includes("analytics-feed-preparation") && (
            <section className="workspace-panel">
              <p className="eyebrow">FINANCE & GOVERNANCE · ANALYTICS</p>
              <h2>Prepared analytics feed</h2>
              <p>Download a normalized JSON feed of your completed screening runs, metrics, findings and recommendations for downstream reporting. The feed contains screening outputs, not source transaction data.</p>
              <a className="button button-secondary" href="/api/analytics/feed">Download analytics feed (JSON)</a>
            </section>
          )}

          <section className="workspace-panel">
            <p className="eyebrow">CORE OPS · LIVE WORK QUEUE</p>
            <h2>Operational tickets and SLA monitoring</h2>
            <p>Each screening finding is routed into an operational queue with a severity-based response target. Review and update ticket status here. SLA breaches are recorded automatically by the scheduled worker.</p>
            {tickets.length ? (
              <ul className="workspace-list">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <div>
                      <strong>{ticket.severity.toUpperCase()} · {ticket.title}</strong>
                      <small>{ticket.queue.replaceAll("_", " ")} · {ticket.status.replaceAll("_", " ")} · due {when(ticket.sla_due_at)}{ticket.sla_breached_at ? " · SLA BREACHED" : ""}</small>
                      <p>{ticket.description}</p>
                      <small>Ticket {ticket.id}</small>
                    </div>
                    <div>
                      {ticket.status === "open" && <button className="button button-secondary" disabled={ticketBusy === ticket.id} onClick={() => updateTicket(ticket.id, "acknowledged")}>Acknowledge</button>}
                      {(ticket.status === "open" || ticket.status === "acknowledged") && <button className="button button-secondary" disabled={ticketBusy === ticket.id} onClick={() => updateTicket(ticket.id, "in_progress")}>Start work</button>}
                      {(ticket.status === "acknowledged" || ticket.status === "in_progress") && <button className="button button-primary" disabled={ticketBusy === ticket.id} onClick={() => updateTicket(ticket.id, "resolved")}>Resolve</button>}
                      {ticket.status === "resolved" && <button className="button button-secondary" disabled={ticketBusy === ticket.id} onClick={() => updateTicket(ticket.id, "in_progress")}>Reopen</button>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p>No operational tickets yet. New screening findings will appear here automatically.</p>}
            <p className="eyebrow">STATUS BROADCASTS · AUDIT ACTIVITY</p>
            <h3>Operational activity log</h3>
            {workflowEvents.length ? (
              <ul className="workspace-list">
                {workflowEvents.map((event) => (
                  <li key={event.id}>
                    <div><strong>{event.event_type.replaceAll(".", " ").replaceAll("_", " ")}</strong><small>{when(event.created_at)} · {String(event.payload.message || event.payload.severity || event.payload.to || "")}</small></div>
                  </li>
                ))}
              </ul>
            ) : <p>No operational activity has been recorded yet.</p>}
          </section>

          <section className="workspace-panel">
            <p className="eyebrow">CONTINUOUS REVIEW</p>
            <h2>Scheduled optimization</h2>
            {optimization?.status === "active" && optimization.next_run_at ? (
              <>
                <p>Next CSV screening: {when(optimization.next_run_at)} · every {optimization.cadence_days} days.</p>
                {optimization.last_run_at && <p>Last completed screening: {when(optimization.last_run_at)}.</p>}
                {optimization.last_error && <p className="auth-message">The last scheduled run needs attention: {optimization.last_error}</p>}
              </>
            ) : (
              <p>Upload your first CSV to start a recurring screening schedule. Scheduled runs stop if the subscription is no longer active.</p>
            )}
            <p className="eyebrow">DELIVERY</p>
            <h2>Your executive reports</h2>
            {reports.length ? (
              <ul className="workspace-list">
                {reports.map((report) => (
                  <li key={report.id}>
                    <div><strong>Run Audit CSV Data Screening Report</strong><small>{when(report.created_at)} · {String(report.metadata.source_records_reviewed || 0)} rows · {String(report.metadata.findings_count || 0)} findings</small></div>
                    <a className="button button-secondary" href={`/api/reports/${report.id}`}>Download PDF</a>
                  </li>
                ))}
              </ul>
            ) : <p>No reports have been generated yet. Upload a CSV export to create your first report.</p>}
          </section>

          <section className="workspace-panel">
            <p className="eyebrow">LATEST RESULTS</p>
            <h2>Recent audit runs</h2>
            {runs.length ? (
              <ul className="workspace-list">
                {runs.map((run) => (
                  <li key={run.id}>
                    <div><strong>{run.status.toUpperCase()} · {run.row_count.toLocaleString()} rows · {run.findings_count} findings</strong><small>{when(run.started_at)} · {run.id}</small></div>
                  </li>
                ))}
              </ul>
            ) : <p>No audit runs yet.</p>}
            {findings.length > 0 && <>
              <h3>Findings from the latest completed run</h3>
              <ul className="workspace-findings">
                {findings.map((finding) => <li key={finding.id}><span>{finding.severity.toUpperCase()}</span><strong>{finding.title}</strong><p>{finding.description}</p></li>)}
              </ul>
            </>}
          </section>
        </>
      )}
    </main>
  );
}