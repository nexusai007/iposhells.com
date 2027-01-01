import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth/safe-next";
import { passwordRecoveryCallbackDestination } from "@/lib/auth/password-recovery";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const destination = passwordRecoveryCallbackDestination(next, true);
      const response = NextResponse.redirect(new URL(destination, url.origin));
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
  }

  // Never send a failed password-recovery link to the marketing homepage.
  // Keep the customer on the recovery path with a clear way to request a new link.
  const fallback = passwordRecoveryCallbackDestination(next, false);
  const response = NextResponse.redirect(new URL(fallback, url.origin));
  response.headers.set("Cache-Control", "no-store");
  return response;
}
