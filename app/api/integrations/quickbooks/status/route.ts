import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getQuickBooksConfiguration } from "@/lib/integrations/quickbooks/config";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view integrations." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("multi-system-sync")) {
      return NextResponse.json({ error: "An active Finance or Enterprise subscription is required." }, { status: 403 });
    }

    const { data: connection, error: connectionError } = await supabase.from("integration_connections")
      .select("id,display_name,status,last_synced_at,last_error,updated_at")
      .eq("user_id", user.id).eq("provider", "quickbooks")
      .order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (connectionError) throw connectionError;

    const configuration = getQuickBooksConfiguration(process.env, process.env.VERCEL_ENV || process.env.NODE_ENV);
    let sync = null;
    if (connection) {
      const [runs, jobs, records] = await Promise.all([
        supabase.from("integration_sync_runs")
          .select("id,sync_mode,status,source_counts,normalized_counts,quarantined_counts,reconciliation,error_message,started_at,completed_at")
          .eq("user_id", user.id).eq("connection_id", connection.id)
          .order("started_at", { ascending: false }).limit(5),
        supabase.from("integration_sync_jobs")
          .select("id,status,attempts,max_attempts,last_error,created_at,updated_at")
          .eq("user_id", user.id).eq("connection_id", connection.id)
          .order("created_at", { ascending: false }).limit(5),
        supabase.from("integration_source_records")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id).eq("connection_id", connection.id)
      ]);
      if (runs.error || jobs.error || records.error) {
        throw new Error("QuickBooks synchronization evidence could not be loaded.");
      }
      sync = { recentRuns: runs.data || [], recentJobs: jobs.data || [], normalizedRecordCount: records.count || 0 };
    }
    return NextResponse.json({
      configuration: {
        configured: configuration.configured,
        environment: configuration.environment,
        missing: configuration.missing
      },
      connection: connection || null,
      sync
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "QuickBooks connection status could not be loaded." }, { status: 500 });
  }
}
