import type { Metadata } from "next";
import SeoLandingPage from "../seo-landing-page";

export const metadata: Metadata = {
  title: "Operational Efficiency and Workflow Improvement",
  description: "Improve operational efficiency with workflow monitoring, service alerts, data quality, process automation, and clearer accountability.",
  alternates: { canonical: "/operational-efficiency" },
  openGraph: { title: "Operational Efficiency | Run Audit", description: "Identify process friction, improve repeatable workflows, and create clearer operational oversight.", url: "https://runaudit.io/operational-efficiency", siteName: "Run Audit", type: "website" }
};

export default function OperationalEfficiencyPage() {
  return <SeoLandingPage
    eyebrow="OPERATIONAL EFFICIENCY"
    title="Improve Operational Efficiency Across the Work That Keeps Business Moving."
    intro="Operational efficiency depends on reliable handoffs, timely information, consistent processes, and clear accountability. Run Audit helps organizations assess repetitive workflows and coordinate automation across service operations, data, compliance, and commercial activity."
    problemTitle="Find process friction before investing in another tool or adding complexity."
    problem="Operational problems often appear as small recurring tasks: a request waiting for assignment, a service target approaching, a record needing correction, or a report assembled manually each month. Individually these tasks may seem minor; across teams and time, they can consume meaningful capacity."
    benefits={[
      { title: "Improve operational visibility", text: "Use status updates, service-level monitoring, and exception alerts to make important workflow conditions easier to see." },
      { title: "Standardize repeatable steps", text: "Define consistent routing, validation, synchronization, and reporting processes that are easier to review and improve." },
      { title: "Strengthen accountability", text: "Consider access, ownership, approvals, and activity records as part of workflow design." }
    ]}
    workflows={[
      { title: "Operational status broadcasting", text: "Distribute recurring status information to the people who need it." },
      { title: "SLA monitoring and alerts", text: "Track defined service targets and surface exceptions for timely action." },
      { title: "Ticket triage and routing", text: "Apply consistent classification and routing to incoming requests." },
      { title: "Data validation", text: "Check information for quality before it feeds reports and connected systems." },
      { title: "Multi-system synchronization", text: "Coordinate repeatable data updates across business applications." },
      { title: "Policy and compliance workflows", text: "Identify defined policy exceptions and prepare structured reports for review." }
    ]}
    steps={[
      { title: "Identify operational bottlenecks", text: "Review delays, duplicate work, service exceptions, manual reporting, and process ownership." },
      { title: "Set measurable targets", text: "Choose relevant measures such as cycle time, rework, exception volume, service performance, and time spent per task." },
      { title: "Review results regularly", text: "Compare actual outcomes with the baseline and adjust workflow rules, controls, and responsibilities." }
    ]}
    faqs={[
      { question: "What is operational efficiency?", answer: "Operational efficiency is the ability to deliver reliable outputs while using time, people, and resources effectively. It depends on process design, quality, throughput, and control." },
      { question: "Which operational metrics should we track?", answer: "Useful measures can include cycle time, work-in-progress, exception rates, rework, service-level performance, manual hours, and cost per process. Choose metrics that reflect the process being improved." },
      { question: "Can automation improve service quality?", answer: "It can support consistency and timely routing, but results depend on process design, data quality, system compatibility, and exception handling. Monitor service quality after implementation." },
      { question: "How does Run Audit fit into operations?", answer: "Run Audit brings together workflows for status broadcasting, SLA monitoring, ticket routing, data preparation, synchronization, compliance reporting, and related operational activities." }
    ]}
  />;
}
