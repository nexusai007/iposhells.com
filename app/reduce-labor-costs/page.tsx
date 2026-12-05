import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reduce Labor Costs | Run Audit",
  description: "Find repetitive work, assess avoidable administrative effort, and prioritize automation opportunities with Run Audit. Estimate potential savings with our ROI calculator.",
  alternates: { canonical: "/reduce-labor-costs" },
  openGraph: { type: "website", url: "https://runaudit.io/reduce-labor-costs", siteName: "Run Audit", title: "Reduce Labor Costs | Run Audit", description: "Identify repetitive work and assess practical opportunities to reduce administrative effort." },
  twitter: { card: "summary", title: "Reduce Labor Costs | Run Audit", description: "Assess repetitive work and calculate potential workflow savings." }
};

const costAreas = [
  ["Repetitive administration", "Manual data entry, status updates, document preparation, and recurring follow-ups can consume time that teams could spend on higher-value work."],
  ["Disconnected systems", "Copying information between tools creates duplicate effort, delays, and avoidable opportunities for error."],
  ["Unclear handoffs", "Requests that move between people without consistent routing or ownership can create queues, rework, and extra coordination."],
  ["Manual reporting", "Recurring collection and formatting of operational information can take time away from analysis and decision-making."]
];

const steps = [
  ["01", "Map the work", "Identify the recurring tasks, handoffs, systems, and teams involved in a process."],
  ["02", "Estimate the effort", "Use your own wage, time, and volume assumptions to understand the current cost of the work."],
  ["03", "Prioritize opportunities", "Compare potential impact, implementation effort, risk, and the need for human review."],
  ["04", "Measure after rollout", "Track actual time, quality, and service outcomes rather than assuming projected savings will be realized."]
];

export default function ReduceLaborCostsPage() {
  return (
    <main>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Run Audit home"><img src="/runaudit-logo.webp" alt="Run Audit" width="180" height="72" /></a>
        <nav aria-label="Main navigation"><a href="/about-us">About Us</a><a href="/overview">Overview</a><a href="/roi-calculator">ROI Calculator</a><a href="/pricing">Pricing</a><a className="nav-cta" href="/roi-calculator">Estimate ROI</a></nav>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">LABOR COST REDUCTION · WORKFLOW ASSESSMENT</p>
          <h1>Reduce Labor Costs by Finding Repetitive Work Worth Automating.</h1>
          <p className="hero-lede">The first step is not cutting headcount. It is understanding where valuable employee time is being absorbed by repetitive tasks, manual handoffs, duplicate data entry, and recurring administration.</p>
          <div className="hero-actions"><a className="button button-primary" href="/roi-calculator">Calculate Your Opportunity</a><a className="button button-secondary" href="/pricing">Compare Run Audit Plans</a></div>
          <p className="hero-note">Use your own operating assumptions. Results are estimates, not guaranteed savings.</p>
        </div>
        <div className="hero-panel">
          <div className="panel-top"><span className="status-dot" /> COST OPPORTUNITY REVIEW</div>
          <div className="panel-title">Make the work visible</div>
          {steps.map(([number,title,detail]) => <div className="process-step" key={number}><span>{number}</span><div><b>{title}</b><small>{detail}</small></div></div>)}
          <div className="panel-foot">Prioritize measurable improvements with appropriate oversight.</div>
        </div>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">WHERE COST HIDES</p><h2>Look for recurring effort before adding more complexity.</h2><p>Labor cost pressure is often spread across everyday processes. Run Audit helps organizations examine the workflow itself and identify where automation may be appropriate.</p></div>
        <div className="three-grid">{costAreas.map(([title,description]) => <article className="info-card" key={title}><h3>{title}</h3><p>{description}</p></article>)}</div>
      </section>
      <section className="section section-dark">
        <div className="section-heading"><p className="eyebrow">A PRACTICAL METHOD</p><h2>Move from assumptions to measured results.</h2><p>Responsible cost reduction starts with process evidence, realistic estimates, and clear accountability for outcomes.</p></div>
        <div className="workflow-grid">{steps.map(([number,title,description]) => <article className="workflow-card" key={number}><span>STEP {number}</span><h3>{title}</h3><p>{description}</p></article>)}</div>
      </section>
      <section className="section governance">
        <div className="governance-copy"><p className="eyebrow">CFO-READY DECISION SUPPORT</p><h2>Understand the economics before you commit.</h2><p>Estimate the cost of repetitive work using your own inputs, then compare the opportunity with the subscription cost and implementation requirements. Actual results depend on process suitability, adoption, integration, and ongoing oversight.</p><div className="hero-actions"><a className="button button-primary" href="/roi-calculator">Open the ROI Calculator</a></div></div>
        <ul className="governance-list"><li><b>Use your assumptions</b><span>Enter team size, time spent, and loaded labor cost.</span></li><li><b>Prioritize carefully</b><span>Start with processes that are repeatable and well understood.</span></li><li><b>Keep people accountable</b><span>Define access, approvals, exception handling, and review.</span></li><li><b>Validate real outcomes</b><span>Compare actual performance with the initial estimate.</span></li></ul>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">COMMON QUESTIONS</p><h2>Labor cost reduction and automation</h2></div>
        <div className="pricing-faq">
          <div><h3>Does automation guarantee lower payroll costs?</h3><p>No. Automation may reduce time spent on selected tasks or increase capacity, but financial outcomes depend on how the organization uses that capacity. Run Audit does not promise a fixed percentage of labor savings.</p></div>
          <div><h3>Where should a business start?</h3><p>Start with high-volume, repeatable processes that have clear inputs and outputs, measurable effort, and manageable risk. Keep human review for exceptions and decisions that require judgment.</p></div>
          <div><h3>How can we estimate the opportunity?</h3><p>Use the Run Audit ROI calculator to enter your own assumptions for employee time and labor cost. Treat the output as a planning estimate to validate, not a guaranteed return.</p></div>
        </div>
      </section>
      <section className="contact-section"><p className="eyebrow">TAKE THE NEXT STEP</p><h2>Find the workflow opportunities hiding in your operation.</h2><p>Estimate the potential value, review the available packages, and see how Run Audit approaches governed automation.</p><div className="hero-actions" style={{justifyContent:"center"}}><a className="button button-light" href="/roi-calculator">Calculate Your Opportunity</a><a className="button button-secondary" href="/overview">Watch the Overview</a></div></section>
      <footer className="site-footer"><a className="brand footer-brand" href="/"><img src="/runaudit-logo.webp" alt="Run Audit" width="150" height="64" /></a><p>Workflow audits and governed automation.</p><nav aria-label="Footer navigation"><a href="/">Home</a> · <a href="/workforce-efficiency">Workforce Efficiency</a> · <a href="/business-process-automation">Business Process Automation</a> · <a href="/pricing">Pricing</a></nav><small>© {new Date().getFullYear()} Run Audit. All rights reserved.</small></footer>
    </main>
  );
}
