import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, validateCustomerScreeningPolicies } from "@/lib/intelligence/customer-screening-policies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorizedUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { user: null, response: NextResponse.json({ error: "Sign in to manage screening policies." }, { status: 401 }) };
  const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
    .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
  if (subscriptionError) return { user: null, response: NextResponse.json({ error: "Subscription status could not be verified." }, { status: 503 }) };
  if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("csv-data-screening")) {
    return { user: null, response: NextResponse.json({ error: "An active CSV screening subscription is required." }, { status: 403 }) };
  }
  return { user, response: null };
}

export async function GET() {
  const auth = await authorizedUser();
  if (!auth.user) return auth.response || NextResponse.json({ error: "Sign in to manage screening policies." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("customer_screening_policies")
    .select("policy_values,updated_at").eq("user_id", auth.user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Screening policies could not be loaded." }, { status: 503 });
  return NextResponse.json({ policies: validateCustomerScreeningPolicies(data?.policy_values) || DEFAULT_CUSTOMER_SCREENING_POLICIES, updatedAt: data?.updated_at || null }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const auth = await authorizedUser();
  if (!auth.user) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "A valid JSON body is required." }, { status: 400 }); }
  const policies = validateCustomerScreeningPolicies(body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).policies : null);
  if (!policies) return NextResponse.json({ error: "Policy values are invalid. Percentages must be 0–100, stale days 1–3650, and optional labor inputs must be positive with a three-letter currency code." }, { status: 400 });
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("customer_screening_policies").upsert({
    user_id: auth.user.id, policy_values: policies, updated_at: new Date().toISOString()
  }, { onConflict: "user_id" }).select("policy_values,updated_at").single();
  if (error || !data) return NextResponse.json({ error: "Screening policies could not be saved." }, { status: 503 });
  return NextResponse.json({ policies: data.policy_values, updatedAt: data.updated_at }, { headers: { "Cache-Control": "no-store" } });
}
