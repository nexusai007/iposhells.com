import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "CEO Guide to Labor Cost Reduction & Operational Efficiency",
  description: "A CEO-focused guide to identifying repetitive work, improving workforce efficiency, and prioritizing governed workflow automation with Run Audit.",
  alternates: { canonical: "/ceo" },
  openGraph: {
    title: "For CEOs | Reduce Manual Work & Improve Operational Efficiency",
    description: "Identify operational friction, evaluate workflow improvements, and build a measurable case for reducing repetitive work with Run Audit.",
    url: "https://runaudit.io/ceo",
    siteName: "Run Audit",
    type: "website"
  }
};

export default function CeoLandingPage() {
  return (
    <SectorLandingPage
      eyebrow="FOR CHIEF EXECUTIVE OFFICERS · OPERATIONAL EFFICIENCY"
      title="Give Your Organization More Capacity to Do Its Best Work."
      description="As CEO, you need a clear view of where time, resources, and operating costs are being consumed. Run Audit helps leadership teams assess repetitive manual work, process handoffs, and workflow opportunities—so improvement decisions can be grounded in evidence, accountability, and measurable outcomes."
      audience="CHIEF EXECUTIVE OFFICERS"
      keywordHeading="A practical CEO framework for labor cost reduction and operational efficiency"
      outcomes={[
        ["See where work gets stuck", "Identify repetitive tasks, manual handoffs, duplicated effort, and process bottlenecks across departments."],
        ["Prioritize what matters", "Compare potential value, implementation effort, process risk, and the teams affected before committing resources."],
        ["Keep improvement accountable", "Set clear ownership, appropriate human review, and measurable indicators for workflow changes."]
      ]}
      workflows={[
        ["OPERATIONS", "Reduce repetitive coordination", "Assess recurring requests, task routing, status updates, and manual follow-ups that consume team capacity."],
        ["FINANCE", "Improve finance workflow visibility", "Review document collection, recurring reporting, data preparation, and reconciliation support processes."],
        ["PEOPLE & TEAMS", "Understand workforce capacity", "Identify administrative work that limits employees' time for higher-value responsibilities."],
        ["CUSTOMER SERVICE", "Improve request handling", "Map intake, triage, escalation, and handoffs to identify delays and unclear ownership."],
        ["DATA & SYSTEMS", "Reduce duplicate data handling", "Find repeated entry and inconsistent records across the systems teams rely on."],
        ["GOVERNANCE", "Maintain operational oversight", "Define access, approvals, exception handling, and traceable activity as workflows evolve."]
      ]}
      roiSnapshot="Estimate the value of capacity your teams may be able to recover."
      roiAssumptions="Use your own workflow volumes, time spent, and fully loaded labor costs in the Run Audit ROI calculator. Any result is an estimate based on your assumptions—not a forecast, guaranteed saving, or claim that all recovered capacity becomes cash savings."
      guardrails={[
        ["Evidence before investment", "Establish a baseline and validate the size and frequency of the problem before prioritizing a solution."],
        ["People remain accountable", "Keep decisions, approvals, and exceptions requiring judgment with authorized employees."],
        ["Governance from the start", "Assess data sensitivity, permissions, retention, and auditability before connecting systems."],
        ["Measure the result", "Track process time, quality, rework, service levels, and adoption after a change is introduced."]
      ]}
      faqs={[
        ["How can a CEO identify opportunities to reduce labor costs?", "Start by mapping recurring work and measuring the time, volume, handoffs, and rework involved. Separate avoidable effort from work that requires human judgment, then prioritize improvements using your organization's own cost and operating data."],
        ["Does workflow automation mean reducing headcount?", "Not necessarily. Improving workflows may free employees to focus on higher-value work, increase capacity, reduce delays, or support growth. Staffing decisions remain specific to each organization."],
        ["How should leadership evaluate automation ROI?", "Use actual workflow volumes, time spent, loaded labor costs, implementation costs, and realistic adoption assumptions. Treat an ROI calculation as a planning estimate and validate results against a measured baseline."],
        ["How does Run Audit approach governance?", "Run Audit emphasizes controlled access, clear ownership, human review where appropriate, and traceable activity. Organizations should assess their own security, privacy, legal, and procurement requirements before adoption."],
        ["What is the next step for a CEO?", "Use the ROI calculator to estimate the potential value of improving a workflow, review the available packages, and assess which option fits your organization's requirements."]
      ]}
    />
  );
}
