import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to disconnect QuickBooks." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const connectionId = String(form?.get("connection_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(connectionId)) {
    return NextResponse.json({ error: "Invalid QuickBooks connection." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: connection, error } = await admin.from("integration_connections")
    .select("id,credential_secret_ref")
    .eq("id", connectionId)
    .eq("user_id", user.id)
    .eq("provider", "quickbooks")
    .maybeSingle();
  if (error || !connection) {
    return NextResponse.json({ error: "QuickBooks connection was not found." }, { status: 404 });
  }

  const secretRef = connection.credential_secret_ref;
  if (secretRef) {
    const { data: secret, error: secretError } = await admin.rpc("read_integration_credential", {
      p_secret_id: secretRef,
    });
    if (secretError || typeof secret !== "string") {
      return NextResponse.json({ error: "Secure QuickBooks credentials could not be retrieved; no local changes were made." }, { status: 503 });
    }

    let refreshToken = "";
    try {
      const stored = JSON.parse(secret) as Record<string, unknown>;
      refreshToken = typeof stored.refresh_token === "string" ? stored.refresh_token : "";
    } catch {
      return NextResponse.json({ error: "Stored QuickBooks credentials are invalid; no local changes were made." }, { status: 503 });
    }
    const clientId = process.env.INTUIT_CLIENT_ID;
    const clientSecret = process.env.INTUIT_CLIENT_SECRET;
    if (!refreshToken || !clientId || !clientSecret) {
      return NextResponse.json({ error: "QuickBooks revocation is not configured; no local changes were made." }, { status: 503 });
    }

    let revoke: Response;
    try {
      revoke = await fetch("https://developer.api.intuit.com/v2/oauth2/tokens/revoke", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        },
        body: JSON.stringify({ token: refreshToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      return NextResponse.json({ error: "QuickBooks could not be reached; no local changes were made." }, { status: 502 });
    }

    if (!revoke.ok) {
      let responseError = "";
      try {
        const body = await revoke.json() as Record<string, unknown>;
        responseError = typeof body.error === "string" ? body.error : "";
      } catch { /* response body intentionally not logged or returned */ }
      if (!(revoke.status === 400 && responseError === "invalid_grant")) {
        return NextResponse.json({ error: "QuickBooks did not confirm token revocation; no local changes were made." }, { status: 502 });
      }
    }

    const { error: deleteError } = await admin.rpc("delete_integration_credential", {
      p_secret_id: secretRef,
    });
    if (deleteError) {
      // Revocation has already succeeded. Disable the connection even if Vault cleanup
      // needs a later administrative retry; never leave a revoked connection active.
      await admin.from("integration_connections").update({
        status: "error",
        credential_secret_ref: secretRef,
        credential_refresh_locked_at: null,
        credential_refresh_lock_token: null,
        last_error: "Provider access was revoked; secure vault cleanup requires retry.",
        updated_at: new Date().toISOString(),
      }).eq("id", connectionId).eq("user_id", user.id);
      return NextResponse.json({ error: "QuickBooks access was revoked; secure credential cleanup requires retry." }, { status: 500 });
    }
  }

  const { error: updateError } = await admin.from("integration_connections").update({
    status: "disabled",
    credential_secret_ref: null,
    credential_refresh_locked_at: null,
    credential_refresh_lock_token: null,
    last_error: null,
    updated_at: new Date().toISOString(),
  }).eq("id", connectionId).eq("user_id", user.id);
  if (updateError) return NextResponse.json({ error: "QuickBooks was revoked, but connection status could not be updated." }, { status: 500 });

  await admin.from("automation_events").insert({
    user_id: user.id,
    event_type: "integration.quickbooks.disconnected",
    payload: { connection_id: connectionId },
  });

  const target = new URL("/dashboard?quickbooks=disconnected", process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin);
  return NextResponse.redirect(target, 303);
}
