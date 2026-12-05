import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "School District Administrative Automation | Run Audit",
  description: "School district administrative automation for recurring requests, reporting, and procurement coordination. Assess workload and estimate potential capacity value with Run Audit.",
  alternates: { canonical: "/school-district-automation" }
};

export default function SchoolDistrictAutomationPage() {
  return <SectorLandingPage
    eyebrow="EDUCATION · SCHOOL BOARDS & DISTRICTS"
    title="School District Administrative Automation That Reduces Workload"
    description="School district administrative automation can help boards and district offices assess finance, procurement, staffing administration, reporting, and recurring requests while preserving human oversight."
    audience="SCHOOL DISTRICTS"
    keywordHeading="School district administrative automation across central and school offices"
    roiSnapshot="A 25-school district could recover an illustrative 1,000 staff hours per school year."
    roiAssumptions="Example assumptions: 25 hours per week recovered across the district × 40 working weeks. The estimate is a scenario, not a measured district result or guaranteed saving."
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