export type EarlyWarningBill = {
  id: string; connection_id: string; company_label: string; source_record_id: string;
  source_version_id: string | null; vendor_reference: string | null; vendor_name: string;
  currency: string | null; due_date: string | null; outstanding_balance: number | string | null;
  observed_at: string | null;
};
export type EarlyWarningInvoice = {
  id: string; connection_id: string; company_label: string; source_record_id: string;
  source_version_id: string | null; customer_reference: string | null; currency: string | null;
  due_date: string | null; outstanding_balance: number | string | null; observed_at: string | null;
};
export type EarlyWarningConnection = { id: string; display_name: string | null; status: string; last_synced_at: string | null };
type VendorGroup = { currency: string; top_vendors: Array<{ vendor_reference: string; company_label: string; display_name: string; bill_count: number; share_percent: number }> };
export type EarlyWarning = {
  id: string; category: "accounts_payable" | "accounts_receivable" | "vendor_concentration" | "source_freshness" | "operational_exceptions" | "process_freshness";
  severity: "critical" | "high" | "medium" | "low"; title: string; summary: string; trigger: string;
  confidence: "deterministic"; classification: "rule_based_indicator"; review_required: true;
  source_refs: Array<{ connection_id: string; source_record_id?: string; source_version_id: string | null }>;
  observed_at: string; rule_version: "ap-early-warning-v1" | "ar-early-warning-v1" | "csv-operations-early-warning-v1";
};
function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null;
}
function stableId(parts: string[]): string { return parts.join(":").replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 180); }
function daysOverdue(dueDate: string, asOf: Date): number | null {
  const due = new Date(dueDate);
  if (!Number.isFinite(due.getTime())) return null;
  const dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  const currentDay = Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate());
  return Math.floor((currentDay - dueDay) / 86400000);
}
export function buildEarlyWarnings(input: {
  bills: EarlyWarningBill[]; invoices?: EarlyWarningInvoice[]; vendorConcentration: VendorGroup[]; connections: EarlyWarningConnection[]; asOf?: string;
}): EarlyWarning[] {
  const asOf = input.asOf ? new Date(input.asOf) : new Date();
  if (!Number.isFinite(asOf.getTime())) throw new Error("A valid early-warning reference time is required.");
  const observedAt = asOf.toISOString();
  const warnings: EarlyWarning[] = [];
  for (const bill of input.bills) {
    const balance = finiteNumber(bill.outstanding_balance);
    if (balance === null || balance <= 0 || !bill.due_date || !bill.currency) continue;
    const overdueDays = daysOverdue(bill.due_date, asOf);
    if (overdueDays === null) continue;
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

  for (const invoice of input.invoices || []) {
    const balance = finiteNumber(invoice.outstanding_balance);
    if (balance === null || balance <= 0 || !invoice.due_date || !invoice.currency) continue;
    const overdueDays = daysOverdue(invoice.due_date, asOf);
    if (overdueDays === null) continue;
    if (overdueDays <= 0) continue;
    const severity = overdueDays >= 30 ? "critical" : overdueDays >= 7 ? "high" : "medium";
    warnings.push({
      id: stableId(["ar-overdue", invoice.connection_id, invoice.source_record_id]),
      category: "accounts_receivable",
      severity,
      title: "Overdue customer invoice requires review",
      summary: "Customer reference " + (invoice.customer_reference || "unknown") + " has a recorded " + invoice.currency + " balance with a due date " + overdueDays + " days ago. This is an overdue receivable indicator, not a bad-debt conclusion or cash receipt forecast.",
      trigger: "Positive recorded invoice balance and due date more than " + overdueDays + " days before the reference date.",
      confidence: "deterministic", classification: "rule_based_indicator", review_required: true,
      source_refs: [{ connection_id: invoice.connection_id, source_record_id: invoice.source_record_id, source_version_id: invoice.source_version_id }],
      observed_at: invoice.observed_at || observedAt, rule_version: "ar-early-warning-v1",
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

export type OperationalCsvWarningRecord = {
  connection_id: string;
  source_record_id: string;
  source_version_id: string | null;
  status: string;
  owner: string | null;
  reason_code?: string | null;
  source_system?: string | null;
  source_updated_at: string | null;
  observed_at: string | null;
};

/**
 * Deterministic indicators from explicitly mapped operational CSV fields.
 * These are review prompts, not diagnoses, forecasts, or financial exposure.
 */
export function buildOperationalCsvWarnings(input: {
  records: OperationalCsvWarningRecord[];
  asOf?: string;
}): EarlyWarning[] {
  const asOf = input.asOf ? new Date(input.asOf) : new Date();
  if (!Number.isFinite(asOf.getTime())) throw new Error("A valid operational-warning reference time is required.");
  const observedAt = asOf.toISOString();
  const warnings: EarlyWarning[] = [];
  const exceptionSeverity: Record<string, "high" | "medium"> = {
    failed: "high",
    error: "high",
    blocked: "high",
    overdue: "high",
    rejected: "medium",
    exception: "medium",
  };
  const completedStatuses = new Set(["complete", "completed", "closed", "resolved", "done"]);

  // Cluster repeated exception signatures using only fields explicitly supplied
  // by the source. A cluster is an investigation lead, never an asserted cause.
  const exceptionGroups = new Map<string, { reasonCode: string | null; status: string; source: string; owner: string | null; records: OperationalCsvWarningRecord[] }>();
  for (const record of input.records) {
    const status = record.status.trim().toLowerCase();
    if (!exceptionSeverity[status]) continue;
    const reasonCode = record.reason_code?.trim() || null;
    const source = record.source_system?.trim() || record.connection_id;
    const owner = record.owner?.trim() || null;
    const key = reasonCode
      ? "reason:" + reasonCode.toLowerCase()
      : ["signature", status, source.toLowerCase(), (owner || "unassigned").toLowerCase()].join("|");
    const group = exceptionGroups.get(key) || { reasonCode, status, source, owner, records: [] };
    group.records.push(record);
    exceptionGroups.set(key, group);
  }
  for (const [key, group] of exceptionGroups) {
    if (group.records.length < 2) continue;
    const records = group.records.slice(0, 50);
    const sourceRefs = records.map((record) => ({
      connection_id: record.connection_id,
      source_record_id: record.source_record_id,
      source_version_id: record.source_version_id,
    }));
    warnings.push({
      id: stableId(["csv-operational-pattern", key]),
      category: "operational_exceptions",
      severity: records.some((record) => ["failed", "error", "blocked"].includes(record.status.trim().toLowerCase())) ? "high" : "medium",
      title: group.reasonCode
        ? "Recurring exception pattern: " + group.reasonCode
        : "Recurring exception pattern: " + group.status + " · " + group.source + " · " + (group.owner || "unassigned"),
      summary: group.reasonCode
        ? records.length + " source records share the source-provided reason code " + group.reasonCode + ". Review the underlying cases and confirm whether they have a common cause."
        : records.length + " source records share the same status, source and owner signature. This is a grouping for investigation, not a confirmed root-cause diagnosis.",
      trigger: group.reasonCode
        ? "The uploaded source contains the same non-empty reason_code/error_code on multiple exception records."
        : "Multiple exception records share a status, source-system label and owner value.",
      confidence: "deterministic",
      classification: "rule_based_indicator",
      review_required: true,
      source_refs: sourceRefs,
      observed_at: observedAt,
      rule_version: "csv-operations-early-warning-v1",
    });
  }

  for (const record of input.records) {
    const status = record.status.trim().toLowerCase();
    const sourceDate = record.source_updated_at ? new Date(record.source_updated_at) : null;
    const sourceDateValid = Boolean(sourceDate && Number.isFinite(sourceDate.getTime()));
    const ageDays = sourceDateValid ? Math.floor((asOf.getTime() - sourceDate!.getTime()) / 86400000) : null;
    const sourceRefs = [{
      connection_id: record.connection_id,
      source_record_id: record.source_record_id,
      source_version_id: record.source_version_id,
    }];
    const observed = record.observed_at && Number.isFinite(Date.parse(record.observed_at))
      ? record.observed_at
      : observedAt;

    if (exceptionSeverity[status]) {
      warnings.push({
        id: stableId(["csv-operational-status", record.connection_id, record.source_record_id, status]),
        category: "operational_exceptions",
        severity: exceptionSeverity[status],
        title: "Operational record is marked " + status,
        summary: "Source record " + record.source_record_id + " is marked " + status + ". Confirm its current state and the appropriate corrective action; the status alone does not establish root cause or financial impact.",
        trigger: "The uploaded source status field contains the value " + status + ".",
        confidence: "deterministic",
        classification: "rule_based_indicator",
        review_required: true,
        source_refs: sourceRefs,
        observed_at: observed,
        rule_version: "csv-operations-early-warning-v1",
      });
      if (!record.owner?.trim()) {
        warnings.push({
          id: stableId(["csv-operational-unassigned", record.connection_id, record.source_record_id]),
          category: "operational_exceptions",
          severity: "medium",
          title: "Operational exception has no recorded owner",
          summary: "Source record " + record.source_record_id + " is marked " + status + " but has no owner value. Confirm who is accountable for review.",
          trigger: "An exception status is present and the mapped owner field is blank.",
          confidence: "deterministic",
          classification: "rule_based_indicator",
          review_required: true,
          source_refs: sourceRefs,
          observed_at: observed,
          rule_version: "csv-operations-early-warning-v1",
        });
      }
    }

    if (ageDays !== null && ageDays > 90 && !completedStatuses.has(status)) {
      warnings.push({
        id: stableId(["csv-operational-stale", record.connection_id, record.source_record_id]),
        category: "process_freshness",
        severity: ageDays >= 180 ? "high" : "medium",
        title: "Operational record has an aging source timestamp",
        summary: "Source record " + record.source_record_id + " is marked " + (status || "unknown") + " and its source timestamp is " + ageDays + " days old. Confirm whether the record remains open and whether a newer export is available.",
        trigger: "The mapped source updated_at value is more than 90 days before the reference date.",
        confidence: "deterministic",
        classification: "rule_based_indicator",
        review_required: true,
        source_refs: sourceRefs,
        observed_at: observed,
        rule_version: "csv-operations-early-warning-v1",
      });
    }
  }

  const rank = { critical: 0, high: 1, medium: 2, low: 3 };
  return warnings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
}
