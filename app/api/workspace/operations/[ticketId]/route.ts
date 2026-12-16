import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canTransitionTicket, type OperationalTicketStatus } from "@/lib/core-ops";

export const runtime = "nodejs";

const valid = new Set<OperationalTicketStatus>(["open","acknowledged","in_progress","resolved","dismissed"]);

export async function PATCH(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to update an operational ticket." }, { status: 401 });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("ticket-triage-routing")) {
      return NextResponse.json({ error: "An active subscription with Core Ops workflows is required." }, { status: 403 });
    }

    const body = await request.json();
    const nextStatus = body?.status as OperationalTicketStatus;
    if (!valid.has(nextStatus)) return NextResponse.json({ error: "Invalid ticket status." }, { status: 400 });

    const { ticketId } = await context.params;
    const { data: current, error: currentError } = await supabase.from("operational_tickets")
      .select("id,status").eq("id", ticketId).eq("user_id", user.id).maybeSingle();
    if (currentError) throw currentError;
    if (!current) return NextResponse.json({ error: "Operational ticket not found." }, { status: 404 });
    if (!canTransitionTicket(current.status as OperationalTicketStatus, nextStatus)) {
      return NextResponse.json({ error: "That ticket status transition is not allowed." }, { status: 409 });
    }

    const admin = createSupabaseAdminClient();
    const { data: updated, error: updateError } = await admin.from("operational_tickets")
      .update({ status: nextStatus }).eq("id", ticketId).eq("user_id", user.id).eq("status", current.status)
      .select("id,status,updated_at,resolved_at").single();
    if (updateError || !updated) throw updateError || new Error("Ticket status was not updated.");

    const { error: eventError } = await admin.from("automation_events").insert({
      user_id: user.id,
      event_type: "ticket.status_changed",
      payload: { ticket_id: ticketId, from: current.status, to: nextStatus }
    });
    if (eventError) {
      // State is authoritative; the API returns success but emits a server-side alert for the missing activity record.
      console.error("runaudit.core_ops.ticket_event_write_failed");
    }
    return NextResponse.json({ ticket: updated });
  } catch {
    return NextResponse.json({ error: "The ticket could not be updated. Please refresh and try again." }, { status: 500 });
  }
}
