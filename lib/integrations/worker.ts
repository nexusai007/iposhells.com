import type { SupabaseClient } from "@supabase/supabase-js";

export type ClaimedIntegrationJob = {
  id: string;
  user_id: string;
  connection_id: string;
  job_type: string;
  attempts: number;
  max_attempts: number;
  lock_token: string;
  payload: Record<string, unknown>;
};

export class PermanentJobError extends Error {
  readonly permanent = true;
}

export function retryDelaySeconds(attempt: number, random = Math.random()): number {
  const safeAttempt = Math.max(1, Math.min(10, Math.floor(attempt) || 1));
  const base = Math.min(1800, 30 * 2 ** (safeAttempt - 1));
  const jitter = 0.8 + Math.max(0, Math.min(1, random)) * 0.4;
  return Math.max(30, Math.min(3600, Math.round(base * jitter)));
}

export type IntegrationJobHandler = (
  job: ClaimedIntegrationJob
) => Promise<void>;

/**
 * Executes a claimed job and uses the lease token for every state transition.
 * A stale worker cannot complete or fail a job after another worker reclaims it.
 */
export async function executeClaimedIntegrationJob(args: {
  admin: SupabaseClient;
  job: ClaimedIntegrationJob;
  handler: IntegrationJobHandler;
}): Promise<"succeeded" | "retrying" | "dead_letter" | "lease_lost"> {
  const { admin, job, handler } = args;

  try {
    await handler(job);
    const { data, error } = await admin.rpc("complete_integration_sync_job", {
      p_job_id: job.id,
      p_lock_token: job.lock_token,
    });
    if (error) throw error;
    return data === true ? "succeeded" : "lease_lost";
  } catch (error) {
    const permanent = error instanceof PermanentJobError;
    const message = error instanceof Error ? error.message : "Integration job failed";
    const { data, error: updateError } = await admin.rpc("fail_integration_sync_job", {
      p_job_id: job.id,
      p_lock_token: job.lock_token,
      p_error: message.slice(0, 500),
      p_retry_seconds: retryDelaySeconds(job.attempts),
      p_permanent: permanent,
    });
    if (updateError) throw updateError;
    if (data === "retrying" || data === "dead_letter") return data;
    return "lease_lost";
  }
}
