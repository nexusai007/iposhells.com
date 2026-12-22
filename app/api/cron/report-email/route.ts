import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

type OutboxRow = {
  id: string;
  user_id: string;
  channel: string;
  destination: string | null;
  template_key: string;
  payload: { report_id?: string; audit_run_id?: string } | null;
  attempts: number;
  max_attempts: number;
  lock_token: string;
};

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const parts = (request.headers.get("authorization") || "").trim().split(" ");
  if (!secret || parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1]) return false;
  const expectedBuffer = Buffer.from(secret);
  const suppliedBuffer = Buffer.from(parts[1]);
  if (expectedBuffer.length !== suppliedBuffer.length) return false;
  const expected = new Uint8Array(expectedBuffer.length);
  const supplied = new Uint8Array(suppliedBuffer.length);
  expected.set(expectedBuffer);
  supplied.set(suppliedBuffer);
  return timingSafeEqual(expected, supplied);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return character;
    }
  });
}

async function markFailure(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  job: OutboxRow,
  message: string
) {
  const retry = job.attempts < job.max_attempts;
  const delaySeconds = Math.min(6 * 60 * 60, 30 * 2 ** Math.max(0, job.attempts - 1));
  await admin.from("automation_outbox").update({
    status: retry ? "retrying" : "dead_letter",
    run_after: new Date(Date.now() + delaySeconds * 1000).toISOString(),
    locked_at: null,
    lock_token: null,
    last_error: message.slice(0, 500),
    updated_at: new Date().toISOString()
  }).eq("id", job.id).eq("lock_token", job.lock_token);
}

async function deliverReportReadyEmail(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  job: OutboxRow,
  apiKey: string,
  from: string,
  siteUrl: string
) {
  if (job.channel !== "email" || job.template_key !== "executive_report_ready") {
    throw new Error("Unsupported report notification type.");
  }
  const reportId = job.payload?.report_id || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reportId)) {
    throw new Error("Report notification has an invalid report reference.");
  }

  const { data: report, error: reportError } = await admin.from("executive_reports")
    .select("id")
    .eq("id", reportId)
    .eq("user_id", job.user_id)
    .eq("status", "ready")
    .maybeSingle();
  if (reportError || !report) throw new Error("The report is not available for this customer.");

  let destination = job.destination;
  if (!destination) {
    const { data, error } = await admin.auth.admin.getUserById(job.user_id);
    if (error || !data.user?.email) throw new Error("Customer email address is unavailable.");
    destination = data.user.email;
  }
  if (!destination.includes("@") || destination.includes(" ") || !destination.split("@")[1]?.includes(".")) {
    throw new Error("Customer email address is invalid.");
  }

  const accountUrl = new URL("/account", siteUrl).toString();
  const safeUrl = escapeHtml(accountUrl);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": job.id
    },
    body: JSON.stringify({
      from,
      to: [destination],
      subject: "Your Run Audit report is ready",
      text: "Your Run Audit CSV screening report is ready. Sign in to your secure Run Audit workspace and open Reports to view or download your private PDF report.",
      html: `<p>Your Run Audit CSV screening report is ready.</p><p><a href="${safeUrl}">Sign in to your secure Run Audit workspace</a> and open Reports to view or download your private PDF report.</p><p>This report is confidential and available only to the account that submitted the data.</p>`
    })
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
  const result = await response.json() as { id?: string };
  if (!result.id) throw new Error("Email provider did not return a message reference.");

  const { error } = await admin.from("automation_outbox").update({
    status: "sent",
    provider_message_id: result.id,
    locked_at: null,
    lock_token: null,
    last_error: null,
    updated_at: new Date().toISOString()
  }).eq("id", job.id).eq("lock_token", job.lock_token);
  if (error) throw new Error("Email was accepted but the outbox receipt could not be saved.");
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const apiKey = process.env.RESEND_API_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const from = process.env.RESEND_FROM_EMAIL || "Run Audit <notifications@runaudit.io>";
  if (!apiKey || !siteUrl) {
    return NextResponse.json({ error: "Report email delivery is not configured." }, { status: 503 });
  }

  const admin = createSupabaseAdminClient();
  const { data: jobs, error } = await admin.rpc("claim_automation_outbox", { p_limit: 20 });
  if (error) {
    console.error("runaudit.cron.report_email.claim_failed");
    return NextResponse.json({ error: "Unable to claim report notifications." }, { status: 503 });
  }

  const outcomes = { sent: 0, retrying: 0, deadLettered: 0 };
  for (const job of (jobs || []) as OutboxRow[]) {
    try {
      await deliverReportReadyEmail(admin, job, apiKey, from, siteUrl);
      outcomes.sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Report email delivery failed.";
      await markFailure(admin, job, message);
      if (job.attempts < job.max_attempts) outcomes.retrying += 1;
      else outcomes.deadLettered += 1;
    }
  }

  console.info("runaudit.cron.report_email.completed", { claimed: (jobs || []).length, ...outcomes });
  return NextResponse.json({ claimed: (jobs || []).length, ...outcomes });
}
