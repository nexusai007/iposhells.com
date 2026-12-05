import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "Higher Education Finance & Workflow Automation",
  description: "Explore university and college workflow automation for finance, procurement, administration, reporting, and operational coordination with Run Audit.",
  alternates: { canonical: "/higher-education-workflow-automation" }
};

export default function HigherEducationWorkflowAutomationPage() {
  return <SectorLandingPage
    eyebrow="HIGHER EDUCATION · UNIVERSITIES & COLLEGES"
    title="Streamline University Finance, Procurement, and Administration."
    description="Universities and colleges coordinate complex finance, purchasing, grants administration, departmental reporting, and service workflows. Run Audit helps institutions examine repetitive work and prioritize governed improvements across administrative operations."
    audience="HIGHER EDUCATION"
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