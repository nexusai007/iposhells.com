import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  // This diagnostic exists only on protected Vercel Preview deployments.
  // It never returns credentials, customer data, or database row contents.
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const expectedProjectRef = "bylzhmpcsyexhibfzcmx";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ ok: false, error: "Isolated Preview database configuration is incomplete." }, { status: 503 });
  }

  let projectRef = "";
  try {
    projectRef = new URL(supabaseUrl).hostname.split(".")[0] || "";
  } catch {
    return NextResponse.json({ ok: false, error: "Isolated Preview database URL is invalid." }, { status: 503 });
  }
  if (projectRef !== expectedProjectRef) {
    return NextResponse.json({ ok: false, error: "Preview is not bound to the approved isolated TEST project." }, { status: 503 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("pending_purchases").select("id", { head: true, count: "exact" }).limit(1);
    if (error) {
      console.error("RunAudit Preview release-readiness database probe failed", { code: error.code || "unknown" });
      return NextResponse.json({ ok: false, error: "Isolated TEST database service access could not be verified." }, { status: 503 });
    }
    return NextResponse.json({
      ok: true,
      supabaseProjectRef: projectRef,
      serviceRoleDatabaseAccess: "verified",
      environment: "preview-test"
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Isolated TEST database service access could not be verified." }, { status: 503 });
  }
}
