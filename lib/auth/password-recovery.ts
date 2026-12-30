const CANONICAL_SITE_ORIGIN = "https://runaudit.io";

/**
 * Recovery emails must always return to the canonical customer domain and
 * the dedicated password-reset screen, never a Vercel preview or homepage.
 */
export function passwordRecoveryRedirectUrl(): string {
  const callback = new URL("/auth/callback", CANONICAL_SITE_ORIGIN);
  callback.searchParams.set("next", "/auth/reset-password");
  return callback.toString();
}
