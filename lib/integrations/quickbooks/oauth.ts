export const QUICKBOOKS_ACCOUNTING_SCOPE = "com.intuit.quickbooks.accounting";
export const QUICKBOOKS_AUTHORIZATION_ENDPOINT = "https://appcenter.intuit.com/connect/oauth2";
export const QUICKBOOKS_TOKEN_ENDPOINT = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";

export type QuickBooksTokenSet = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  access_token_expires_at: string;
  refresh_token_expires_at: string | null;
  refresh_token_hard_expires_at: string | null;
};

export function quickBooksEnvironment(): "sandbox" | "production" {
  return process.env.INTUIT_ENVIRONMENT === "production" ? "production" : "sandbox";
}

export function quickBooksApiBaseUrl(): string {
  return quickBooksEnvironment() === "production"
    ? "https://quickbooks.api.intuit.com"
    : "https://sandbox-quickbooks.api.intuit.com";
}

export function createQuickBooksAuthorizationUrl(state: string): string {
  const clientId = process.env.INTUIT_CLIENT_ID;
  const redirectUri = process.env.INTUIT_REDIRECT_URI;
  if (!clientId || !redirectUri) throw new Error("QuickBooks OAuth configuration is incomplete.");
  const url = new URL(QUICKBOOKS_AUTHORIZATION_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", QUICKBOOKS_ACCOUNTING_SCOPE);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

export function parseQuickBooksTokenResponse(
  value: unknown,
  now = Date.now(),
): QuickBooksTokenSet {
  if (!value || typeof value !== "object") throw new Error("QuickBooks returned an invalid token response.");
  const token = value as Record<string, unknown>;
  const access = token.access_token;
  const refresh = token.refresh_token;
  const expires = Number(token.expires_in);
  // Intuit refresh tokens have a rolling 100-day expiry. Prefer the provider's
  // explicit expiry when supplied; otherwise use a conservative 100-day window.
  const refreshExpires = Number(token.x_refresh_token_expires_in ?? 8640000);
  const hardExpires = Number(token.x_refresh_token_hard_expires_in);
  if (
    typeof access !== "string" || access.length < 10 ||
    typeof refresh !== "string" || refresh.length < 10 ||
    !Number.isFinite(expires) || expires <= 0
  ) {
    throw new Error("QuickBooks token response is missing required credentials or expiry.");
  }
  return {
    access_token: access,
    refresh_token: refresh,
    token_type: typeof token.token_type === "string" ? token.token_type : "bearer",
    access_token_expires_at: new Date(now + expires * 1000).toISOString(),
    refresh_token_expires_at: Number.isFinite(refreshExpires) && refreshExpires > 0
      ? new Date(now + refreshExpires * 1000).toISOString()
      : null,
    refresh_token_hard_expires_at: Number.isFinite(hardExpires) && hardExpires > 0
      ? new Date(now + hardExpires * 1000).toISOString()
      : null,
  };
}
