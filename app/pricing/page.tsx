import type { Metadata } from "next";

const workflows: [string, number][] = [
  ["Autonomous Outbound Engine",149],["Account-Based Outreach Pipeline",129],["Lead Enrichment & Scoring",79],["Market Signal Monitoring",99],["Account Intelligence Pipeline",109],["Competitive Landscape Tracker",89],["Ticket Triage & Routing",69],["SLA Monitoring & Alerts",59],["Operational Status Broadcasting",49],["Data Validation & Cleansing",79],["Multi-System Sync",119],["Analytics Feed Preparation",89],["Audit Log Aggregation",99],["Policy Violation Detection",119],["Compliance Report Generation",139]
];

const plans = [
  { name: "Core Ops & Controls", audience: "Entry · Fast operational visibility", monthly: 249, annual: "$2,490", description: "Four essential workflows for operational status, service-level visibility, routing, and audit records.", workflows: ["Operational Status Broadcasting", "SLA Monitoring & Alerts", "Ticket Triage & Routing", "Audit Log Aggregation"] },
  { name: "Finance, Data & Governance", audience: "Most popular · Finance and compliance", monthly: 699, annual: "$6,990", description: "Everything in Core Ops & Controls, plus data quality, analytics preparation, system synchronization, policy detection, and compliance reporting.", workflows: ["Everything in Core Ops & Controls", "Data Validation & Cleansing", "Analytics Feed Preparation", "Multi-System Sync", "Policy Violation Detection", "Compliance Report Generation"] },
  { name: "Full Enterprise Suite", audience: "High-impact · All fifteen workflows", monthly: 1199, annual: "$11,990", description: "All fifteen workflows in one integrated platform for multi-department executive rollouts.", workflows: ["All nine Finance, Data & Governance workflows", "Lead Enrichment & Scoring", "Competitive Landscape Tracker", "Market Signal Monitoring", "Account Intelligence Pipeline", "Account-Based Outreach Pipeline", "Autonomous Outbound Engine"] }
];

export const metadata: Metadata = {
  title: "Run Audit Pricing | Three Executive Packages",
  description: "Compare Run Audit packages: Core Ops & Controls at $249/month, Finance, Data & Governance at $699/month, and the Full Enterprise Suite at $1,199/month.",
  alternates: { canonical: "/pricing" },
  openGraph: { type: "website", url: "https://runaudit.io/pricing", siteName: "Run Audit", title: "Run Audit Package Pricing", description: "Three clear packages, fifteen workflows, and transparent monthly and annual pricing." },
  twitter: { card: "summary", title: "Run Audit Package Pricing", description: "Compare Run Audit packages and transparent USD pricing." }
};

const cardStyle = { padding: 26, border: "1px solid #e7e0d2", borderRadius: 14, background: "#fff", boxShadow: "0 12px 32px #101a2408" } as const;

