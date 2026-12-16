import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 30;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const parts = (request.headers.get("authorization") || "").trim().split(" ");
  if (!secret || parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) return false;
  const expected = Buffer.from(secret);
  const supplied = Buffer.from(parts[1]);
  if (expected.length !== supplied.length) return false;
  return timingSafeEqual(expected, supplied);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("claim_overdue_operational_tickets", { p_limit: 100 });
    if (error) throw error;
    const summary = { slaBreachesRecorded: (data || []).length };
    console.info("runaudit.cron.core_ops.completed", summary);
    return NextResponse.json(summary);
  } catch {
    console.error("runaudit.cron.core_ops.failed");
    return NextResponse.json({ error: "Core Ops SLA monitoring failed." }, { status: 503 });
  }
}
