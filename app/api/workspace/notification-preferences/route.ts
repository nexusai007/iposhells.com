import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const defaults = {
  opportunity_alerts_enabled: true,
  monthly_summary_enabled: true,
  source_disconnect_alerts_enabled: true,
  quiet_hours_start: null as string | null,
  quiet_hours_end: null as string | null,
  timezone: "UTC",
  reminder_cooldown_hours: 72
};

function validTime(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sign in to manage notification preferences." }, { status: 401, headers: { "cache-control": "no-store" } });
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("customer_notification_preferences")
      .select("opportunity_alerts_enabled,monthly_summary_enabled,source_disconnect_alerts_enabled,quiet_hours_start,quiet_hours_end,timezone,reminder_cooldown_hours")
      .eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ preferences: data || defaults, mandatoryNotices: ["billing_payment_failed","security_notice","first_report_ready"] }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("runaudit.notification_preferences_read_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Notification preferences are temporarily unavailable." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sign in to manage notification preferences." }, { status: 401, headers: { "cache-control": "no-store" } });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A preferences object is required." }, { status: 400 });
    const update: Record<string, unknown> = {};
    for (const key of ["opportunity_alerts_enabled","monthly_summary_enabled","source_disconnect_alerts_enabled"] as const) {
      if (key in body) {
        if (typeof body[key] !== "boolean") return NextResponse.json({ error: `${key} must be true or false.` }, { status: 400 });
        update[key] = body[key];
      }
    }
    if ("quiet_hours_start" in body || "quiet_hours_end" in body) {
      const start = body.quiet_hours_start ?? null;
      const end = body.quiet_hours_end ?? null;
      if (!validTime(start) || !validTime(end) || ((start === null) !== (end === null))) {
        return NextResponse.json({ error: "Quiet hours must include both start and end times in HH:MM format, or both be blank." }, { status: 400 });
      }
      update.quiet_hours_start = start;
      update.quiet_hours_end = end;
    }
    if ("timezone" in body) {
      if (typeof body.timezone !== "string" || body.timezone.length > 80) return NextResponse.json({ error: "A valid IANA timezone is required." }, { status: 400 });
      try { new Intl.DateTimeFormat("en-US", { timeZone: body.timezone }); } catch {
        return NextResponse.json({ error: "A valid IANA timezone is required." }, { status: 400 });
      }
      update.timezone = body.timezone;
    }
    if ("reminder_cooldown_hours" in body) {
      const hours = body.reminder_cooldown_hours;
      if (!Number.isInteger(hours) || Number(hours) < 24 || Number(hours) > 168) {
        return NextResponse.json({ error: "Reminder cooldown must be between 24 and 168 hours." }, { status: 400 });
      }
      update.reminder_cooldown_hours = hours;
    }
    if (!Object.keys(update).length) return NextResponse.json({ error: "No supported preference changes were provided." }, { status: 400 });

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("customer_notification_preferences")
      .upsert({ user_id: user.id, ...update, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      .select("opportunity_alerts_enabled,monthly_summary_enabled,source_disconnect_alerts_enabled,quiet_hours_start,quiet_hours_end,timezone,reminder_cooldown_hours")
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, preferences: data, mandatoryNotices: ["billing_payment_failed","security_notice","first_report_ready"] }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("runaudit.notification_preferences_update_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Notification preferences could not be saved." }, { status: 503 });
  }
}
