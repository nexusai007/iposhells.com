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

