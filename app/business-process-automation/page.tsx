import type { Metadata } from "next";
import SeoLandingPage from "../seo-landing-page";

export const metadata: Metadata = {
  title: "Business Process Automation for Operations Teams",
  description: "Coordinate repeatable business processes, reduce manual handoffs, and improve visibility with Run Audit workflow automation and governance.",
  alternates: { canonical: "/business-process-automation" },
  openGraph: { title: "Business Process Automation | Run Audit", description: "Assess repeatable workflows, improve handoffs, and introduce controlled automation across operations and finance.", url: "https://runaudit.io/business-process-automation", siteName: "Run Audit", type: "website" }
};

export default function BusinessProcessAutomationPage() {
  return <SeoLandingPage
    eyebrow="BUSINESS PROCESS AUTOMATION"
    title="Business Process Automation with Operational Control."
    intro="Manual handoffs, repeated data entry, disconnected systems, and inconsistent follow-up slow business processes down. Run Audit brings together workflow capabilities that help teams coordinate repeatable work, monitor exceptions, and maintain clearer records of automated activity."
    problemTitle="Automate the process, not just an isolated task."
    problem="Effective business process automation begins with a clear view of the end-to-end workflow: the trigger, information required, decision rules, responsible people, systems involved, exceptions, and final output. This makes it easier to choose the right automation scope and preserve appropriate oversight."
    benefits={[
      { title: "Connect work across teams", text: "Coordinate repeatable steps and handoffs between operational, finance, data, and growth workflows." },
      { title: "Reduce repetitive administration", text: "Target routing, monitoring, validation, synchronization, and report preparation where rules and inputs are sufficiently clear." },
      { title: "Keep automation reviewable", text: "Design around permissions, traceable activity, human review, and exception handling rather than treating automation as an uncontrolled black box." }
    ]}
    workflows={[
      { title: "Request intake and ticket routing", text: "Classify requests and route them using defined categories, priorities, and ownership rules." },
      { title: "Service-level monitoring", text: "Monitor defined service targets and notify the right people when attention is needed." },
      { title: "Data preparation", text: "Validate, cleanse, and prepare information for analytics or downstream systems." },
      { title: "Compliance reporting", text: "Organize recurring inputs into consistent report-generation workflows for human review." },
      { title: "System synchronization", text: "Coordinate updates across systems to reduce duplicate manual entry." },
      { title: "Account and market intelligence", text: "Gather and organize market signals and account information for commercial teams." }
    ]}
    steps={[
      { title: "Map the current workflow", text: "Document each step, system, owner, input, output, approval, and exception." },
      { title: "Choose the automation boundary", text: "Automate stable, repeatable work and retain human judgement for ambiguous, sensitive, or high-impact decisions." },
      { title: "Monitor and refine", text: "Review throughput, exceptions, quality, and access records, then adjust the workflow as operating needs change." }
    ]}
    faqs={[
      { question: "What is business process automation?", answer: "Business process automation uses software to coordinate or perform repeatable steps in a business process, such as routing requests, validating data, sending alerts, or preparing reports." },
      { question: "Where should a business start?", answer: "Start with a high-volume process that has clear rules, measurable effort, stable inputs, and a defined owner. Map exceptions and approval requirements before automating." },
      { question: "Can automation work with existing systems?", answer: "The integration approach depends on the systems, available interfaces, permissions, and workflow requirements. Confirm compatibility and scope before deployment." },
      { question: "Does Run Audit replace employees?", answer: "Run Audit is positioned to improve workflows and reduce repetitive manual effort. People remain responsible for oversight, exceptions, judgement, and approvals where required." }
    ]}
  />;
}
