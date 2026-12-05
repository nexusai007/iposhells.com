import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "University Workflow Automation for Finance & Operations | Run Audit",
  description: "University workflow automation for finance, procurement, and administration. Assess manual approvals, reporting, and operational coordination with Run Audit.",
  alternates: { canonical: "/higher-education-workflow-automation" }
};

export default function HigherEducationWorkflowAutomationPage() {
  return <SectorLandingPage
    eyebrow="HIGHER EDUCATION · UNIVERSITIES & COLLEGES"
    title="University Workflow Automation for Finance and Administration"
    description="University workflow automation helps institutions assess finance, purchasing, grants administration, departmental reporting, and service workflows. Run Audit focuses on governed administrative improvements."
    audience="HIGHER EDUCATION"
    keywordHeading="University workflow automation for finance, procurement, and administration"
    roiSnapshot="A university could recover an illustrative 1,080 staff hours per year."
    roiAssumptions="Example assumptions: 600 requests per month × 15 minutes of manual handling × 60% of that time reduced, annualized over 12 months. Validate the request volume and achievable time reduction."
    outcomes={[
      ["See administrative effort", "Map recurring work across central administration and academic departments."],
      ["Improve procurement visibility", "Clarify request stages, documentation, approvals, and handoffs."],
      ["Support consistent reporting", "Structure routine information gathering and review."]
    ]}
    workflows={[
      ["FINANCE", "Finance operations support", "Coordinate defined document collection, data preparation, and recurring reporting."],
      ["PROCUREMENT", "Purchasing and supplier workflows", "Track requests, required documents, approval stages, and follow-up."],
      ["RESEARCH ADMIN", "Grant administration support", "Organize administrative inputs and milestones for authorized staff review."],
      ["DEPARTMENTS", "Cross-department requests", "Improve routing, ownership, and status visibility for recurring requests."],
      ["REPORTING", "Institutional reporting preparation", "Prepare consistent source information and reviewable outputs."],
      ["OPERATIONS", "Facilities and service coordination", "Structure intake, categorization, assignment, and exception handling."]
    ]}
    guardrails={[
      ["Research and student privacy", "Assess data sensitivity and institutional obligations before handling personal or research information."],
      ["Financial controls", "Preserve separation of duties, delegated authorities, and approval requirements."],
      ["Human oversight", "Keep academic, research, financial, and student decisions with authorized people."],
      ["System compatibility", "Verify each proposed data connection and integration before representing it as available."]
    ]}
    faqs={[
      ["Does Run Audit replace an ERP or student system?", "No. It is positioned for workflow assessment and administrative automation opportunities, not as a replacement for an institution's core systems."],
      ["Can it support procurement and finance?", "It can help assess repeatable administrative steps such as document preparation, request routing, and status coordination. Institutional controls still apply."],
      ["How should an institution start?", "Select a bounded administrative workflow, map its controls and data, estimate effort, and validate results before broader adoption."]
    ]}
  />;
}