import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildAnalyticsFeed, type AnalyticsFinding, type AnalyticsRecommendation, type AnalyticsRun } from "@/lib/analytics-feed";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to download your analytics feed." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("analytics-feed-preparation")) {
      return NextResponse.json({ error: "An active Finance or Enterprise subscription is required for the analytics feed." }, { status: 403 });
    }

    const { data: runs, error: runsError } = await supabase.from("audit_runs")
      .select("id,source_type,row_count,findings_count,completed_at,summary")
      .eq("user_id", user.id).eq("status", "completed")
      .order("completed_at", { ascending: false }).limit(100);
    if (runsError) throw runsError;

    const runIds = (runs || []).map((run) => run.id);
    let findings: AnalyticsFinding[] = [];
    let recommendations: AnalyticsRecommendation[] = [];
    if (runIds.length) {
      const [findingResult, recommendationResult] = await Promise.all([
        supabase.from("audit_findings")
          .select("id,audit_run_id,severity,category,title,description,evidence")
          .eq("user_id", user.id).in("audit_run_id", runIds).limit(2000),
        supabase.from("audit_recommendations")
          .select("id,audit_run_id,priority,title,description,expected_outcome,status")
          .eq("user_id", user.id).in("audit_run_id", runIds).limit(2000)
      ]);
      if (findingResult.error || recommendationResult.error) throw new Error("Analytics feed records could not be loaded.");
      findings = (findingResult.data || []) as AnalyticsFinding[];
      recommendations = (recommendationResult.data || []) as AnalyticsRecommendation[];
    }

    const feed = buildAnalyticsFeed({
      generatedAt: new Date().toISOString(),
      runs: (runs || []) as AnalyticsRun[],
      findings,
      recommendations
    });
    return new NextResponse(JSON.stringify(feed), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="runaudit-analytics-feed.json"',
        "Cache-Control": "private, no-store"
      }
    });
  } catch {
    return NextResponse.json({ error: "The analytics feed could not be prepared. Please retry." }, { status: 500 });
  }
}
