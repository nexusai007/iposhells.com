import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "Healthcare Administrative Workflow Automation",
  description: "Explore healthcare administrative workflow automation for non-clinical operations, reporting, coordination, and document workflows, subject to privacy and security review.",
  alternates: { canonical: "/healthcare-administrative-automation" }
};

export default function HealthcareAdministrativeAutomationPage() {
  return <SectorLandingPage
    eyebrow="HEALTHCARE · ADMINISTRATIVE WORKFLOWS"
    title="Reduce Healthcare Administrative Friction. Protect Patient Trust."
    description="Healthcare organizations face recurring administrative work across finance, procurement, facilities, reporting, and internal service coordination. Run Audit can help assess non-clinical workflow opportunities, but any use involving personal health information requires prior privacy, security, legal, and organizational approval."
    audience="HEALTHCARE ADMIN"
    outcomes={[
      ["Focus on non-clinical work", "Begin with administrative processes that do not require patient information."],
      ["Map handoffs and delays", "Identify repetitive coordination, document handling, and reporting steps."],
      ["Set readiness requirements", "Assess data, security, privacy, and human review before implementation."]
    ]}
    workflows={[
      ["ADMINISTRATION", "Internal request routing", "Organize routine facilities, finance, and administrative requests."],
      ["FINANCE", "Finance document preparation", "Coordinate defined invoice, budget, and reporting inputs for authorized review."],
      ["PROCUREMENT", "Supplier and purchasing coordination", "Track documentation, approvals, and follow-up across procurement steps."],
      ["OPERATIONS", "Facilities and service workflows", "Improve assignment, status visibility, and exception handling."],
      ["REPORTING", "Administrative report preparation", "Prepare structured non-clinical information for staff review."],
      ["GOVERNANCE", "Policy and exception workflows", "Route items for authorized review and maintain process accountability."]
    ]}
    guardrails={[
      ["Privacy first", "Do not enter patient or personal health information until all required privacy and legal reviews are complete."],
      ["Security validation", "Verify technical safeguards, access controls, data residency, retention, and incident processes."],
      ["No clinical decision claims", "This positioning is limited to administrative workflows, not diagnosis, treatment, triage, or clinical decision-making."],
      ["Institutional approval", "Confirm vendor risk, procurement, regulatory, and contractual requirements before deployment."]
    ]}
    faqs={[
      ["Is Run Audit certified for healthcare data?", "No healthcare certification or compliance status is being claimed. Verify applicable requirements and obtain formal approval before using sensitive health information."],
      ["Can healthcare teams use it for clinical decisions?", "No. This page is limited to administrative workflow assessment and does not position Run Audit as a clinical decision or patient-care system."],
      ["What is a safer starting point?", "Assess a non-clinical process using non-sensitive data, then complete privacy, security, legal, and procurement review before any broader use."]
    ]}
  />;
}