export default function PricingPage() {
  return (
    <main className="tool-page" style={{ background: "#f8f7f2" }}>
      <header className="tool-header" style={{ background: "#101a24", borderBottom: "1px solid #263746" }}>
        <a className="brand" href="/" aria-label="Run Audit home"><img src="/runaudit-logo.webp" alt="Run Audit logo" width="150" height="64" style={{ width: 150, height: 64 }} /></a>
        <nav><a href="/overview" style={{ color: "#f2ead7" }}>Overview</a><a href="/roi-calculator" style={{ color: "#f2ead7" }}>ROI Calculator</a></nav>
      </header>
      <section className="tool-intro" style={{ maxWidth: 1100 }}>
        <p className="eyebrow">TRANSPARENT PACKAGE PRICING · USD</p>
        <h1>Choose the level of operational control that fits your business.</h1>
        <p>Three executive-ready packages cover fifteen focused workflows. Choose monthly billing or save two months with annual billing.</p>
      </section>
      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "16px 24px 32px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 16 }}>
        {plans.map((plan, index) => (
          <article key={plan.name} style={{ ...cardStyle, borderColor: index === 2 ? "#c9a34a" : "#e7e0d2", borderWidth: index === 2 ? 2 : 1 }}>
            <p style={{ color: "#087c55", fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", margin: "0 0 10px" }}>{plan.audience.toUpperCase()}</p>
            <h2 style={{ color: "#101a24", fontSize: 22, minHeight: 56, margin: "0 0 12px" }}>{plan.name}</h2>
            <p style={{ color: "#a77d28", fontSize: 38, fontWeight: 800, margin: "0 0 2px" }}><span>{String.fromCharCode(36)}{plan.monthly.toLocaleString("en-US")}</span><span style={{ color: "#667085", fontSize: 14, fontWeight: 500 }}> / month</span></p>
            <p style={{ color: "#087c55", fontWeight: 700, margin: "0 0 16px" }}>{plan.annual} billed annually · 2 months free</p>
            <p style={{ color: "#536176", minHeight: 78, lineHeight: 1.6 }}>{plan.description}</p>
            <h3 style={{ color: "#101a24", fontSize: 14, margin: "22px 0 8px" }}>Included workflows</h3>
            <ul style={{ color: "#435168", paddingLeft: 20, lineHeight: 1.8, fontSize: 14 }}>{plan.workflows.map(item => <li key={item}>{item}</li>)}</ul>
            {index === 2 ? <p style={{ color: "#667085", fontSize: 12, lineHeight: 1.6, marginTop: 16 }}>Annual Enterprise billing is available through ACH or invoice.</p> : null}
            <a href="/roi-calculator" className="button button-primary" style={{ width: "100%", marginTop: 18, background: index === 2 ? "#c9a34a" : "#087c55", color: index === 2 ? "#101a24" : "#fff" }}>Calculate your opportunity</a>
          </article>
        ))}
        <article style={{ ...cardStyle, background: "#101a24", color: "#fff", borderColor: "#263746" }}>
          <p style={{ color: "#d8b56b", fontSize: 11, fontWeight: 800, letterSpacing: "0.14em" }}>TAILORED ENTERPRISE</p>
          <h2 style={{ fontSize: 22, margin: "8px 0 12px", color: "#fff" }}>Custom Enterprise</h2>
          <p style={{ color: "#d6dce3", fontSize: 34, fontWeight: 800, margin: "0 0 12px" }}>Custom quote</p>
          <p style={{ color: "#c4d0df", lineHeight: 1.7 }}>Multi-department rollouts, custom workflow combinations, higher-volume terms, and guided implementation scoped around your operating requirements.</p>
          <a href="/roi-calculator" className="button button-light" style={{ width: "100%", marginTop: 18 }}>Scope your opportunity</a>
        </article>
      </section>
      <section style={{ maxWidth: 1190, margin: "0 auto 28px", padding: "28px 24px" }}>
        <div style={{ background: "#101a24", borderRadius: 14, padding: 28, color: "#fff", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 22, alignItems: "center" }}>
          <div><p style={{ color: "#d8b56b", fontSize: 11, fontWeight: 800, letterSpacing: "0.14em" }}>FULL-SUITE SAVINGS</p><h2 style={{ fontSize: 32, margin: "6px 0", color: "#fff" }}>$276 every month</h2><p style={{ color: "#c4d0df", margin: 0 }}>That is $3,312 per year — approximately nineteen percent less than buying the full set of workflows individually.</p></div>
          <div><p style={{ color: "#d8b56b", fontWeight: 800, fontSize: 34, margin: 0 }}>15 workflows</p><p style={{ color: "#c4d0df", margin: "4px 0 0" }}>One integrated Enterprise Suite, starting at $1,199 per month.</p></div>
        </div>
      </section>
      <section style={{ maxWidth: 1190, margin: "0 auto", padding: "12px 24px 36px" }}>
        <article style={{ ...cardStyle, background: "#fffdf8" }}>
          <p className="eyebrow">14-DAY ENTERPRISE SUITE TRIAL</p>
          <h2 style={{ color: "#101a24", fontSize: 26, margin: "0 0 10px" }}>Experience the full platform before you commit.</h2>
          <p style={{ color: "#435168", lineHeight: 1.7, margin: 0 }}>A valid payment method is required to start the 14-day free trial. Unless canceled before the trial ends, the subscription automatically converts on day fifteen to the Full Enterprise Suite at $1,199 USD per month. The charge is not made during the trial. Review the renewal date and cancellation terms before confirming.</p>
        </article>
      </section>
      <section style={{ maxWidth: 1190, margin: "0 auto", padding: "10px 24px 70px" }}>
        <div style={{ marginBottom: 24 }}><p className="eyebrow">OPTIONAL WORKFLOW ADD-ONS</p><h2 style={{ color: "#101a24", fontSize: 28, margin: "0 0 8px" }}>Published individual workflow rates</h2><p style={{ color: "#667085", margin: 0 }}>USD per workflow, per month. These rates remain available for eligible add-ons and custom combinations.</p></div>
        <div className="price-grid">{workflows.map(([name, price]) => <article className="price-card" key={name}><h3>{name}</h3><p><strong>{String.fromCharCode(36)}{price}</strong><span> / workflow / month</span></p></article>)}</div>
      </section>
      <footer className="site-footer" style={{ background: "#101a24", borderTop: "1px solid #263746" }}>
        <a className="brand footer-brand" href="/"><img src="/runaudit-logo.webp" alt="Run Audit" width="140" height="60" style={{ width: 140, height: 60 }} /></a>
        <p>Secure workflows. Verified audit trails.</p>
        <small>© {new Date().getFullYear()} Run Audit. All rights reserved.</small>
      </footer>
    </main>
  );
}
