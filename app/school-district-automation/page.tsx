import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "School District & School Board Workflow Automation",
  description: "Assess school board and district administration workflows, recurring reporting, procurement coordination, and administrative workload with Run Audit.",
  alternates: { canonical: "/school-district-automation" }
};

export default function SchoolDistrictAutomationPage() {
  return <SectorLandingPage
    eyebrow="EDUCATION · SCHOOL BOARDS & DISTRICTS"
    title="Give School District Teams More Time for the Work That Matters."
    description="School boards and district offices coordinate finance, procurement, staffing administration, reporting, facilities requests, and recurring communications. Run Audit helps teams assess repetitive administrative workflows and improve visibility while preserving human oversight."
    audience="SCHOOL DISTRICTS"
    outcomes={[
      ["Reduce repeated handling", "Identify recurring tasks that require repeated entry, checking, or follow-up."],
      ["Clarify cross-team ownership", "Map handoffs between schools, district offices, finance, and operations."],
      ["Improve reporting visibility", "Structure routine information gathering and review."]
    ]}
    workflows={[
      ["DISTRICT OFFICE", "Administrative request intake", "Organize requests and route tasks to the right department or owner."],
      ["FINANCE", "Budget and finance document preparation", "Coordinate defined inputs and recurring documentation for staff review."],
      ["PROCUREMENT", "Purchasing workflow coordination", "Track request stages, approvals, supplier documents, and outstanding actions."],
      ["HUMAN RESOURCES", "Staff administration workflows", "Reduce repetitive routing and status follow-ups for routine administrative processes."],
      ["FACILITIES", "Maintenance request coordination", "Improve intake, categorization, assignment, and status visibility."],
      ["REPORTING", "Recurring district reporting", "Prepare consistent source information for review and approval."]
    ]}
    guardrails={[
      ["Student and staff privacy", "Confirm whether student, family, or employee information is involved and apply appropriate safeguards."],
      ["Accessibility", "Review accessibility requirements for staff, families, and public-facing processes."],
      ["Human approvals", "Keep purchasing, staffing, student, and policy decisions with authorized personnel."],
      ["Records management", "Align retention, access, and records handling with district policy and applicable law."]
    ]}
    faqs={[
      ["Is Run Audit a student information system?", "No. This page describes administrative workflow opportunities, not a student information system or replacement for district platforms."],
      ["Can it process student records?", "Do not use student or sensitive personal information until privacy, security, data handling, and district approvals have been independently assessed."],
      ["Where can a district begin?", "Start with a lower-risk administrative process, document its current effort and controls, and validate the opportunity before expanding."]
    ]}
  />;
}