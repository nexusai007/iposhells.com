const plans = [
  { name: "Core Ops & Controls", monthly: 249, annual: 2490 },
  { name: "Finance, Data & Governance", monthly: 699, annual: 6990 },
  { name: "Enterprise Suite", monthly: 1199, annual: 11990 }
];

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export const metadata = {
  title: "Run Audit Workflow Pricing | Transparent USD Pricing",
  description: "Explore Run Audit workflow pricing in USD per workflow, per month, and compare options for operational efficiency and accountable automation.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    type: "website",
    url: "https://runaudit.io/pricing",
    siteName: "Run Audit",
    title: "Run Audit Workflow Pricing",
    description: "Compare transparent workflow pricing in USD per workflow, per month."
  },
  twitter: {
    card: "summary",
    title: "Run Audit Workflow Pricing",
    description: "Compare transparent workflow pricing in USD."
  }
};

export default function PricingPage() {
  return <main className="tool-page"><header className="tool-header"><a className="brand" href="/"><img src="/run-logo.jpg" alt="Run Audit logo" width="44" height="44"/><span>Run Audit</span></a><nav><a href="/roi-calculator">ROI calculator</a><a href="/overview">Overview</a></nav></header><section className="tool-intro"><p className="eyebrow">TRANSPARENT WORKFLOW PRICING</p><h1>Choose the workflows your operation needs.</h1><p>Published package prices are in USD. Choose the plan that matches your priorities. Billing is available monthly or annually at the published price.</p></section><section className="price-grid">{plans.map((plan)=><article className="price-card" key={plan.name}><h2>{plan.name}</h2><p><strong>{money(plan.monthly)}</strong><span> / month</span></p><p><strong>{money(plan.annual)}</strong><span> / year · 2 months free</span></p></article>)}</section><section className="pricing-note"><h2>Explore your opportunity</h2><p>All prices are shown in USD. Contact the Run Audit team to discuss plan fit, implementation scope, and commercial terms.</p><a className="button button-primary" href="/roi-calculator">Calculate your opportunity</a></section><footer className="site-footer"><a className="brand footer-brand" href="/"><img src="/run-logo.jpg" alt="" width="38" height="38"/><span>Run Audit</span></a><p>Workflow audits and governed automation.</p><small>© {new Date().getFullYear()} Run Audit. All rights reserved.</small></footer></main>;
}
