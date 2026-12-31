import { NextResponse } from "next/server";
import { isPasswordCompromised } from "@/lib/auth/pwned-passwords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const password = (body as { password?: unknown } | null)?.password;
  if (typeof password !== "string" || password.length < 10 || password.length > 1024) {
    return NextResponse.json({ error: "Password does not meet the minimum length requirements." }, { status: 400 });
  }
  try {
    const compromised = await isPasswordCompromised(password);
    return NextResponse.json({ compromised }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Fail closed: do not create or update an account when breach screening cannot complete.
    return NextResponse.json({ error: "Password security screening is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
