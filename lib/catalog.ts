export const PLANS = [
  {
    id: "core-ops-controls",
    name: "Core Ops & Controls",
    monthlyUsd: 249,
    annualUsd: 2490,
    workflowIds: [
      "operational-status-broadcasting",
      "sla-monitoring-alerts",
      "ticket-triage-routing",
      "audit-log-aggregation"
    ]
  },
  {
    id: "finance-data-governance",
    name: "Finance, Data & Governance",
    monthlyUsd: 699,
    annualUsd: 6990,
    workflowIds: [
      "operational-status-broadcasting",
      "sla-monitoring-alerts",
      "ticket-triage-routing",
      "audit-log-aggregation",
      "data-validation-cleansing",
      "analytics-feed-preparation",
      "multi-system-sync",
      "policy-violation-detection",
      "compliance-report-generation"
    ]
  },
  {
    id: "enterprise-suite",
    name: "Enterprise Suite",
    monthlyUsd: 1199,
    annualUsd: 11990,
    workflowIds: [
      "operational-status-broadcasting",
      "sla-monitoring-alerts",
      "ticket-triage-routing",
      "audit-log-aggregation",
      "data-validation-cleansing",
      "analytics-feed-preparation",
      "multi-system-sync",
      "policy-violation-detection",
      "compliance-report-generation",
      "lead-enrichment-scoring",
      "competitive-landscape-tracker",
      "market-signal-monitoring",
      "account-intelligence-pipeline",
      "account-based-outreach-pipeline",
      "autonomous-outbound-engine"
    ]
  }
] as const;

export type BillingInterval = "month" | "year";
export function getPlan(id: string) {
  return PLANS.find((plan) => plan.id === id);
}
