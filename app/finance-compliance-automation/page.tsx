import type { Metadata } from "next";
import SeoLandingPage from "../seo-landing-page";

export const metadata: Metadata = {
  title: "Finance and Compliance Workflow Automation",
  description: "Coordinate finance and compliance workflows with data validation, policy monitoring, report preparation, access controls, and traceable activity.",
  alternates: { canonical: "/finance-compliance-automation" },
  openGraph: { title: "Finance and Compliance Automation | Run Audit", description: "Improve recurring finance and compliance workflows while keeping review, accountability, and traceability in view.", url: "https://runaudit.io/finance-compliance-automation", siteName: "Run Audit", type: "website" }
};

export default function FinanceComplianceAutomationPage() {
  return <SeoLandingPage
    eyebrow="FINANCE · DATA · GOVERNANCE"
    title="Finance and Compliance Automation with Clear Accountability."
    intro="Finance and compliance teams manage recurring data checks, policy monitoring, evidence gathering, and report preparation. Run Audit provides workflow capabilities to coordinate these activities, improve consistency, and keep human review and traceable records central to the process."
    problemTitle="Reduce manual administration without weakening financial oversight."
    problem="Finance and compliance workflows need more than speed. They need clear data sources, defined responsibilities, controlled access, exception handling, and reviewable outputs. Automation should support the control environment rather than bypass it."
    benefits={[
      { title: "Prepare information consistently", text: "Use validation, cleansing, analytics preparation, and synchronization workflows to improve the consistency of information used by finance and operations." },
      { title: "Surface exceptions for review", text: "Configure policy and service alerts around defined rules, with appropriate escalation and human review." },
      { title: "Make recurring reporting easier to manage", text: "Coordinate report preparation and supporting information while retaining responsibility for review, approval, and final conclusions." }
    ]}
    workflows={[
      { title: "Data validation and cleansing", text: "Check records for completeness and consistency before they feed reporting or connected systems." },
      { title: "Analytics feed preparation", text: "Prepare structured information for recurring analytics and management reporting." },
      { title: "Multi-system synchronization", text: "Coordinate approved data updates across connected business systems." },
      { title: "Policy violation detection", text: "Surface exceptions against defined policy rules for investigation and disposition." },
      { title: "Compliance report generation", text: "Prepare repeatable report outputs and supporting information for human review." },
      { title: "Audit log aggregation", text: "Bring activity records together to support operational visibility and review." }
    ]}
    steps={[
      { title: "Define control requirements", text: "Identify authoritative data, roles, permissions, review points, escalation paths, and required evidence." },
      { title: "Automate bounded tasks", text: "Begin with repeatable preparation, validation, alerting, and reporting steps. Do not automate professional judgement or approval responsibilities by default." },
      { title: "Retain review and evidence", text: "Check outputs, investigate exceptions, and maintain records of relevant actions and approvals." }
    ]}
    faqs={[
      { question: "Can finance and compliance work be automated safely?", answer: "Selected repeatable tasks can be automated when the process has defined rules, permissions, review points, and exception handling. Professional judgement and required approvals should remain with authorized people." },
      { question: "Does Run Audit replace an external audit or compliance adviser?", answer: "No. Run Audit workflow capabilities do not replace independent audit, legal advice, regulatory interpretation, or management's responsibility for internal controls and reporting." },
      { question: "What workflows are included?", answer: "Published workflow packages include data validation and cleansing, analytics feed preparation, multi-system synchronization, policy violation detection, compliance report generation, and audit log aggregation. Review current package details for exact inclusions." },
      { question: "How do we evaluate the business case?", answer: "Estimate time spent on repeatable tasks, assess process volume and risk, and compare potential recovered capacity with the subscription and implementation costs. Validate actual results after deployment." }
    ]}
  />;
}
