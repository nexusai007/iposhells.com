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
    return NextResponse.json({
      configuration: {
        configured: configuration.configured,
        environment: configuration.environment,
        missing: configuration.missing
      },
      connection: connection || null
    });
  } catch {
    return NextResponse.json({ error: "QuickBooks connection status could not be loaded." }, { status: 500 });
  }
}
