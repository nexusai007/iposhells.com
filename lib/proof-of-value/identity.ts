import { createHmac } from "node:crypto";

const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com",
  "yahoo.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com",
  "mail.com", "gmx.com", "yandex.com"
]);

export function normalizeBusinessDomain(input: string): string {
  const value = input.trim().toLowerCase();
  let hostname: string;
  try {
    hostname = new URL(value.includes("://") ? value : `https://${value}`).hostname.toLowerCase();
  } catch {
    throw new Error("Enter a valid company website domain.");
  }
  if (hostname.startsWith("www.")) hostname = hostname.slice(4);
  if (!hostname || hostname.length > 253 || !hostname.includes(".") ||
      hostname.split(".").some(label => !label || label.length > 63 ||
        !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) {
    throw new Error("Enter a valid company website domain.");
  }
  return hostname;
}

export function isPublicEmailDomain(domain: string): boolean {
  return PUBLIC_EMAIL_DOMAINS.has(domain.toLowerCase());
}

export function companyDomainFingerprint(domain: string, secret: string): string {
  if (!secret || secret.length < 32) throw new Error("Proof of Value identity protection is not configured.");
  return createHmac("sha256", secret).update(`runaudit-pov:v1:${domain}`).digest("hex");
}
