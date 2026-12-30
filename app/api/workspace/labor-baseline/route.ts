import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type BaselineInput = {
  loadedHourlyRate: number;
  averageReviewMinutes: number;
  eligibleReviewPercent: number;
  potentialAvoidablePercent: number;
  currency: string;
  source: string;
  periodStart: string;
  periodEnd: string;
  approved: boolean;
};

function validate(value: unknown): BaselineInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const positive = (n: unknown, max: number) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max;
  const percent = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
  const date = (n: unknown) => {
    if (typeof n !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(n)) return false;
    const parsed = new Date(\`\${n}T00:00:00.000Z\`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === n;
  };
  if (!positive(v.loadedHourlyRate, 1000000) || !positive(v.averageReviewMinutes, 100000)
    || !percent(v.eligibleReviewPercent) || !percent(v.potentialAvoidablePercent)
    || typeof v.currency !== "string" || !/^[A-Z]{3}$/.test(v.currency)
    || typeof v.source !== "string" || v.source.trim().length < 3 || v.source.trim().length > 500
    || typeof v.periodStart !== "string" || typeof v.periodEnd !== "string"
    || !date(v.periodStart) || !date(v.periodEnd) || v.periodEnd < v.periodStart
    || typeof v.approved !== "boolean") return null;
  return {
    loadedHourlyRate: v.loadedHourlyRate as number,
    averageReviewMinutes: v.averageReviewMinutes as number,
    eligibleReviewPercent: v.eligibleReviewPercent as number,
    potentialAvoidablePercent: v.potentialAvoidablePercent as number,
    currency: v.currency as string,
    source: (v.source as string).trim(),
    periodStart: v.periodStart as string,
    periodEnd: v.periodEnd as string,
    approved: v.approved
  };
}

async function getAuthorizedUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { user: null, response: NextResponse.json({ error: "Sign in to manage your labor baseline." }, { status: 401 }) };
  const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
    .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
  if (subscriptionError) return { user: null, response: NextResponse.json({ error: "Subscription status could not be verified." }, { status: 503 }) };
  if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("csv-data-screening")) {
    return { user: null, response: NextResponse.json({ error: "An active CSV screening subscription is required." }, { status: 403 }) };
  }
  return { user, response: null };
}

export async function GET() {
  const auth = await getAuthorizedUser();
  if (!auth.user) return auth.response;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("customer_labor_baselines")
    .select("id,version,loaded_hourly_rate,average_review_minutes,eligible_review_percent,potential_avoidable_percent,currency,baseline_source,measurement_period_start,measurement_period_end,approval_status,approved_at,created_at")
    .eq("user_id", auth.user.id).order("version", { ascending: false }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ error: "Labor baseline history could not be loaded." }, { status: 503 });
  return NextResponse.json({ baseline: data || null }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const auth = await getAuthorizedUser();
  if (!auth.user) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "A valid JSON body is required." }, { status: 400 }); }
  const input = validate(body);
  if (!input) return NextResponse.json({ error: "Complete all baseline values, use a valid ISO currency and date range, and explicitly choose whether to approve this version." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { data: latest, error: latestError } = await admin.from("customer_labor_baselines")
    .select("id,version,loaded_hourly_rate,average_review_minutes,eligible_review_percent,potential_avoidable_percent,currency,baseline_source,measurement_period_start,measurement_period_end,approval_status")
    .eq("user_id", auth.user.id).order("version", { ascending: false }).limit(1).maybeSingle();
  if (latestError) return NextResponse.json({ error: "The current labor baseline could not be checked." }, { status: 503 });

  const desired = {
    loaded_hourly_rate: input.loadedHourlyRate,
    average_review_minutes: input.averageReviewMinutes,
    eligible_review_percent: input.eligibleReviewPercent,
    potential_avoidable_percent: input.potentialAvoidablePercent,
    currency: input.currency,
    baseline_source: input.source,
    measurement_period_start: input.periodStart,
    measurement_period_end: input.periodEnd,
    approval_status: input.approved ? "approved" : "draft"
  };
  const unchanged = latest && Object.entries(desired).every(([key, value]) => String((latest as Record<string, unknown>)[key]) === String(value));
  if (unchanged) return NextResponse.json({ baseline: latest, unchanged: true }, { headers: { "Cache-Control": "no-store" } });

  const version = Number(latest?.version || 0) + 1;
  const { data, error } = await admin.from("customer_labor_baselines").insert({
    user_id: auth.user.id,
    version,
    ...desired,
    approved_by: input.approved ? auth.user.id : null,
    approved_at: input.approved ? new Date().toISOString() : null,
    supersedes_baseline_id: latest?.id || null
  }).select("id,version,loaded_hourly_rate,average_review_minutes,eligible_review_percent,potential_avoidable_percent,currency,baseline_source,measurement_period_start,measurement_period_end,approval_status,approved_at,created_at").single();
  if (error || !data) return NextResponse.json({ error: "The new labor baseline version could not be saved." }, { status: 503 });
  return NextResponse.json({ baseline: data, unchanged: false }, { headers: { "Cache-Control": "no-store" } });
}
