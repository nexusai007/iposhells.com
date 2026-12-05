import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Improve Workforce Efficiency | Run Audit",
  description: "Improve workforce efficiency by reducing repetitive tasks, clarifying handoffs, and assessing governed workflow automation opportunities with Run Audit.",
  alternates: { canonical: "/workforce-efficiency" },
  openGraph: { type: "website", url: "https://runaudit.io/workforce-efficiency", siteName: "Run Audit", title: "Improve Workforce Efficiency | Run Audit", description: "Find process friction and prioritize measurable workflow improvements." },
  twitter: { card: "summary", title: "Improve Workforce Efficiency | Run Audit", description: "Assess repetitive work and improve operational workflows." }
};

const opportunities = [
  ["Reduce avoidable repetition", "Identify tasks that require people to repeatedly copy, classify, reconcile, or reformat the same information."],
  ["Improve handoffs", "Clarify ownership, routing rules, escalation paths, and status visibility between teams."],
  ["Support better decisions", "Prepare consistent information so employees can spend less time assembling data and more time applying judgment."],
  ["Preserve oversight", "Build in role-based access, review points, exception handling, and traceable activity where the process requires them."]
];

export default function WorkforceEfficiencyPage() {
  return (
    <main>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Run Audit home"><img src="/runaudit-logo.webp" alt="Run Audit" width="180" height="72" /></a>
        <nav aria-label="Main navigation"><a href="/about-us">About Us</a><a href="/overview">Overview</a><a href="/roi-calculator">ROI Calculator</a><a href="/pricing">Pricing</a><a className="nav-cta" href="/roi-calculator">Estimate ROI</a></nav>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">WORKFORCE EFFICIENCY · OPERATIONAL IMPROVEMENT</p>
          <h1>Improve Workforce Efficiency Without Losing Operational Control.</h1>
          <p className="hero-lede">Help teams spend less time coordinating repetitive work and more time on tasks that need expertise, judgment, and customer attention. Start by understanding the process, not by assuming people are the problem.</p>
          <div className="hero-actions"><a className="button button-primary" href="/roi-calculator">Estimate the Opportunity</a><a className="button button-secondary" href="/overview">See How Run Audit Works</a></div>
          <p className="hero-note">A practical approach to capacity, process quality, and accountable automation.</p>
        </div>
        <div className="hero-panel">
          <div className="panel-top"><span className="status-dot" /> WORKFORCE EFFICIENCY REVIEW</div>
          <div className="panel-title">Improve the way work flows</div>
          {opportunities.map(([title,description],index) => <div className="process-step" key={title}><span>0{index+1}</span><div><b>{title}</b><small>{description}</small></div></div>)}
          <div className="panel-foot">Better workflows support people; they do not replace sound management.</div>
        </div>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">WORK THAT DESERVES A CLOSER LOOK</p><h2>Make bottlenecks easier to see and improve.</h2><p>Workforce efficiency is about removing unnecessary friction while protecting quality, accountability, and the human expertise your operation depends on.</p></div>
        <div className="three-grid">{opportunities.map(([title,description]) => <article className="info-card" key={title}><h3>{title}</h3><p>{description}</p></article>)}</div>
      </section>
      <section className="section section-dark">
        <div className="section-heading"><p className="eyebrow">COMMON WORKFLOW EXAMPLES</p><h2>Improve the systems around the work.</h2><p>Examples of recurring activities that may benefit from a structured workflow review.</p></div>
        <div className="workflow-grid"><article className="workflow-card"><span>OPERATIONS</span><h3>Ticket triage and routing</h3><p>Classify requests, prioritize queues, and route work with clearer ownership.</p></article><article className="workflow-card"><span>FINANCE</span><h3>Document and report preparation</h3><p>Collect source information and prepare consistent materials for human review.</p></article><article className="workflow-card"><span>DATA</span><h3>Validation and synchronization</h3><p>Check data quality and reduce repeated updates between business systems.</p></article><article className="workflow-card"><span>SALES</span><h3>Lead and account research</h3><p>Organize prospect information so teams can focus on relevant follow-up.</p></article><article className="workflow-card"><span>GOVERNANCE</span><h3>Policy and exception review</h3><p>Flag items for review and maintain clear records of workflow activity.</p></article><article className="workflow-card"><span>REPORTING</span><h3>Recurring status updates</h3><p>Prepare routine operational updates from defined sources and rules.</p></article></div>
      </section>
      <section className="section governance">
        <div className="governance-copy"><p className="eyebrow">MEASURE WHAT MATTERS</p><h2>Efficiency should be visible in the outcomes.</h2><p>Set a baseline before changing a process. Track cycle time, rework, service levels, employee effort, and exception rates so leaders can see whether a workflow change is genuinely helping.</p><div className="hero-actions"><a className="button button-primary" href="/roi-calculator">Calculate Potential Value</a></div></div>
        <ul className="governance-list"><li><b>Time and capacity</b><span>Measure effort spent on the selected process.</span></li><li><b>Quality and rework</b><span>Monitor errors, corrections, and repeat handling.</span></li><li><b>Service performance</b><span>Track response times and completion rates.</span></li><li><b>Governance</b><span>Review access, approvals, and exception records.</span></li></ul>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">FREQUENTLY ASKED QUESTIONS</p><h2>Workforce efficiency, explained</h2></div>
        <div className="pricing-faq"><div><h3>What is workforce efficiency?</h3><p>It is the ability to use employee time, skills, and operational resources effectively while maintaining the quality and service standards the organization needs.</p></div><div><h3>How does automation help?</h3><p>Well-designed automation can reduce repetitive handling, coordinate routine steps, and make information easier to access. Suitability depends on the process, data, controls, and employee adoption.</p></div><div><h3>How do we know whether it worked?</h3><p>Compare a measured baseline with results after implementation. Include quality, cycle time, exception rates, and employee experience—not just estimated hours saved.</p></div></div>
      </section>
      <section className="contact-section"><p className="eyebrow">BUILD A MORE EFFECTIVE OPERATION</p><h2>Start with the work. Measure the improvement.</h2><p>Use your own assumptions to estimate the opportunity, then explore the Run Audit overview and packages.</p><div className="hero-actions" style={{justifyContent:"center"}}><a className="button button-light" href="/roi-calculator">Open the ROI Calculator</a><a className="button button-secondary" href="/pricing">View Pricing</a></div></section>
      <footer className="site-footer"><a className="brand footer-brand" href="/"><img src="/runaudit-logo.webp" alt="Run Audit" width="150" height="64" /></a><p>Workflow audits and governed automation.</p><nav aria-label="Footer navigation"><a href="/">Home</a> · <a href="/reduce-labor-costs">Reduce Labor Costs</a> · <a href="/business-process-automation">Business Process Automation</a> · <a href="/pricing">Pricing</a></nav><small>© {new Date().getFullYear()} Run Audit. All rights reserved.</small></footer>
    </main>
  );
}
