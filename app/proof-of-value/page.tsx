import Link from "next/link";

export const metadata = {
  title: "Free Limited Proof of Value",
  description: "See a limited RunAudit data-screening sample before choosing a paid package."
};

export default function ProofOfValuePage() {
  return (
    <main className="tool-page">
      <header className="tool-header">
        <Link className="brand" href="/"><img src="/run-logo.jpg" alt="Run Audit" width="44" height="44" /><span>Run Audit</span></Link>
        <nav><Link href="/pricing">Pricing</Link><Link href="/overview">Overview</Link></nav>
      </header>
      <section className="tool-intro">
        <p className="eyebrow">ONE-TIME · NO CARD REQUIRED</p>
        <h1>See what RunAudit can find in a small sample of your data.</h1>
        <p>Try a limited, automated screening before choosing a paid RunAudit package. Use a small CSV export with non-sensitive or appropriately redacted data.</p>
      </section>
      <section className="calculator-layout" style={{gridTemplateColumns:"1fr 1fr"}}>
        <article className="calculator-card">
          <p className="eyebrow">YOUR LIMITED SAMPLE</p>
          <h2>Useful evidence, without a subscription</h2>
          <ul>
            <li>One CSV upload per verified company</li>
            <li>Up to 500 rows, 50 columns and 5 MB</li>
            <li>Limited screening for missing values, exact duplicates, recognized status exceptions and date freshness</li>
            <li>One private sample report</li>
            <li>No credit card, no subscription and no free trial</li>
          </ul>
          <p className="fine-print" style={{color:"#667085"}}>This is a preliminary data-screening sample, not a full audit, compliance certification, or verification of financial savings. Do not upload sensitive personal, payment-card, health, or confidential regulated data.</p>
          <Link className="button button-primary" href="/auth/signup?next=%2Fproof-of-value%2Fclaim">Get your free sample</Link>
        </article>
        <article className="results-card">
          <p className="eyebrow">ONE SAMPLE PER COMPANY</p>
          <h2>Designed to be fair and secure</h2>
          <p>Eligibility is tied to your verified business email domain, not just your email address. A second employee or alternate email at the same company cannot claim another sample.</p>
          <p className="result-note">Public email providers cannot establish company ownership for this offer. Company email verification is required in this initial release.</p>
          <Link className="button button-secondary" href="/pricing">Explore paid packages</Link>
        </article>
      </section>
    </main>
  );
}
