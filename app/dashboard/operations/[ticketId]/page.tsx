import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export default async function OperationalTicketPage({ params }: { params: Promise<{ ticketId: string }> }) {
  const { ticketId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId)) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect(`/auth/login?next=${encodeURIComponent(`/dashboard/operations/${ticketId}`)}`);

  const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
    .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
  if (subscriptionError) throw new Error("Your workspace access could not be verified.");
  if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("ticket-triage-routing")) {
    return <main style={{ maxWidth: 760, margin: "64px auto", padding: 24, fontFamily: "Arial,sans-serif", color: "#172633" }}>
      <h1>Operational ticket access requires an active Core Ops workflow</h1>
      <p>Sign in with an account authorized for operational ticket triage, or contact your workspace administrator.</p>
      <Link href="/dashboard/command-center">Return to your command centre</Link>
    </main>;
  }

  const { data: ticket, error: ticketError } = await supabase.from("operational_tickets")
    .select("id,audit_run_id,finding_id,severity,category,title,description,queue,status,sla_due_at,sla_breached_at,resolved_at,created_at,updated_at")
    .eq("id", ticketId).eq("user_id", user.id).maybeSingle();
  if (ticketError) throw new Error("The operational ticket could not be loaded.");
  if (!ticket) notFound();

  const { data: finding, error: findingError } = await supabase.from("audit_findings")
    .select("id,audit_run_id,title,description")
    .eq("id", ticket.finding_id).eq("audit_run_id", ticket.audit_run_id).eq("user_id", user.id).maybeSingle();
  if (findingError || !finding) notFound();

  const dt = (value: string | null) => value ? new Date(value).toLocaleString() : "Not recorded";
  const pill = { display: "inline-block", padding: "5px 10px", borderRadius: 999, background: "#edf2f7", color: "#34465a", fontSize: 12, fontWeight: 700 } as const;
  return <main style={{ minHeight: "100vh", background: "#f4f7fb", color: "#172633", padding: "36px 20px", fontFamily: "Arial,sans-serif" }}>
    <div style={{ maxWidth: 860, margin: "0 auto" }}>
      <Link href="/dashboard/command-center">← Executive Command Centre</Link>
      <p style={{ color: "#a77d28", fontSize: 11, fontWeight: 800, letterSpacing: ".15em", marginTop: 28 }}>RUN AUDIT · AUTHENTICATED OPERATIONAL WORKSPACE</p>
      <h1 style={{ fontSize: 36, margin: "8px 0 14px" }}>{ticket.title}</h1>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 22 }}>
        <span style={pill}>Priority: {ticket.severity.toUpperCase()}</span>
        <span style={pill}>Queue: {ticket.queue.replaceAll("_", " ")}</span>
        <span style={pill}>Status: {ticket.status.replaceAll("_", " ").toUpperCase()}</span>
      </div>
      <section style={{ background: "#fff", border: "1px solid #e3e9f0", borderRadius: 16, padding: 24, marginBottom: 18 }}>
        <h2>Recommended investigation</h2>
        <p style={{ lineHeight: 1.7 }}>{ticket.description}</p>
        <p style={{ color: "#68778a", fontSize: 13 }}>This ticket is linked to the finding below in your own audit run. A screening signal is not a confirmed issue; validate the underlying business context before taking action.</p>
        <h3>Related finding</h3>
        <strong>{finding.title}</strong>
        <p style={{ lineHeight: 1.7 }}>{finding.description}</p>
      </section>
      <section style={{ background: "#fff", border: "1px solid #e3e9f0", borderRadius: 16, padding: 24 }}>
        <h2>Ticket record</h2>
        <dl style={{ display: "grid", gridTemplateColumns: "minmax(130px,180px) 1fr", gap: "10px 18px", lineHeight: 1.5 }}>
          <dt>Created</dt><dd>{dt(ticket.created_at)}</dd>
          <dt>Response target</dt><dd>{dt(ticket.sla_due_at)}</dd>
          <dt>SLA breached</dt><dd>{dt(ticket.sla_breached_at)}</dd>
          <dt>Resolved</dt><dd>{dt(ticket.resolved_at)}</dd>
        </dl>
      </section>
    </div>
  </main>;
}
