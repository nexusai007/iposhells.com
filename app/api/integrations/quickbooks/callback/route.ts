import { createHash, timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  QUICKBOOKS_TOKEN_ENDPOINT,
  parseQuickBooksTokenResponse,
  quickBooksEnvironment,
} from "@/lib/integrations/quickbooks/oauth";

export const runtime = "nodejs";
export const maxDuration = 60;

function safeEqual(a: string, b: string): boolean {
  const leftBuffer = Buffer.from(a);
  const rightBuffer = Buffer.from(b);
  if (leftBuffer.length !== rightBuffer.length) return false;
  const left = new Uint8Array(leftBuffer.length);
  const right = new Uint8Array(rightBuffer.length);
  left.set(leftBuffer);
  right.set(rightBuffer);
  return timingSafeEqual(left, right);
}

function returnToApp(request: Request, result: string) {
  const target = new URL("/workspace", process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin);
  target.searchParams.set("quickbooks", result);
  const response = NextResponse.redirect(target, 303);
  response.cookies.set("runaudit_qbo_oauth_state", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/integrations/quickbooks/callback", maxAge: 0 });
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const providerError = url.searchParams.get("error");
  if (providerError) return returnToApp(request, "authorization_denied");

  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const realmId = url.searchParams.get("realmId") || "";
  const cookieState = request.headers.get("cookie")?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("runaudit_qbo_oauth_state="))
    ?.slice("runaudit_qbo_oauth_state=".length) || "";

  if (!code || code.length > 512 || !state || !cookieState || !safeEqual(state, cookieState) || !/^[0-9]{1,30}$/.test(realmId)) {
    return returnToApp(request, "authorization_failed");
  }

  const admin = createSupabaseAdminClient();
  const stateHash = createHash("sha256").update(state).digest("hex");
  const { data: consumed, error: stateError } = await admin.rpc("consume_integration_oauth_state", {
    p_state_hash: stateHash,
  });
  if (stateError || !consumed || consumed.provider !== "quickbooks") {
    return returnToApp(request, "authorization_failed");
  }

  const clientId = process.env.INTUIT_CLIENT_ID;
  const clientSecret = process.env.INTUIT_CLIENT_SECRET;
  const redirectUri = process.env.INTUIT_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return returnToApp(request, "configuration_required");

  let tokenResponse: Response;
  try {
    tokenResponse = await fetch(QUICKBOOKS_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "x-include-refresh-token-hard-expires-in": "true",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
      cache: "no-store",
    });
  } catch {
    return returnToApp(request, "token_exchange_failed");
  }
  if (!tokenResponse.ok) return returnToApp(request, "token_exchange_failed");

  let tokens;
  try {
    tokens = parseQuickBooksTokenResponse(await tokenResponse.json());
  } catch {
    return returnToApp(request, "token_exchange_failed");
  }

  const secretPayload = JSON.stringify({
    ...tokens,
    realm_id: realmId,
    environment: quickBooksEnvironment(),
  });
  const { data: secretRef, error: vaultError } = await admin.rpc("store_integration_credential", {
    p_secret: secretPayload,
    p_name: `runaudit-qbo-${realmId}-${stateHash.slice(0, 16)}`,
    p_description: "RunAudit QuickBooks OAuth credentials. Access restricted to server service role.",
  });
  if (vaultError || !secretRef) return returnToApp(request, "secure_storage_failed");

  const { data: existing } = await admin.from("integration_connections")
    .select("id,credential_secret_ref")
    .eq("user_id", consumed.user_id)
    .eq("provider", "quickbooks")
    .eq("external_account_id", realmId)
    .maybeSingle();

  const { data: connection, error: connectionError } = await admin.from("integration_connections")
    .upsert({
      user_id: consumed.user_id,
      provider: "quickbooks",
      external_account_id: realmId,
      display_name: "QuickBooks Online",
      status: "connected",
      granted_scopes: ["com.intuit.quickbooks.accounting"],
      credential_secret_ref: secretRef,
      access_token_expires_at: tokens.access_token_expires_at,
      refresh_token_expires_at: tokens.refresh_token_expires_at,
      refresh_token_hard_expires_at: tokens.refresh_token_hard_expires_at,
      cursor: { environment: quickBooksEnvironment() },
      last_error: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,provider,external_account_id" })
    .select("id")
    .single();

  if (connectionError || !connection) {
    await admin.rpc("delete_integration_credential", { p_secret_id: secretRef });
    return returnToApp(request, "connection_save_failed");
  }

  if (existing?.credential_secret_ref && existing.credential_secret_ref !== secretRef) {
    await admin.rpc("delete_integration_credential", { p_secret_id: existing.credential_secret_ref });
  }

  const { error: jobError } = await admin.from("integration_sync_jobs").insert({
    user_id: consumed.user_id,
    connection_id: connection.id,
    job_type: "quickbooks_initial_sync",
    idempotency_key: `qbo-initial-${realmId}-${stateHash.slice(0, 16)}`,
    payload: { realm_id: realmId, environment: quickBooksEnvironment() },
  });
  if (jobError) {
    await admin.from("integration_connections").update({
      status: "error",
      last_error: "Initial synchronization could not be queued.",
      updated_at: new Date().toISOString(),
    }).eq("id", connection.id).eq("user_id", consumed.user_id);
    return returnToApp(request, "sync_queue_failed");
  }

  // Best-effort immediate execution keeps onboarding responsive. The durable queue
  // remains the source of truth; the scheduled worker recovers missed/failed triggers.
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const workerUrl = new URL("/api/cron/integrations", process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin);
    after(async () => {
      try {
        await fetch(workerUrl, {
          headers: { Authorization: `Bearer ${cronSecret}` },
          cache: "no-store",
        });
      } catch {
        // The queued job remains durable and can be picked up by the next scheduler run.
      }
    });
  }

  return returnToApp(request, "connected");
}
