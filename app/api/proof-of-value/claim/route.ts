import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { companyDomainFingerprint, isPublicEmailDomain, normalizeBusinessDomain } from "@/lib/proof-of-value/identity";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Create an account and verify your business email first." }, { status: 401 });
    if (!user.email || !user.email_confirmed_at) return NextResponse.json({ error: "Verify your email address before requesting a sample." }, { status: 403 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body.companyName !== "string" || typeof body.companyDomain !== "string") {
      return NextResponse.json({ error: "Enter your company name and website domain." }, { status: 400 });
    }
    const companyName = body.companyName.trim().replace(/\\s+/g, " ");
    if (companyName.length < 2 || companyName.length > 160) return NextResponse.json({ error: "Company name must be between 2 and 160 characters." }, { status: 400 });

    const domain = normalizeBusinessDomain(body.companyDomain);
    const emailDomain = user.email.split("@").pop()?.toLowerCase() || "";
    if (isPublicEmailDomain(emailDomain)) {
      return NextResponse.json({ error: "A public email address cannot verify company ownership. Sign up with your company email address to claim the sample." }, { status: 403 });
    }
    if (domain !== emailDomain) {
      return NextResponse.json({ error: "Your verified business email domain must match the company website domain for this one-time offer." }, { status: 403 });
    }

    const secret = process.env.RUNAUDIT_POV_IDENTITY_SECRET;
    if (!secret) return NextResponse.json({ error: "The sample eligibility service is not configured yet." }, { status: 503 });
    const fingerprint = companyDomainFingerprint(domain, secret);
    const admin = createSupabaseAdminClient();
    const { data: existing, error: lookupError } = await admin.from("proof_of_value_claims")
      .select("id,status").eq("company_domain_fingerprint", fingerprint).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return NextResponse.json({ error: "This company has already claimed its one-time RunAudit sample.", status: "already_claimed" }, { status: 409 });

    const { data: claim, error: insertError } = await admin.from("proof_of_value_claims").insert({
      user_id: user.id,
      company_name: companyName,
      company_domain: domain,
      company_domain_fingerprint: fingerprint,
      identity_key_version: 1,
      status: "reserved",
      verification_method: "verified_business_email"
    }).select("id,status,expires_at").single();

    if (insertError?.code === "23505") return NextResponse.json({ error: "This company has already claimed its one-time RunAudit sample.", status: "already_claimed" }, { status: 409 });
    if (insertError || !claim) throw insertError || new Error("Unable to reserve the company sample.");
    return NextResponse.json({ ok: true, claimId: claim.id, status: claim.status, expiresAt: claim.expires_at });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/valid company website domain/.test(message)) return NextResponse.json({ error: message }, { status: 400 });
    console.error("Proof of Value eligibility error", message);
    return NextResponse.json({ error: "We could not verify sample eligibility. Please retry." }, { status: 500 });
  }
}
