const SAFE_ORIGIN = "https://runaudit.invalid";

/** Accept only same-origin relative destinations after URL parser normalization. */
export function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return "/dashboard";
  }

  try {
    const parsed = new URL(value, SAFE_ORIGIN);
    if (parsed.origin !== SAFE_ORIGIN) return "/dashboard";
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return "/dashboard";
  }
}
