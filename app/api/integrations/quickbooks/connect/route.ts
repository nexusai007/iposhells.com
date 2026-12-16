import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createQuickBooksAuthorizationUrl } from "@/lib/integrations/quickbooks/oauth";
import { getQuickBooksConfiguration } from "@/lib/integrations/quickbooks/config";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in before connecting QuickBooks." }, { status: 401 });

  const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
    .select("status,workflow_ids")
    .eq("user_id", user.id)
    .maybeSingle();
  if (subscriptionError) {
    return NextResponse.json({ error: "Unable to verify your Run Audit package." }, { status: 500 });
  }
  if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("multi-system-sync")) {
    return NextResponse.json({ error: "An active Finance or Enterprise subscription is required to connect QuickBooks." }, { status: 403 });
  }

  const configuration = getQuickBooksConfiguration(process.env, process.env.VERCEL_ENV || process.env.NODE_ENV);
  if (!configuration.configured) {
    return NextResponse.json({ error: "QuickBooks production OAuth and webhook configuration is incomplete." }, { status: 503 });
  }

  const state = randomBytes(32).toString("base64url");
  const stateHash = createHash("sha256").update(state).digest("hex");
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("integration_oauth_states").insert({
    user_id: user.id,
    provider: "quickbooks",
    state_hash: stateHash,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) return NextResponse.json({ error: "Unable to start QuickBooks authorization." }, { status: 500 });

  let authorizationUrl: string;
  try {
    authorizationUrl = createQuickBooksAuthorizationUrl(state);
  } catch {
    return NextResponse.json({ error: "QuickBooks OAuth configuration is incomplete." }, { status: 503 });
  }

  const response = NextResponse.redirect(authorizationUrl, 303);
  response.cookies.set("runaudit_qbo_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/integrations/quickbooks/callback",
    maxAge: 600,
  });
  return response;
}
