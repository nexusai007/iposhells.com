import { createHmac } from "node:crypto";

const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com",
  "yahoo.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com",
  "mail.com", "gmx.com", "yandex.com"
]);

export function normalizeBusinessDomain(input: string): string {
  const candidate = input.trim().toLowerCase().replace(/^https?:\\/\\//, "").replace(/^www\\./, "").split(/[/:?#]/, 1)[0].replace(/\\.$/, "");
  const ascii = new URL(`http://${candidate}`).hostname.toLowerCase();
  if (!ascii || ascii.length > 253 || !ascii.includes(".") || ascii.split(".").some(label => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) {
    throw new Error("Enter a valid company website domain.");
  }
  return ascii;
}

export function isPublicEmailDomain(domain: string): boolean {
  return PUBLIC_EMAIL_DOMAINS.has(domain.toLowerCase());
}

export function companyDomainFingerprint(domain: string, secret: string): string {
  if (!secret || secret.length < 32) throw new Error("Proof of Value identity protection is not configured.");
  return createHmac("sha256", secret).update(`runaudit-pov:v1:${domain}`).digest("hex");
}
