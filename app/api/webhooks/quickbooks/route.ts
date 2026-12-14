import { createHash } from "node:crypto";
import { after, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  parseQuickBooksWebhookEvents,
  verifyIntuitWebhookSignature,
} from "@/lib/integrations/quickbooks/webhooks";

export const runtime = "nodejs";
export const maxDuration = 10;

export async function POST(request: Request) {
  const verifier = process.env.INTUIT_WEBHOOK_VERIFIER_TOKEN;
  const signature = request.headers.get("intuit-signature") || "";
  if (!verifier) return NextResponse.json({ error: "Webhook verifier is not configured." }, { status: 503 });

  const rawBody = await request.text();
  if (rawBody.length > 2_000_000) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  if (!verifyIntuitWebhookSignature(rawBody, signature, verifier)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: unknown;
  try { payload = JSON.parse(rawBody); } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  const events = parseQuickBooksWebhookEvents(payload);
  if (!events.length) return NextResponse.json({ accepted: true, queued: 0 });

  const admin = createSupabaseAdminClient();
  const realms = [...new Set(events.map((event) => event.realmId))];
  const { data: connections, error } = await admin.from("integration_connections")
    .select("id,user_id,external_account_id")
    .eq("provider", "quickbooks")
    .eq("status", "connected")
    .in("external_account_id", realms);
  if (error) return NextResponse.json({ error: "Unable to locate authorized QuickBooks connections." }, { status: 500 });

  const byRealm = new Map((connections || []).map((connection) => [connection.external_account_id, connection]));
  const jobs = events.flatMap((event) => {
    const connection = byRealm.get(event.realmId);
    if (!connection) return [];
    const eventIdentity = event.eventId || createHash("sha256").update(JSON.stringify(event)).digest("hex");
    return [{
      user_id: connection.user_id,
      connection_id: connection.id,
      job_type: "quickbooks_incremental_sync",
      idempotency_key: `qbo-webhook-${eventIdentity}`.slice(0, 180),
      payload: {
        realm_id: event.realmId,
        trigger: "intuit_webhook",
        event_time: event.time,
        changed_entities: event.entities.map((entity) => ({
          name: entity.name,
          id: entity.id,
          operation: entity.operation,
          last_updated: entity.lastUpdated,
        })),
      },
    }];
  });
  if (jobs.length) {
    const { error: queueError } = await admin.from("integration_sync_jobs").upsert(jobs, {
      onConflict: "connection_id,idempotency_key",
      ignoreDuplicates: true,
    });
    if (queueError) return NextResponse.json({ error: "Unable to enqueue QuickBooks change processing." }, { status: 500 });
  }
  const queued = jobs.length;

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && queued > 0) {
    const workerUrl = new URL("/api/cron/integrations", process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin);
    after(async () => {
      try {
        await fetch(workerUrl, {
          headers: { Authorization: `Bearer ${cronSecret}` },
          cache: "no-store",
        });
      } catch {
        // Jobs remain durable and are recovered by the configured scheduler.
      }
    });
  }

  return NextResponse.json({ accepted: true, queued });
}
