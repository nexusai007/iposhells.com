import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view operational workflows." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("ticket-triage-routing")) {
      return NextResponse.json({ error: "An active subscription with Core Ops workflows is required." }, { status: 403 });
    }

    const [tickets, events] = await Promise.all([
      supabase.from("operational_tickets")
        .select("id,severity,category,title,description,queue,status,sla_due_at,sla_breached_at,resolved_at,created_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("automation_events")
        .select("id,event_type,payload,created_at")
        .eq("user_id", user.id)
        .in("event_type", ["ticket.created","operational.status_broadcast","sla.breached","ticket.status_changed","executive_report.ready"])
        .order("created_at", { ascending: false }).limit(50)
    ]);
    if (tickets.error || events.error) throw new Error("Operational workspace data could not be loaded.");
    return NextResponse.json({ tickets: tickets.data || [], events: events.data || [] });
  } catch {
    return NextResponse.json({ error: "Operational workflows could not be loaded. Please refresh." }, { status: 500 });
  }
}
