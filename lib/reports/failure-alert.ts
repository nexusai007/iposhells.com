export const REPORT_FAILURE_ALERT_THRESHOLD = 3;
export const REPORT_FAILURE_ALERT_WINDOW_HOURS = 24;

export function buildReportFailureAlert(recentFailureCount: number) {
  if (!Number.isSafeInteger(recentFailureCount) || recentFailureCount < 0) {
    throw new Error("Recent report failure count must be a non-negative integer.");
  }
  if (recentFailureCount < REPORT_FAILURE_ALERT_THRESHOLD) return null;
  return {
    eventType: "executive_report.failure_threshold",
    payload: {
      failed_report_generations_last_24h: recentFailureCount,
      threshold: REPORT_FAILURE_ALERT_THRESHOLD,
      action_required: "Repeated executive report generation failures require operational investigation."
    }
  };
}

export async function deliverReportFailureAlert(
  alert: ReturnType<typeof buildReportFailureAlert>,
  options: {
    apiKey?: string;
    recipient?: string;
    from?: string;
    fetcher?: typeof fetch;
  } = {},
): Promise<{ delivered: boolean; reason?: "not_configured"; messageId?: string }> {
  if (!alert) return { delivered: false, reason: "not_configured" };
  const apiKey = options.apiKey ?? process.env.RESEND_API_KEY;
  const recipient = options.recipient ?? process.env.REPORT_ALERT_EMAIL;
  const from = options.from ?? process.env.REPORT_ALERT_FROM ?? "RunAudit Alerts <notifications@runaudit.io>";
  if (!apiKey || !recipient) return { delivered: false, reason: "not_configured" };
  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: "RunAudit alert: repeated executive report failures",
      text: [
        "RunAudit has recorded repeated executive report generation failures.",
        `Failures in the last 24 hours: ${alert.payload.failed_report_generations_last_24h}`,
        `Alert threshold: ${alert.payload.threshold}`,
        alert.payload.action_required,
        "No customer file contents or passwords are included in this notification.",
      ].join("\\n"),
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("RunAudit report failure alert delivery failed.");
  const body = await response.json().catch(() => ({})) as { id?: string };
  return { delivered: true, messageId: body.id };
}
