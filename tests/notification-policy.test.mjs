import test from "node:test";
import assert from "node:assert/strict";
import { evaluateNotificationPolicy } from "../lib/notifications/policy.ts";

const preferences = {
  opportunity_alerts_enabled: true,
  monthly_summary_enabled: true,
  source_disconnect_alerts_enabled: true,
  quiet_hours_start: "22:00",
  quiet_hours_end: "07:00",
  timezone: "America/Vancouver",
  reminder_cooldown_hours: 72
};

test("mandatory report, billing and security notices bypass optional quiet-hour preferences", () => {
  for (const type of ["first_report_ready","billing_payment_failed","security_notice"]) {
    assert.equal(evaluateNotificationPolicy({ type, preferences, now: new Date("2027-01-01T09:00:00Z") }).allowed, true);
  }
});

test("optional alerts respect customer opt-out", () => {
  const result = evaluateNotificationPolicy({
    type: "opportunity_alert",
    preferences: { ...preferences, opportunity_alerts_enabled: false },
    now: new Date("2027-01-01T18:00:00Z")
  });
  assert.deepEqual(result, { allowed: false, reason: "customer_preference_disabled" });
});

test("optional alerts respect overnight quiet hours in the customer timezone", () => {
  const result = evaluateNotificationPolicy({
    type: "source_disconnected",
    preferences,
    now: new Date("2027-01-02T06:30:00Z")
  });
  assert.deepEqual(result, { allowed: false, reason: "customer_quiet_hours" });
});

test("optional reminders respect the configured cooldown", () => {
  const now = new Date("2027-01-04T12:00:00Z");
  const result = evaluateNotificationPolicy({
    type: "opportunity_alert",
    preferences: { ...preferences, quiet_hours_start: null, quiet_hours_end: null },
    now,
    lastSentAt: new Date(now.getTime() - 24 * 60 * 60 * 1000)
  });
  assert.deepEqual(result, { allowed: false, reason: "notification_cooldown" });
});

test("optional notifications pass after cooldown when outside quiet hours", () => {
  const now = new Date("2027-01-05T18:00:00Z");
  const result = evaluateNotificationPolicy({
    type: "monthly_summary",
    preferences: { ...preferences, quiet_hours_start: null, quiet_hours_end: null },
    now,
    lastSentAt: new Date(now.getTime() - 96 * 60 * 60 * 1000)
  });
  assert.equal(result.allowed, true);
});
