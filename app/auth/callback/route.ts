import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth/safe-next";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const isPasswordRecovery = next === "/auth/reset-password";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const response = NextResponse.redirect(new URL(next, url.origin));
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
  }

  // Never send a failed password-recovery link to the marketing homepage.
  // Keep the customer on the recovery path with a clear way to request a new link.
  const fallback = isPasswordRecovery
    ? "/auth/forgot-password?error=reset_link_invalid"
    : "/auth/login?error=confirmation";
  const response = NextResponse.redirect(new URL(fallback, url.origin));
  response.headers.set("Cache-Control", "no-store");
  return response;
}
