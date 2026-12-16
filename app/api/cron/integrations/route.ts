import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  executeClaimedIntegrationJob,
  PermanentJobError,
  type ClaimedIntegrationJob,
} from "@/lib/integrations/worker";
import { handleQuickBooksSyncJob } from "@/lib/integrations/quickbooks/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  const supplied = match?.[1];
  if (!secret || !supplied) return false;
  const expectedBuffer = Buffer.from(secret);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length) return false;
  const expectedBytes = new Uint8Array(expectedBuffer.length);
  const suppliedBytes = new Uint8Array(suppliedBuffer.length);
  expectedBytes.set(expectedBuffer);
  suppliedBytes.set(suppliedBuffer);
  return timingSafeEqual(expectedBytes, suppliedBytes);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: jobs, error } = await admin.rpc("claim_integration_sync_jobs", { p_limit: 5 });
  if (error) {
    // Do not expose database details or tenant/job data from a privileged endpoint.
    console.error("runaudit.cron.integrations.claim_failed");
    return NextResponse.json({ error: "Unable to claim integration jobs." }, { status: 500 });
  }

  const outcomes: string[] = [];
  for (const job of (jobs || []) as ClaimedIntegrationJob[]) {
    const outcome = await executeClaimedIntegrationJob({
      admin,
      job,
      handler: async (claimed) => {
        if (claimed.job_type === "quickbooks_initial_sync" || claimed.job_type === "quickbooks_incremental_sync") {
          await handleQuickBooksSyncJob(admin, claimed);
          return;
        }
        throw new PermanentJobError(`No verified provider handler is registered for job type: ${claimed.job_type}`);
      },
    });
    outcomes.push(outcome);
  }

  if ((jobs || []).length === 5 && process.env.CRON_SECRET) {
    const workerUrl = new URL("/api/cron/integrations", process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin);
    const secret = process.env.CRON_SECRET;
    after(async () => {
      try {
        await fetch(workerUrl, { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store" });
      } catch {
        // Remaining durable jobs are recovered by the next scheduler pass.
      }
    });
  }

  const summary = {
    claimed: (jobs || []).length,
    succeeded: outcomes.filter((value) => value === "succeeded").length,
    retrying: outcomes.filter((value) => value === "retrying").length,
    deadLettered: outcomes.filter((value) => value === "dead_letter").length,
    leaseLost: outcomes.filter((value) => value === "lease_lost").length,
  };
  // Count-only telemetry: never log tenant identifiers, source data, or secrets.
  console.info("runaudit.cron.integrations.completed", summary);
  return NextResponse.json(summary);
}
