import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "Government Workflow Automation & Administration",
  description: "Explore government department workflow automation for administration, reporting, service coordination, and accountability with Run Audit.",
  alternates: { canonical: "/government-workflow-automation" }
};

export default function GovernmentWorkflowAutomationPage() {
  return <SectorLandingPage
    eyebrow="PUBLIC SECTOR · DEPARTMENT ADMINISTRATION"
    title="Improve Government Administration, Reporting, and Accountability."
    description="Government teams manage complex requests, recurring reports, approvals, and information handoffs. Run Audit helps departments assess administrative workflows and identify opportunities to improve visibility, consistency, and operational capacity."
    audience="GOVERNMENT TEAMS"
    outcomes={[
      ["Make processes visible", "Map recurring departmental work, handoffs, queues, and approval steps."],
      ["Improve reporting discipline", "Structure information gathering and routine report preparation for review."],
      ["Strengthen accountability", "Define ownership, review points, exception handling, and activity records."]
    ]}
    workflows={[
      ["ADMINISTRATION", "Intake and request routing", "Organize incoming requests, apply routing rules, and clarify task ownership."],
      ["REPORTING", "Recurring report preparation", "Gather defined information and prepare consistent materials for staff review."],
      ["FINANCE", "Finance and procurement support", "Assess repetitive document handling, status updates, and administrative coordination."],
      ["SERVICE DELIVERY", "Case and service coordination", "Improve visibility into handoffs, queues, and outstanding actions."],
      ["RECORDS", "Document workflow management", "Structure document preparation and review while respecting records policies."],
      ["OVERSIGHT", "Exception and approval tracking", "Identify items requiring attention and preserve a clear review trail."]
    ]}
    guardrails={[
      ["Procurement requirements", "Confirm procurement rules, accessibility, insurance, and vendor requirements before adoption."],
      ["Privacy and records", "Assess data classification, retention, residency, access, and disclosure obligations."],
      ["Human decision-making", "Keep public-service decisions and discretionary approvals with authorized personnel."],
      ["Auditability", "Define the records needed to support internal review and accountability."]
    ]}
    faqs={[
      ["Is Run Audit already approved for government procurement?", "No procurement approval or public-sector certification is being claimed here. Departments should assess vendor, security, accessibility, and procurement requirements."],
      ["Can it automate public-sector decisions?", "The intended focus is administrative workflow support, routing, and report preparation. Decisions requiring statutory authority or professional judgment must remain with authorized people."],
      ["Can government teams estimate potential value?", "Use your own workflow volumes, time, and cost assumptions in the ROI calculator. Validate any estimates against actual service and control requirements."]
    ]}
  />;
}