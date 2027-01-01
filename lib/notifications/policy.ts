export type NotificationType =
  | "first_report_ready"
  | "opportunity_alert"
  | "monthly_summary"
  | "source_disconnected"
  | "billing_payment_failed"
  | "security_notice";

export type NotificationPreferences = {
  opportunity_alerts_enabled: boolean;
  monthly_summary_enabled: boolean;
  source_disconnect_alerts_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  timezone: string;
  reminder_cooldown_hours: number;
};

const MANDATORY = new Set<NotificationType>([
  "first_report_ready",
  "billing_payment_failed",
  "security_notice"
]);

function minuteOfDay(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(now);
  const hour = Number(parts.find(part => part.type === "hour")?.value);
  const minute = Number(parts.find(part => part.type === "minute")?.value);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) throw new Error("Unable to resolve customer local time.");
  return hour * 60 + minute;
}

function parseTime(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new Error("Quiet hours must use HH:MM.");
  return Number(match[1]) * 60 + Number(match[2]);
}

export function evaluateNotificationPolicy(input: {
  type: NotificationType;
  preferences: NotificationPreferences;
  now: Date;
  lastSentAt?: Date | null;
}): { allowed: boolean; reason: string } {
  const { type, preferences, now, lastSentAt = null } = input;
  if (MANDATORY.has(type)) return { allowed: true, reason: "mandatory_transactional_notice" };

  const enabled = type === "opportunity_alert"
    ? preferences.opportunity_alerts_enabled
    : type === "monthly_summary"
      ? preferences.monthly_summary_enabled
      : preferences.source_disconnect_alerts_enabled;
  if (!enabled) return { allowed: false, reason: "customer_preference_disabled" };

  if (preferences.quiet_hours_start && preferences.quiet_hours_end) {
    const current = minuteOfDay(now, preferences.timezone);
    const start = parseTime(preferences.quiet_hours_start);
    const end = parseTime(preferences.quiet_hours_end);
    const quiet = start === end ? true : start < end
      ? current >= start && current < end
      : current >= start || current < end;
    if (quiet) return { allowed: false, reason: "customer_quiet_hours" };
  }

  if (lastSentAt) {
    const cooldownMs = preferences.reminder_cooldown_hours * 60 * 60 * 1000;
    if (now.getTime() - lastSentAt.getTime() < cooldownMs) {
      return { allowed: false, reason: "notification_cooldown" };
    }
  }
  return { allowed: true, reason: "customer_preference_and_cooldown_passed" };
}
