import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionTicket, queueForFinding, slaHoursForSeverity } from "../lib/core-ops.ts";

test("routes audit findings into deterministic Core Ops queues", () => {
  assert.equal(queueForFinding("data_quality"), "data_quality");
  assert.equal(queueForFinding("status_exception"), "operations");
  assert.equal(queueForFinding("stale_records"), "compliance");
  assert.equal(queueForFinding("unknown_category"), "general");
});

test("assigns bounded severity-based SLA targets", () => {
  assert.equal(slaHoursForSeverity("critical"), 4);
  assert.equal(slaHoursForSeverity("high"), 24);
  assert.equal(slaHoursForSeverity("medium"), 72);
  assert.equal(slaHoursForSeverity("low"), 168);
  assert.equal(slaHoursForSeverity("info"), 336);
});

test("enforces explicit ticket state transitions", () => {
  assert.equal(canTransitionTicket("open", "acknowledged"), true);
  assert.equal(canTransitionTicket("open", "resolved"), false);
  assert.equal(canTransitionTicket("resolved", "in_progress"), true);
  assert.equal(canTransitionTicket("dismissed", "resolved"), false);
});
