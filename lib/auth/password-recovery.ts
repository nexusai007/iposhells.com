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

/**
 * Resolve callback destinations without ever falling back to the marketing
 * homepage. A failed recovery exchange must remain in the recovery journey.
 */
export function passwordRecoveryCallbackDestination(next: string, exchangeSucceeded: boolean): string {
  if (exchangeSucceeded) return next;
  return next === "/auth/reset-password"
    ? "/auth/forgot-password?error=reset_link_invalid"
    : "/auth/login?error=confirmation";
}
