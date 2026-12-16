export type QuickBooksEnvironment = "sandbox" | "production";

export type QuickBooksConfiguration = {
  configured: boolean;
  environment: QuickBooksEnvironment;
  missing: string[];
};

export function getQuickBooksConfiguration(
  env: Record<string, string | undefined>,
  deploymentEnvironment = "production"
): QuickBooksConfiguration {
  const environment: QuickBooksEnvironment = env.INTUIT_ENVIRONMENT === "production" ? "production" : "sandbox";
  const required = [
    "INTUIT_CLIENT_ID",
    "INTUIT_CLIENT_SECRET",
    "INTUIT_REDIRECT_URI",
    "INTUIT_WEBHOOK_VERIFIER_TOKEN"
  ];
  const missing = required.filter((key) => !env[key]);
  if (deploymentEnvironment === "production" && environment !== "production") {
    missing.push("INTUIT_ENVIRONMENT=production");
  }
  return { configured: missing.length === 0, environment, missing };
}
