import type { Metadata } from "next";
import SeoLandingPage from "../seo-landing-page";

export const metadata: Metadata = {
  title: "Reduce Labor Costs with Workflow Automation",
  description: "Find repetitive work that consumes employee time. Use Run Audit to prioritize workflow automation, improve capacity, and evaluate operational costs.",
  alternates: { canonical: "/reduce-labor-costs" },
  openGraph: { title: "Reduce Labor Costs with Workflow Automation | Run Audit", description: "Identify repetitive work, prioritize automation opportunities, and estimate the value of recovered employee capacity.", url: "https://runaudit.io/reduce-labor-costs", siteName: "Run Audit", type: "website" }
};

export default function ReduceLaborCostsPage() {
  return <SeoLandingPage
    eyebrow="LABOR COST REDUCTION · WORKFLOW AUTOMATION"
    title="Reduce Labor Costs by Improving the Work Behind the Numbers."
    intro="Labor costs are shaped by more than headcount. Repetitive administration, manual routing, duplicated data entry, avoidable follow-ups, and fragmented reporting all consume paid employee time. Run Audit helps organizations identify workflow opportunities and evaluate where automation may release capacity."
    problemTitle="Understand where paid hours are going before changing headcount."
    problem="A practical labor-cost review starts with the work itself: which tasks repeat, how often they occur, who handles them, what exceptions appear, and how much time each step consumes. That baseline helps leaders distinguish genuine cash savings from capacity that can be redirected to higher-value work."
    benefits={[
      { title: "Make hidden work visible", text: "Identify repetitive steps across operations, finance, service, and reporting instead of relying on broad assumptions about productivity." },
      { title: "Prioritize by business impact", text: "Compare process volume, time consumed, exception rates, risk, and implementation effort before selecting automation candidates." },
      { title: "Measure capacity responsibly", text: "Estimate the value of employee time that may be recovered. Validate actual outcomes after implementation; recovered capacity is not automatically a payroll reduction." }
    ]}
    workflows={[
      { title: "Ticket triage and routing", text: "Classify incoming requests, apply routing rules, and direct work to the appropriate team." },
      { title: "Operational status and SLA alerts", text: "Distribute status updates and surface service-level exceptions for timely follow-up." },
      { title: "Data validation and cleansing", text: "Check records for consistency and prepare cleaner information for downstream processes." },
      { title: "Compliance report preparation", text: "Collect information and prepare repeatable report outputs for review." },
      { title: "Multi-system synchronization", text: "Reduce repeated updates by coordinating data across connected business systems." },
      { title: "Lead enrichment and scoring", text: "Organize prospect information and help teams prioritize follow-up activity." }
    ]}
    steps={[
      { title: "Baseline the process", text: "Record task volume, time per task, owners, exception handling, and the fully loaded labor assumptions used in the estimate." },
      { title: "Select suitable workflows", text: "Start with repeatable, rules-based work and define the access, data, and human-review controls it requires." },
      { title: "Validate the outcome", text: "Compare actual time, quality, throughput, and operating cost after rollout. Keep assumptions and limitations visible." }
    ]}
    faqs={[
      { question: "Does workflow automation always reduce payroll costs?", answer: "No. Automation may release employee capacity, reduce overtime, improve throughput, or avoid future hiring. A direct payroll reduction occurs only when staffing or paid hours actually change." },
      { question: "Which tasks are good candidates for automation?", answer: "High-volume, repeatable tasks with clear rules and predictable inputs are often good candidates. Exceptions, sensitive decisions, and approvals may still require human review." },
      { question: "How can we estimate potential labor savings?", answer: "Use your own employee count, fully loaded hourly cost, weekly time spent on repetitive work, and a conservative recoverable-time assumption. Treat the result as a planning estimate and validate it against measured outcomes." },
      { question: "How much does Run Audit cost?", answer: "Run Audit publishes monthly and annual USD packages. Review the current inclusions and prices on the pricing page before selecting a plan." }
    ]}
  />;
}
