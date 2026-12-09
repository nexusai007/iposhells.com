import { STRIPE_PAYMENT_LINKS } from "@/lib/stripe-payment-links";

export const PLANS = [
  {
    id: "core-ops-controls",
    name: "Core Ops & Controls",
    monthlyUsd: STRIPE_PAYMENT_LINKS["core-ops-controls"].month.amount,
    annualUsd: STRIPE_PAYMENT_LINKS["core-ops-controls"].year.amount,
    workflowIds: [
      "csv-data-screening",
      "operational-status-broadcasting",
      "sla-monitoring-alerts",
      "ticket-triage-routing",
      "audit-log-aggregation"
    ]
  },
  {
    id: "finance-data-governance",
    name: "Finance, Data & Governance",
    monthlyUsd: STRIPE_PAYMENT_LINKS["finance-data-governance"].month.amount,
    annualUsd: STRIPE_PAYMENT_LINKS["finance-data-governance"].year.amount,
    workflowIds: [
      "csv-data-screening",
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
    monthlyUsd: STRIPE_PAYMENT_LINKS["enterprise-suite"].month.amount,
    annualUsd: STRIPE_PAYMENT_LINKS["enterprise-suite"].year.amount,
    workflowIds: [
      "csv-data-screening",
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
