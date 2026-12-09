import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  executeClaimedIntegrationJob,
  PermanentJobError,
  retryDelaySeconds,
  type ClaimedIntegrationJob,
} from "../lib/integrations/worker.ts";

const job: ClaimedIntegrationJob = {
  id: "job-1",
  user_id: "tenant-1",
  connection_id: "connection-1",
  job_type: "test",
  attempts: 1,
  max_attempts: 8,
  lock_token: "lease-1",
  payload: {},
};

function adminReturning(data: unknown) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const admin = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data, error: null };
    },
  } as unknown as SupabaseClient;
  return { admin, calls };
}

describe("durable integration worker policy", () => {
  it("uses bounded exponential retry delays with deterministic jitter", () => {
    assert.equal(retryDelaySeconds(1, 0.5), 30);
    assert.equal(retryDelaySeconds(2, 0.5), 60);
    assert.equal(retryDelaySeconds(10, 0.5), 1800);
    assert.ok(retryDelaySeconds(99, 1) <= 3600);
    assert.ok(retryDelaySeconds(0, 0) >= 30);
  });

  it("completes only through the current lease token", async () => {
    const { admin, calls } = adminReturning(true);
    const result = await executeClaimedIntegrationJob({
      admin,
      job,
      handler: async () => undefined,
    });
    assert.equal(result, "succeeded");
    assert.equal(calls[0].name, "complete_integration_sync_job");
    assert.equal(calls[0].args.p_lock_token, "lease-1");
  });

  it("reports a lost lease instead of overwriting a reclaimed job", async () => {
    const { admin } = adminReturning(false);
    const result = await executeClaimedIntegrationJob({
      admin,
      job,
      handler: async () => undefined,
    });
    assert.equal(result, "lease_lost");
  });

  it("schedules transient failures for retry", async () => {
    const { admin, calls } = adminReturning("retrying");
    const result = await executeClaimedIntegrationJob({
      admin,
      job,
      handler: async () => { throw new Error("temporary provider outage"); },
    });
    assert.equal(result, "retrying");
    assert.equal(calls[0].name, "fail_integration_sync_job");
    assert.equal(calls[0].args.p_permanent, false);
    assert.equal(calls[0].args.p_lock_token, "lease-1");
  });

  it("dead-letters permanent configuration/security failures", async () => {
    const { admin, calls } = adminReturning("dead_letter");
    const result = await executeClaimedIntegrationJob({
      admin,
      job,
      handler: async () => { throw new PermanentJobError("adapter is not configured"); },
    });
    assert.equal(result, "dead_letter");
    assert.equal(calls[0].args.p_permanent, true);
  });
});
