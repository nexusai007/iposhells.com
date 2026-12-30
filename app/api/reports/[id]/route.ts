import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPrivateReportForUser } from "@/lib/reports/tenant-access";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: report, error } = await getPrivateReportForUser(admin, id, user.id);
  if (error || !report || !report.storage_path.startsWith(`${user.id}/`) || report.storage_path.includes("..")) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  const { data: file, error: downloadError } = await admin.storage.from("executive-reports").download(report.storage_path);
  if (downloadError || !file) return NextResponse.json({ error: "Report file is unavailable." }, { status: 404 });

  return new Response(await file.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="RunAudit-Executive-Report.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
