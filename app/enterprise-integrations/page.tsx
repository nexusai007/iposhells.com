import type { Metadata } from "next";
import SectorLandingPage from "../sector-landing-page";

export const metadata: Metadata = {
  title: "Enterprise Workflow Integration Roadmap",
  description: "Explore Run Audit's enterprise workflow integration roadmap for Salesforce, SAP, Oracle, Microsoft, and ServiceNow environments. Verify availability before deployment.",
  alternates: { canonical: "/enterprise-integrations" }
};

export default function EnterpriseIntegrationsPage() {
  return <SectorLandingPage
    eyebrow="ENTERPRISE TECHNOLOGY · INTEGRATION ROADMAP"
    title="Bring Enterprise Workflows Together. Keep Integration Claims Grounded."
    description="Large organizations rely on platforms such as Salesforce, SAP, Oracle, Microsoft, and ServiceNow. Run Audit is assessing how workflow automation can fit into these environments. Specific connectors and production integrations must be verified before they are represented as available."
    audience="ENTERPRISE TECHNOLOGY"
    outcomes={[
      ["Map the systems landscape", "Identify source systems, destinations, data owners, and workflow boundaries."],
      ["Define integration requirements", "Document APIs, permissions, data formats, security, and exception handling."],
      ["Validate before production", "Test each connection and operational control before enabling real workflows."]
    ]}
    workflows={[
      ["CRM", "Salesforce environment planning", "Assess lead, account, and service workflows that may involve CRM data and approved interfaces."],
      ["ERP", "SAP environment planning", "Map finance, procurement, and operational processes that may span ERP records."],
      ["DATABASE & ERP", "Oracle environment planning", "Identify data ownership, approved access paths, and integration requirements."],
      ["PRODUCTIVITY", "Microsoft environment planning", "Assess workflows involving Microsoft 365, identity, collaboration, and business data."],
      ["SERVICE MANAGEMENT", "ServiceNow environment planning", "Map service requests, ticket routing, approvals, and operational handoffs."],
      ["GOVERNANCE", "Integration controls and monitoring", "Define access, logging, validation, exception handling, and change ownership."]
    ]}
    guardrails={[
      ["Roadmap transparency", "Salesforce, SAP, Oracle, Microsoft, and ServiceNow are named as target environments, not confirmed live connectors."],
      ["Technical verification", "Confirm APIs, authentication, permissions, data formats, and end-to-end tests for each integration."],
      ["Security and ownership", "Document data access, retention, service accounts, and system owners."],
      ["Change management", "Test in controlled environments and agree rollback, monitoring, and support procedures."]
    ]}
    faqs={[
      ["Are Salesforce, SAP, Oracle, Microsoft, and ServiceNow integrations live today?", "This page describes an integration roadmap. Do not assume a connector is available until its technical scope, testing, and production status are confirmed."],
      ["Can Run Audit replace our enterprise platforms?", "No. The intended role is to assess and improve workflows around existing systems, subject to verified integration capability."],
      ["What is needed before connecting a system?", "Confirm the supported interface, data scope, authentication, permissions, security requirements, test results, and accountable system owner."]
    ]}
  />;
}