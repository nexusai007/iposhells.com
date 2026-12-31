import { createHash } from "node:crypto";

export async function isPasswordCompromised(
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const digest = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = digest.slice(0, 5);
  const suffix = digest.slice(5);
  const response = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
    method: "GET",
    cache: "no-store",
    headers: {
      "Add-Padding": "true",
      "User-Agent": "RunAudit password security screening",
    },
  });
  if (!response.ok) {
    throw new Error("Password breach screening is temporarily unavailable.");
  }
  const entries = (await response.text()).split(/\r?\n/);
  return entries.some((entry) => {
    const [candidate, rawCount] = entry.trim().split(":");
    return candidate?.toUpperCase() === suffix && Number(rawCount) > 0;
  });
}
