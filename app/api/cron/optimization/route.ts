import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { executeCsvAudit } from "@/lib/execute-csv-audit";
import { boundedCadenceDays, nextOptimizationAt, retryOptimizationAt } from "@/lib/optimization/schedule";

export const runtime = "nodejs";
export const maxDuration = 60;

type Program = { id: string; user_id: string; cadence_days: number; lease_token: string };

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const parts = (request.headers.get("authorization") || "").trim().split(" ");
  if (!secret || parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) return false;
  const expectedBuffer = Buffer.from(secret);
  const suppliedBuffer = Buffer.from(parts[1]);
  if (expectedBuffer.length !== suppliedBuffer.length) return false;
  const expectedBytes = new Uint8Array(expectedBuffer.length);
  const suppliedBytes = new Uint8Array(suppliedBuffer.length);
  expectedBytes.set(expectedBuffer);
  suppliedBytes.set(suppliedBuffer);
  return timingSafeEqual(expectedBytes, suppliedBytes);
}

async function release(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  program: Program,
  status: "active" | "paused" | "cancelled",
  nextRunAt: string | null,
  lastRunAt: string | null,
  lastError: string | null
) {
  const { data, error } = await admin.rpc("release_optimization_program_claim", {
    p_program_id: program.id,
    p_lease_token: program.lease_token,
    p_status: status,
    p_next_run_at: nextRunAt,
    p_last_run_at: lastRunAt,
    p_last_error: lastError
  });
  if (error || data !== true) throw new Error("The scheduled optimization lease could not be safely released.");
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: programs, error: claimError } = await admin.rpc("claim_due_optimization_programs", {
    p_limit: 1,
    p_lease_seconds: 900
  });
  if (claimError) return NextResponse.json({ error: "Scheduled optimization could not be claimed." }, { status: 503 });

  let completed = 0;
  let deferred = 0;
  let retried = 0;
  let paused = 0;
  for (const program of (programs || []) as Program[]) {
    try {
      const { data: subscription, error: subscriptionError } = await admin.from("subscriptions")
        .select("status").eq("user_id", program.user_id).maybeSingle();
      if (subscriptionError) throw subscriptionError;
      if (subscription?.status !== "active") {
        await release(admin, program, "paused", null, null, "Subscription is not active; scheduled screening paused.");
        paused += 1;
        continue;
      }

      const { data: asset, error: assetError } = await admin.from("customer_data_assets")
        .select("id,storage_path").eq("user_id", program.user_id).eq("status", "ready")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (assetError) throw assetError;
      if (!asset) {
        await release(admin, program, "active", nextOptimizationAt(Date.now(), boundedCadenceDays(program.cadence_days)), null, "No ready CSV source file was found.");
        deferred += 1;
        continue;
      }

      const { data: file, error: fileError } = await admin.storage.from("customer-data").download(asset.storage_path);
      if (fileError || !file) throw new Error("The latest private CSV source file could not be loaded.");
      await executeCsvAudit({
        admin,
        userId: program.user_id,
        assetId: asset.id,
        csvText: await file.text()
      });
      await release(admin, program, "active", nextOptimizationAt(Date.now(), boundedCadenceDays(program.cadence_days)), new Date().toISOString(), null);
      completed += 1;
    } catch (error) {
      try {
        await release(admin, program, "active", retryOptimizationAt(Date.now(), 900), null, error instanceof Error ? error.message : "Scheduled screening failed.");
      } catch {
        // The database lease expiry allows a later run to recover the claim.
      }
      retried += 1;
    }
  }
  return NextResponse.json({ claimed: (programs || []).length, completed, deferred, retried, paused });
}
