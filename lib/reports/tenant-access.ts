import type { SupabaseClient } from "@supabase/supabase-js";

export async function getPrivateReportForUser(client: SupabaseClient, reportId: string, userId: string) {
  return client.from("executive_reports").select("id,storage_path")
    .eq("id", reportId).eq("user_id", userId).eq("status", "ready").maybeSingle();
}

export async function getOperationalTicketForUser(client: SupabaseClient, ticketId: string, userId: string) {
  return client.from("operational_tickets")
    .select("id,audit_run_id,finding_id,severity,category,title,description,queue,status,sla_due_at,sla_breached_at,resolved_at,created_at,updated_at")
    .eq("id", ticketId).eq("user_id", userId).maybeSingle();
}

export async function getFindingForUserAndRun(client: SupabaseClient, findingId: string, auditRunId: string, userId: string) {
  return client.from("audit_findings").select("id,audit_run_id,title,description")
    .eq("id", findingId).eq("audit_run_id", auditRunId).eq("user_id", userId).maybeSingle();
}
