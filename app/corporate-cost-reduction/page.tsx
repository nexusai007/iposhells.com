import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "Business Process Automation to Reduce Labor Costs | Run Audit",
  description: "Business process automation for CEOs and CFOs: identify repetitive work, reduce labor costs, and assess workflow ROI. Calculate your opportunity with Run Audit.",
  alternates: { canonical: "/corporate-cost-reduction" }
};

export default function CorporateCostReductionPage() {
  return <SectorLandingPage
    eyebrow="CORPORATE COST REDUCTION · CEO & CFO WORKFLOWS"
    title="Business Process Automation to Reduce Labor Costs"
    description="Business process automation helps CEOs, CFOs, and operations leaders identify repetitive work, manual handoffs, and reporting effort. Run Audit helps assess opportunities to reduce labor costs and recover team capacity."
    audience="CORPORATE LEADERS"
    keywordHeading="Business process automation opportunities across finance and operations"
    roiSnapshot="A finance and operations team recovers an illustrative $58,500 in annual capacity."
    roiAssumptions="Example assumptions: 18 hours per week recovered across the whole team × $65 per hour × 50 working weeks. This is recovered-capacity value, not a claim of cash savings."
    outcomes={[
      ["Find avoidable effort", "Identify recurring manual tasks across finance, sales, operations, and administration."],
      ["Prioritize the business case", "Compare time, volume, cost, process risk, and implementation effort."],
      ["Track operational results", "Review cycle time, quality, rework, and capacity after changes."]
    ]}
    workflows={[
      ["FINANCE", "Recurring finance operations", "Organize routine document collection, data preparation, reconciliations, and reporting for review."],
      ["OPERATIONS", "Request triage and routing", "Classify incoming work, apply ownership rules, and improve visibility across queues."],
      ["ADMINISTRATION", "Document and status preparation", "Reduce repeated information gathering, formatting, and manual status updates."],
      ["DATA", "Data quality and synchronization", "Identify duplicate entry and inconsistent records between business tools."],
      ["SALES", "Lead and account workflows", "Structure prospect research and routing so teams can focus on qualified follow-up."],
      ["GOVERNANCE", "Review and exception handling", "Define permissions, approvals, exception owners, and traceable activity."]
    ]}
    guardrails={[
      ["Financial clarity", "Use your own labor costs and workflow volumes. Separate recovered capacity from actual cash savings."],
      ["Human accountability", "Keep people responsible for decisions, approvals, and exceptions that require judgment."],
      ["Measured outcomes", "Establish a baseline and compare real performance after rollout."],
      ["Controlled access", "Assess data sensitivity, permissions, and records before connecting systems."]
    ]}
    faqs={[
      ["Can workflow automation reduce operating costs?", "It can reduce time spent on suitable repetitive work or increase capacity. Actual financial savings depend on adoption, process suitability, and how the organization uses that capacity."],
      ["Is Run Audit only for large companies?", "The right fit depends on the workflow, team, and package requirements. Review the published plans to assess fit for your organization."],
      ["How should a CFO estimate the opportunity?", "Use your own team size, time spent, and loaded labor cost in the ROI calculator. Treat the result as an estimate to validate, not a guaranteed return."]
    ]}
  />;
}