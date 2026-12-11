import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { executeCsvAudit } from "@/lib/execute-csv-audit";
import { createCsvExecutiveReport } from "@/lib/reports/create-csv-report";

export const runtime = "nodejs";
export const maxDuration = 60;

type Program = { id: string; user_id: string; cadence_days: number; lease_token: string };

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const parts = (request.headers.get("authorization") || "").trim().split(" ");
  if (!secret || parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) return false;
  const expected = Buffer.from(secret);
  const supplied = Buffer.from(parts[1]);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

async function release(admin: ReturnType<typeof createSupabaseAdminClient>, p: Program, nextRunAt: string, lastRunAt: string | null, lastError: string | null) {
  const { data, error } = await admin.rpc("release_optimization_program_claim", {
    p_program_id: p.id, p_lease_token: p.lease_token, p_status: "active",
    p_next_run_at: nextRunAt, p_last_run_at: lastRunAt, p_last_error: lastError
  });
  if (error || data !== true) throw new Error("The optimization lease could not be safely released.");
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: claimed, error: claimError } = await admin.rpc("claim_due_optimization_programs", {
    p_limit: 5, p_lease_seconds: 900
  });
  if (claimError) return NextResponse.json({ error: "Optimization queue could not be claimed." }, { status: 503 });

  const results: { userId: string; status: string }[] = [];
  for (const program of (claimed || []) as Program[]) {
    const next = new Date(Date.now() + Math.max(1, Math.min(90, program.cadence_days || 7)) * 86400000).toISOString();
    try {
      const { data: asset, error: assetError } = await admin.from("customer_data_assets")
        .select("id,storage_path").eq("user_id", program.user_id).eq("status", "ready")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (assetError) throw assetError;
      if (!asset) {
        await release(admin, program, next, null, "No ready CSV asset is available for the scheduled screening.");
        results.push({ userId: program.user_id, status: "deferred_no_source" });
        continue;
      }
      const { data: file, error: fileError } = await admin.storage.from("customer-data").download(asset.storage_path);
      if (fileError || !file) throw new Error("Latest private CSV source file could not be loaded.");
      const audit = await executeCsvAudit({
        admin, userId: program.user_id, assetId: asset.id,
        csvText: await file.text(), sourceType: "csv_upload"
      });
      await createCsvExecutiveReport({
        admin, userId: program.user_id, auditRunId: audit.auditRunId,
        rowCount: audit.rowCount, findingsCount: audit.findingsCount,
        summary: audit.summary as Record<string, unknown>
      });
      await release(admin, program, next, new Date().toISOString(), null);
      results.push({ userId: program.user_id, status: "completed" });
    } catch (error) {
      const retryAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      try { await release(admin, program, retryAt, null, error instanceof Error ? error.message : "Optimization failed"); } catch {}
      results.push({ userId: program.user_id, status: "retry_scheduled" });
    }
  }
  return NextResponse.json({ claimed: (claimed || []).length, results });
}
