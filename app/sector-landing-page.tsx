type SectorPageProps = {
  eyebrow: string;
  title: string;
  description: string;
  audience: string;
  outcomes: [string, string][];
  workflows: [string, string, string][];
  guardrails: [string, string][];
  faqs: [string, string][];
  roiSnapshot?: string;
  roiAssumptions?: string;
  keywordHeading?: string;
};

const marketLinks = [
  ["/corporate-cost-reduction", "Corporate cost reduction"],
  ["/government-workflow-automation", "Government workflow automation"],
  ["/school-district-automation", "School district administration"],
  ["/higher-education-workflow-automation", "University workflows"],
  ["/healthcare-administrative-automation", "Healthcare administration"],
  ["/enterprise-integrations", "Enterprise technology integrations"]
];

export default function SectorLandingPage(props: SectorPageProps) {
  return (
    <main>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Run Audit home"><img src="/runaudit-logo.webp" alt="Run Audit" width="180" height="72" /></a>
        <nav aria-label="Main navigation">
          <a href="/about-us">About Us</a><a href="/ceo">For CEOs</a><a href="/overview">Overview</a><a href="/roi-calculator">ROI Calculator</a><a href="/pricing">Pricing</a><a className="nav-cta" href="/pricing">View Plans</a>
        </nav>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">{props.eyebrow}</p>
          <h1>{props.title}</h1>
          <p className="hero-lede">{props.description}</p>
          <div className="hero-actions">
            <a className="button button-primary" href="/roi-calculator">Calculate ROI</a>
            <a className="button button-secondary" href="/pricing">Compare Plans</a>
          </div>
          <p className="hero-note">Start with your priorities, evaluate the fit, and choose a plan that matches your requirements.</p>
        </div>
        <div className="hero-panel">
          <div className="panel-top"><span className="status-dot" /> RUN AUDIT · {props.audience}</div>
          <div className="panel-title">Make operational work easier to manage</div>
          {props.outcomes.map(([title, detail], index) => <div className="process-step" key={title}><span>0{index + 1}</span><div><b>{title}</b><small>{detail}</small></div></div>)}
          <div className="panel-foot">Assess the process, controls, and expected value before rollout.</div>
        </div>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">WHERE RUN AUDIT CAN HELP</p><h2>{props.keywordHeading ?? "Focus on the workflows that consume time and attention."}</h2><p>Every organization has its own operating model. Begin with recurring work, clear process ownership, and outcomes that can be measured.</p></div>
        <div className="three-grid">{props.workflows.map(([category, title, detail]) => <article className="info-card" key={title}><span className="card-number">{category}</span><h3>{title}</h3><p>{detail}</p></article>)}</div>
      </section>
      {props.roiSnapshot && props.roiAssumptions ? (
        <section className="section" aria-label="Illustrative operational value">
          <div className="section-heading"><p className="eyebrow">ILLUSTRATIVE ROI SCENARIO</p><h2>{props.roiSnapshot}</h2><p>{props.roiAssumptions}</p><p>Illustrative calculation only—not a customer result, forecast, or guarantee. Recovered employee capacity is not automatically a cash saving; actual results depend on workflow fit, implementation, adoption, and how capacity is used.</p><a className="button button-primary" href="/roi-calculator">Calculate Your Own ROI</a></div>
        </section>
      ) : null}
      <section className="section section-dark">
        <div className="section-heading"><p className="eyebrow">A CONTROLLED APPROACH</p><h2>Improve the process without losing oversight.</h2><p>Automation should be introduced with clear responsibilities, suitable access, review points, and a way to assess whether the change worked.</p></div>
        <div className="workflow-grid">{props.guardrails.map(([title, detail]) => <article className="workflow-card" key={title}><span>OPERATING PRINCIPLE</span><h3>{title}</h3><p>{detail}</p></article>)}</div>
      </section>
      <section className="section governance">
        <div className="governance-copy"><p className="eyebrow">FROM INTEREST TO ACTION</p><h2>Start with a practical business case.</h2><p>Use your own team size, time, and cost assumptions in the Run Audit ROI calculator. Then review the available packages and select the next step that fits your organization.</p><div className="hero-actions"><a className="button button-primary" href="/roi-calculator">Calculate Potential Value</a><a className="button button-secondary" href="/pricing">Compare Plans</a></div></div>
        <ul className="governance-list"><li><b>Define the workflow</b><span>Identify the task, people, systems, and handoffs involved.</span></li><li><b>Estimate the effort</b><span>Use your own volumes, time, and fully loaded labor assumptions.</span></li><li><b>Review fit and controls</b><span>Consider data, permissions, approvals, exceptions, and human review.</span></li><li><b>Measure actual outcomes</b><span>Compare results against a baseline after any workflow change.</span></li></ul>
      </section>
      <section className="section">
        <div className="section-heading"><p className="eyebrow">COMMON QUESTIONS</p><h2>Before you get started</h2></div>
        <div className="pricing-faq">{props.faqs.map(([question, answer]) => <div key={question}><h3>{question}</h3><p>{answer}</p></div>)}</div>
      </section>
      <section className="contact-section"><p className="eyebrow">YOUR NEXT STEP</p><h2>See what better workflows could mean for your organization.</h2><p>Estimate the opportunity using your organization’s own workflow volumes, time, and cost assumptions.</p><div className="hero-actions" style={{justifyContent:"center"}}><a className="button button-light" href="/roi-calculator">Calculate ROI</a><a className="button button-secondary" href="/pricing">Compare Plans</a></div></section>
      <section className="section" aria-label="More Run Audit solutions"><div className="section-heading"><p className="eyebrow">EXPLORE MORE</p><h2>Workflow improvement across every sector.</h2></div><div className="workflow-grid">{marketLinks.map(([href, label]) => <article className="workflow-card" key={href}><h3><a href={href} style={{color:"inherit",textDecoration:"none"}}>{label}</a></h3><p>Explore practical workflow and cost-reduction opportunities.</p></article>)}</div></section>
      <footer className="site-footer"><a className="brand footer-brand" href="/"><img src="/runaudit-logo.webp" alt="Run Audit" width="150" height="64" /></a><p>Workflow audits and governed automation.</p><nav aria-label="Footer navigation"><a href="/">Home</a> · <a href="/roi-calculator">ROI Calculator</a> · <a href="/pricing">Pricing</a> · {marketLinks.map(([href,label], index) => <span key={href}><a href={href}>{label}</a>{index < marketLinks.length - 1 ? " · " : ""}</span>)}</nav><small>© {new Date().getFullYear()} Run Audit. All rights reserved.</small></footer>
    </main>
  );
}
