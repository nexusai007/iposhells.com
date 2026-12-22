import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../app/api/cron/report-email/route.ts", import.meta.url), "utf8");
const audit = await readFile(new URL("../lib/execute-csv-audit.ts", import.meta.url), "utf8");
const vercel = await readFile(new URL("../vercel.json", import.meta.url), "utf8");

test("completed CSV reports enqueue a durable email notification for the same tenant", () => {
  assert.match(audit, /from\("automation_outbox"\)\.insert/);
  assert.match(audit, /event_type: "executive_report\.ready"/);
  assert.match(audit, /template_key: "executive_report_ready"/);
  assert.match(audit, /payload: \{ report_id: reportId, audit_run_id: run\.id \}/);
  assert.match(audit, /status: "queued"/);
});

test("report email worker is cron-authenticated and claims jobs atomically", () => {
  assert.match(worker, /function authorized/);
  assert.match(worker, /timingSafeEqual/);
  assert.match(worker, /claim_automation_outbox/);
  assert.match(worker, /p_limit: 20/);
});

test("report email worker verifies report ownership and readiness before sending", () => {
  assert.match(worker, /\.eq\("id", reportId\)/);
  assert.match(worker, /\.eq\("user_id", job\.user_id\)/);
  assert.match(worker, /\.eq\("status", "ready"\)/);
  assert.match(worker, /getUserById\(job\.user_id\)/);
});

test("report email uses provider idempotency and bounded retry/dead-letter handling", () => {
  assert.match(worker, /"Idempotency-Key": job\.id/);
  assert.match(worker, /job\.attempts < job\.max_attempts/);
  assert.match(worker, /status: retry \? "retrying" : "dead_letter"/);
  assert.match(worker, /\.eq\("lock_token", job\.lock_token\)/);
  assert.match(worker, /provider_message_id: result\.id/);
});

test("report email delivery is scheduled by the application cron", () => {
  assert.match(vercel, /\/api\/cron\/report-email/);
});
