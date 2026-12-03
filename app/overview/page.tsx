import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Run Audit Executive Overview | 81-Second Commercial",
  description: "Watch the Run Audit executive overview with Chuck Miller narration, package pricing, full-suite savings, and a 14-day Enterprise Suite trial.",
  alternates: { canonical: "/overview" },
  openGraph: { type: "website", url: "https://runaudit.io/overview", siteName: "Run Audit", title: "Run Audit Executive Overview", description: "Secure workflows. Verified audit trails. Hear the Run Audit story in an 81-second executive overview." },
  twitter: { card: "summary_large_image", title: "Run Audit Executive Overview", description: "Run Audit with confidence. Secure workflows. Verified audit trails." }
};

const transcript = [
  "Automation without accountability is a liability.",
  "Run Audit puts you in command of every workflow your operation runs.",
  "Choose the level of operational control that fits your business.",
  "Start with Core Ops and Controls at two hundred forty-nine dollars per month. Four essential workflows designed to bring visibility, control, and accountability to your operation.",
  "Move up to Finance, Data and Governance at six hundred ninety-nine dollars per month, expanding your capabilities with powerful data intelligence, financial oversight, and governance controls.",
  "Or take command of everything with the Enterprise Suite, starting at one thousand one hundred ninety-nine dollars per month. All fifteen workflows. One integrated platform.",
  "And here's the advantage: purchasing the full suite individually would cost one thousand four hundred seventy-five dollars per month.",
  "With the Enterprise Suite, you save two hundred seventy-six dollars every month. That's three thousand three hundred twelve dollars a year — approximately nineteen percent less.",
  "Every workflow is designed to deliver measurable results, improve efficiency, and help prove your return on investment.",
  "Calculate your opportunity with the Run Audit ROI calculator.",
  "Start your fourteen-day free trial.",
  "Run Audit. Complete operational control. Measurable performance. Real accountability.",
  "Run your operation with authority."
];

export default function OverviewPage() {
  return (
    <main style={{ minHeight: "100vh", background: "#07111f", color: "#f4f0e6", padding: "0 5vw 64px", fontFamily: "Arial, Helvetica, sans-serif" }}>
      <header style={{ maxWidth: 1440, margin: "0 auto", minHeight: 92, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
        <a href="/" aria-label="Run Audit home" style={{ display: "inline-flex", alignItems: "center" }}>
          <img src="/runaudit-logo.webp" alt="Run Audit — Secure Workflows. Verified Audit Trails." style={{ width: 190, height: 76, objectFit: "contain" }} />
        </a>
        <nav style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
          <a href="/" style={{ color: "#e8dfcc", textDecoration: "none" }}>Home</a>
          <a href="/pricing" style={{ color: "#e8dfcc", textDecoration: "none" }}>Pricing</a>
          <a href="/roi-calculator" style={{ color: "#e8dfcc", textDecoration: "none" }}>ROI Calculator</a>
        </nav>
      </header>
      <section style={{ maxWidth: 1440, margin: "24px auto 0" }}>
        <p style={{ color: "#d8b56b", letterSpacing: "0.18em", fontWeight: 700, fontSize: 12, marginBottom: 14 }}>RUN AUDIT · EXECUTIVE OVERVIEW</p>
        <h1 style={{ fontSize: "clamp(34px, 5vw, 64px)", lineHeight: 1.04, letterSpacing: "-0.04em", maxWidth: 1000, margin: "0 0 18px" }}>Automation without accountability is a liability.</h1>
        <p style={{ color: "#c4d0df", fontSize: "clamp(16px, 2vw, 20px)", maxWidth: 850, lineHeight: 1.7, margin: "0 0 30px" }}>Meet the operational control platform built to bring visibility, governance, and measurable accountability to every workflow.</p>
        <div style={{ border: "1px solid #34475b", borderRadius: 18, overflow: "hidden", background: "#030913", boxShadow: "0 28px 90px #0008" }}>
          <video controls playsInline preload="metadata" poster="/runaudit-logo.webp" aria-label="Run Audit 81-second executive overview narrated by Chuck Miller" style={{ display: "block", width: "100%", height: "auto", aspectRatio: "16 / 9", background: "#030913" }}>
            <source src="/runaudit-chuck-miller-commercial.mp4" type="video/mp4" />
            Your browser does not support HTML video. Please use the transcript below.
          </video>
        </div>
        <p style={{ color: "#91a0b2", fontSize: 13, marginTop: 12 }}>81-second executive overview · Chuck Miller narration · Updated package pricing and Enterprise Suite savings</p>
      </section>
      <section style={{ maxWidth: 1440, margin: "48px auto 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18 }}>
        <article style={{ padding: 24, border: "1px solid #34475b", borderRadius: 14, background: "#101d2c" }}>
          <p style={{ color: "#d8b56b", fontSize: 12, letterSpacing: "0.14em", fontWeight: 700 }}>PACKAGE OPTIONS</p>
          <h2 style={{ margin: "8px 0", fontSize: 24 }}>Clear pricing. Measurable value.</h2>
          <p style={{ color: "#c4d0df", lineHeight: 1.65 }}>Core Ops and Controls at $249 per month. Finance, Data and Governance at $699 per month. The Full Enterprise Suite, with all fifteen workflows, starts at $1,199 per month.</p>
          <a href="/pricing" style={{ display: "inline-block", marginTop: 8, color: "#e6c77e", fontWeight: 700 }}>Explore package pricing</a>
        </article>
        <article style={{ padding: 24, border: "1px solid #34475b", borderRadius: 14, background: "#101d2c" }}>
          <p style={{ color: "#d8b56b", fontSize: 12, letterSpacing: "0.14em", fontWeight: 700 }}>FULL-SUITE SAVINGS</p>
          <h2 style={{ margin: "8px 0", fontSize: 24 }}>$276 every month</h2>
          <p style={{ color: "#c4d0df", lineHeight: 1.65 }}>The Enterprise Suite saves $3,312 per year compared with purchasing the full set of workflows individually — approximately nineteen percent less.</p>
          <a href="/roi-calculator" style={{ display: "inline-block", marginTop: 8, color: "#e6c77e", fontWeight: 700 }}>Calculate your opportunity</a>
        </article>
      </section>
      <section style={{ maxWidth: 1440, margin: "48px auto 0", padding: 28, borderTop: "1px solid #34475b" }}>
        <details>
          <summary style={{ cursor: "pointer", color: "#e6c77e", fontSize: 18, fontWeight: 700 }}>Read the full narration transcript</summary>
          <div style={{ maxWidth: 1000, color: "#d6dfe9", lineHeight: 1.8, paddingTop: 18 }}>
            {transcript.map((line, index) => <p key={index}>{line}</p>)}
          </div>
        </details>
        <p style={{ color: "#8291a3", fontSize: 12, lineHeight: 1.6, marginTop: 24 }}>Product overview. Visuals are illustrative and do not represent live customer data or imply certifications, customer results, or features not yet released.</p>
      </section>
      <footer style={{ maxWidth: 1440, margin: "38px auto 0", borderTop: "1px solid #34475b", paddingTop: 22, display: "flex", justifyContent: "space-between", gap: 18, flexWrap: "wrap", color: "#91a0b2", fontSize: 13 }}>
        <span>© {new Date().getFullYear()} Run Audit. All rights reserved.</span>
        <span>Secure workflows. Verified audit trails.</span>
      </footer>
    </main>
  );
}
