import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Business Process Automation | Run Audit",
  description: "Explore business process automation for repetitive operations, finance, reporting, and data workflows—with human oversight, governance, and measurable outcomes.",
  alternates: { canonical: "/business-process-automation" },
  openGraph: { type: "website", url: "https://runaudit.io/business-process-automation", siteName: "Run Audit", title: "Business Process Automation | Run Audit", description: "Assess repeatable business processes and prioritize secure, governed workflow automation." },
  twitter: { card: "summary", title: "Business Process Automation | Run Audit", description: "Explore practical automation opportunities with Run Audit." }
};

const workflowTypes = [
  ["Operations", "Ticket triage and routing", "Classify incoming requests, apply routing rules, and keep ownership and status visible."],
  ["Finance", "Compliance report preparation", "Gather defined inputs and prepare consistent report materials for review and approval."],
  ["Data", "Validation and cleansing", "Check records against agreed rules and flag incomplete or inconsistent information."],
  ["Systems", "Multi-system synchronization", "Coordinate approved updates across connected tools and reduce duplicate data entry."],
  ["Sales", "Lead enrichment and scoring", "Organize account signals and support prioritization for human-led sales follow-up."],
  ["Governance", "Policy and exception monitoring", "Identify events that need attention and preserve a record of the review process."]
];

export default function BusinessProcessAutomationPage() {
  return (
    <main>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Run Audit home"><img src="/runaudit-logo.webp" alt="Run Audit" width="180" height="72" /></a>
        <nav aria-label="Main navigation"><a href="/about-us">About Us</a><a href="/overview">Overview</a><a href="/roi-calculator">ROI Calculator</a><a href="/pricing">Pricing</a><a className="nav-cta" href="/roi-calculator">Estimate ROI</a></nav>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">BUSINESS PROCESS AUTOMATION · GOVERNED WORKFLOWS</p>
          <h1>Automate Repetitive Business Processes. Keep People in Control.</h1>
          <p className="hero-lede">Business process automation works best when the process is understood, the rules are clear, and exceptions have an owner. Run Audit helps leaders assess repeatable work and prioritize workflow improvements with governance and traceability in mind.</p>
          <div className="hero-actions"><a className="button button-primary" href="/roi-calculator">Calculate Your Opportunity</a><a className="button button-secondary" href="/pricing">Explore Plans</a></div>
          <p className="hero-note">Automation suitability depends on process design, integrations, data quality, and review requirements.</p>
        </div>
        <div className="hero-panel">
          <div className="panel-top"><span className="status-dot" /> PROCESS AUTOMATION FRAMEWORK</div>
          <div className="panel-title">A governed workflow lifecycle</div>
          {[["01","Discover","Map the current process and its stakeholders"],["02","Define","Set rules, permissions, and exception paths"],["03","Orchestrate","Coordinate approved workflow steps"],["04","Review","Measure performance and maintain oversight"]].map(([number,title,detail]) => <div className="process-step" key={number}><span>{number}</span><div><b>{title}</b><small>{detail}</small></div></div>)}
          <div className="panel-foot">Automation should make work more consistent and more accountable.</div>
        </div>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">WHERE AUTOMATION CAN HELP</p><h2>Start with repeatable processes that have clear rules.</h2><p>Not every task should be automated. Look for stable, repeatable activities with defined inputs and outputs, and assess risk before changing how work is done.</p></div>
        <div className="workflow-grid">{workflowTypes.map(([category,title,description]) => <article className="workflow-card" key={title}><span>{category}</span><h3>{title}</h3><p>{description}</p></article>)}</div>
      </section>
      <section className="section governance">
        <div className="governance-copy"><p className="eyebrow">CONTROLLED BY DESIGN</p><h2>Build governance into the process—not around it afterward.</h2><p>Consider access, permissions, data handling, human approvals, and exception paths before deploying a workflow. Clear ownership helps teams understand what the automation does and when a person must step in.</p><div className="hero-actions"><a className="button button-primary" href="/overview">Watch the Run Audit Overview</a></div></div>
        <ul className="governance-list"><li><b>Defined permissions</b><span>Limit workflow access to the right roles and systems.</span></li><li><b>Human approvals</b><span>Keep review points for sensitive or judgment-based steps.</span></li><li><b>Exception handling</b><span>Route unexpected cases to an accountable owner.</span></li><li><b>Traceable activity</b><span>Plan records that support monitoring and review.</span></li></ul>
      </section>
      <section className="section section-dark">
        <div className="section-heading"><p className="eyebrow">HOW TO PRIORITIZE</p><h2>Choose workflows for value, feasibility, and risk.</h2><p>A good candidate is not simply the task that takes the longest. Consider process volume, repeatability, data quality, error impact, integration effort, and the consequences of exceptions.</p></div>
        <div className="three-grid"><article className="info-card"><span className="card-number">01</span><h3>Business value</h3><p>Estimate time, delays, rework, and service impact using a measurable baseline.</p></article><article className="info-card"><span className="card-number">02</span><h3>Technical feasibility</h3><p>Check data access, system interfaces, process stability, and ongoing maintenance.</p></article><article className="info-card"><span className="card-number">03</span><h3>Risk and oversight</h3><p>Identify sensitive decisions, approval needs, failure modes, and human ownership.</p></article></div>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">FREQUENTLY ASKED QUESTIONS</p><h2>Business process automation basics</h2></div>
        <div className="pricing-faq"><div><h3>What is business process automation?</h3><p>It is the use of software and defined workflows to coordinate or complete repeatable business activities, often across people and systems.</p></div><div><h3>Does automation remove the need for employees?</h3><p>Not necessarily. It can reduce repetitive handling and support employee capacity, but people remain essential for judgment, customer relationships, approvals, and exceptions.</p></div><div><h3>How should we start?</h3><p>Choose one well-understood process, document the current steps, establish baseline measures, assess risks, and test the redesigned workflow with clear ownership.</p></div></div>
      </section>
      <section className="contact-section"><p className="eyebrow">EXPLORE YOUR NEXT WORKFLOW</p><h2>See where structured automation may fit.</h2><p>Estimate potential value with your own assumptions and compare the Run Audit packages.</p><div className="hero-actions" style={{justifyContent:"center"}}><a className="button button-light" href="/roi-calculator">Calculate Your Opportunity</a><a className="button button-secondary" href="/pricing">Compare Plans</a></div></section>
      <footer className="site-footer"><a className="brand footer-brand" href="/"><img src="/runaudit-logo.webp" alt="Run Audit" width="150" height="64" /></a><p>Workflow audits and governed automation.</p><nav aria-label="Footer navigation"><a href="/">Home</a> · <a href="/reduce-labor-costs">Reduce Labor Costs</a> · <a href="/workforce-efficiency">Workforce Efficiency</a> · <a href="/pricing">Pricing</a></nav><small>© {new Date().getFullYear()} Run Audit. All rights reserved.</small></footer>
    </main>
  );
}
