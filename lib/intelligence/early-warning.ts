export type EarlyWarningBill = {
  id: string; connection_id: string; company_label: string; source_record_id: string;
  source_version_id: string | null; vendor_reference: string | null; vendor_name: string;
  currency: string | null; due_date: string | null; outstanding_balance: number | string | null;
  observed_at: string | null;
};
export type EarlyWarningConnection = { id: string; display_name: string | null; status: string; last_synced_at: string | null };
type VendorGroup = { currency: string; top_vendors: Array<{ vendor_reference: string; company_label: string; display_name: string; bill_count: number; share_percent: number }> };
export type EarlyWarning = {
  id: string; category: "accounts_payable" | "vendor_concentration" | "source_freshness";
  severity: "critical" | "high" | "medium" | "low"; title: string; summary: string; trigger: string;
  confidence: "deterministic"; classification: "rule_based_indicator"; review_required: true;
  source_refs: Array<{ connection_id: string; source_record_id?: string; source_version_id: string | null }>;
  observed_at: string; rule_version: "ap-early-warning-v1";
};
function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null;
}
function stableId(parts: string[]): string { return parts.join(":").replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 180); }
export function buildEarlyWarnings(input: {
  bills: EarlyWarningBill[]; vendorConcentration: VendorGroup[]; connections: EarlyWarningConnection[]; asOf?: string;
}): EarlyWarning[] {
  const asOf = input.asOf ? new Date(input.asOf) : new Date();
  if (!Number.isFinite(asOf.getTime())) throw new Error("A valid early-warning reference time is required.");
  const observedAt = asOf.toISOString();
  const warnings: EarlyWarning[] = [];
  for (const bill of input.bills) {
    const balance = finiteNumber(bill.outstanding_balance);
    if (balance === null || balance <= 0 || !bill.due_date || !bill.currency) continue;
    const due = new Date(bill.due_date);
    if (!Number.isFinite(due.getTime())) continue;
    const overdueDays = Math.floor((asOf.getTime() - due.getTime()) / 86400000);
    if (overdueDays <= 0) continue;
    const severity = overdueDays >= 30 ? "critical" : overdueDays >= 7 ? "high" : "medium";
    warnings.push({
      id: stableId(["ap-overdue", bill.connection_id, bill.source_record_id]), category: "accounts_payable", severity,
      title: "Overdue supplier bill requires review",
      summary: bill.vendor_name + " has an outstanding " + bill.currency + " balance with a due date " + overdueDays + " days ago. This is an observed overdue balance, not proof of a missed payment or penalty.",
      trigger: "Positive recorded balance and due date more than " + overdueDays + " days before the reference date.",
      confidence: "deterministic", classification: "rule_based_indicator", review_required: true,
      source_refs: [{ connection_id: bill.connection_id, source_record_id: bill.source_record_id, source_version_id: bill.source_version_id }],
      observed_at: bill.observed_at || observedAt, rule_version: "ap-early-warning-v1",
    });
  }
  for (const group of input.vendorConcentration) {
    for (const vendor of group.top_vendors) {
      if (vendor.share_percent < 50 || vendor.bill_count < 3) continue;
      const matching = input.bills.filter((bill) => bill.currency === group.currency && bill.vendor_reference === vendor.vendor_reference && bill.company_label === vendor.company_label);
      warnings.push({
        id: stableId(["vendor-concentration", group.currency, vendor.company_label, vendor.vendor_reference]),
        category: "vendor_concentration", severity: vendor.share_percent >= 70 ? "high" : "medium",
        title: "Supplier spend concentration merits review",
        summary: vendor.display_name + " represents " + vendor.share_percent + "% of recorded " + group.currency + " bill value across " + vendor.bill_count + " bills in " + vendor.company_label + ". This is concentration exposure, not a finding of misconduct or dependency.",
        trigger: "One supplier accounts for at least 50% of recorded bill value and at least three bills are present in the same currency and company.",
        confidence: "deterministic", classification: "rule_based_indicator", review_required: true,
        source_refs: matching.map((bill) => ({ connection_id: bill.connection_id, source_record_id: bill.source_record_id, source_version_id: bill.source_version_id })),
        observed_at: observedAt, rule_version: "ap-early-warning-v1",
      });
    }
  }
  for (const connection of input.connections) {
    if (!connection.last_synced_at) continue;
    const lastSync = new Date(connection.last_synced_at);
    if (!Number.isFinite(lastSync.getTime())) continue;
    const ageDays = Math.floor((asOf.getTime() - lastSync.getTime()) / 86400000);
    if (ageDays < 7) continue;
    warnings.push({
      id: stableId(["source-stale", connection.id]), category: "source_freshness", severity: ageDays >= 14 ? "high" : "medium",
      title: "Connected source data may be stale",
      summary: (connection.display_name || "QuickBooks company") + " last synchronized " + ageDays + " days ago. Current indicators may not reflect recent activity.",
      trigger: "Last successful synchronization is at least " + ageDays + " days old.",
      confidence: "deterministic", classification: "rule_based_indicator", review_required: true,
      source_refs: [], observed_at: observedAt, rule_version: "ap-early-warning-v1",
    });
  }
  const rank = { critical: 0, high: 1, medium: 2, low: 3 };
  return warnings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
}
