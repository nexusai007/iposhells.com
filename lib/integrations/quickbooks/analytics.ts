export type QuickBooksAuditRecord = {
  id: string;
  connection_id: string;
  sync_run_id: string;
  entity_type: string;
  source_record_id: string;
  normalized_data: Record<string, unknown>;
  source_metadata: Record<string, unknown>;
  source_fingerprint: string;
  source_version_id?: string;
  source_version_created_at?: string;
};

export type QuickBooksFinding = {
  severity: "high" | "medium" | "low";
  category: string;
  title: string;
  description: string;
  evidence: Record<string, unknown>;
  recommendation: {
    priority: "high" | "medium" | "low";
    title: string;
    description: string;
    expected_outcome: string;
  };
};

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function num(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function sourceRef(record: QuickBooksAuditRecord) {
  return {
    provider: "quickbooks",
    connection_id: record.connection_id,
    sync_run_id: record.sync_run_id,
    entity_type: record.entity_type,
    source_record_id: record.source_record_id,
    source_fingerprint: record.source_fingerprint,
    source_version_id: record.source_version_id ?? null,
    source_version_created_at: record.source_version_created_at ?? null,
  };
}

export function buildQuickBooksFindings(
  records: QuickBooksAuditRecord[],
  now = Date.now(),
): QuickBooksFinding[] {
  const findings: QuickBooksFinding[] = [];
  const bills = records.filter((record) => record.entity_type === "Bill" || record.entity_type === "Purchase");
  const groups = new Map<string, QuickBooksAuditRecord[]>();

  for (const record of bills) {
    const data = record.normalized_data;
    const vendor = str(data.vendor_ref);
    const document = str(data.document_number);
    const amount = num(data.total_amount);
    const currency = str(data.currency);
    if (!vendor || !document || amount === null || !currency) continue;
    const key = [record.entity_type, vendor, document.toLowerCase(), amount.toFixed(2), currency].join("|");
    groups.set(key, [...(groups.get(key) || []), record]);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0].normalized_data;
    const amount = num(first.total_amount) || 0;
    const currency = str(first.currency);
    const exposure = Number((amount * (group.length - 1)).toFixed(2));
    findings.push({
      severity: "high",
      category: "duplicate_payment_risk",
      title: "Potential duplicate supplier document",
      description: `${group.length} supplier records share the same vendor reference, document number, amount and currency. This is a potential duplicate-payment risk and requires review before payment or adjustment.`,
      evidence: {
        method: "Exact match on vendor reference, document number, total amount and currency",
        calculation: `Potential duplicate exposure = ${amount.toFixed(2)} ${currency} × (${group.length} - 1) = ${exposure.toFixed(2)} ${currency}`,
        amount_at_risk: exposure,
        currency,
        assumptions: ["Matching source identifiers are a review signal, not proof of duplicate payment."],
        confidence: "high",
        source_refs: group.map(sourceRef),
      },
      recommendation: {
        priority: "high",
        title: "Review potential duplicate supplier documents",
        description: "Compare the linked QuickBooks records and payment history before approving, paying or adjusting any matching supplier document.",
        expected_outcome: "Reduce duplicate-payment exposure and preserve a documented review trail.",
      },
    });
  }

  const overdue = records.filter((record) => record.entity_type === "Invoice").filter((record) => {
    const due = Date.parse(str(record.normalized_data.due_date));
    const balance = num(record.normalized_data.balance) || 0;
    return Number.isFinite(due) && due < now && balance > 0;
  });
  if (overdue.length) {
    const byCurrency = new Map<string, number>();
    for (const record of overdue) {
      const currency = str(record.normalized_data.currency);
      const balance = num(record.normalized_data.balance) || 0;
      if (currency) byCurrency.set(currency, (byCurrency.get(currency) || 0) + balance);
    }
    findings.push({
      severity: overdue.length >= 5 ? "high" : "medium",
      category: "receivables_follow_up",
      title: "Overdue customer invoices require follow-up",
      description: `${overdue.length} invoices have a due date before the analysis date and a positive outstanding balance.`,
      evidence: {
        method: "Invoice due date before analysis timestamp and outstanding balance greater than zero",
        calculation: "Outstanding balance aggregated by the transaction currency; no currency conversion or projected collection is assumed.",
        outstanding_by_currency: Object.fromEntries([...byCurrency.entries()].map(([currency, amount]) => [currency, Number(amount.toFixed(2))])),
        analysis_timestamp: new Date(now).toISOString(),
        assumptions: ["An overdue balance is not a confirmed bad debt or guaranteed recoverable amount."],
        confidence: "high",
        source_refs: overdue.map(sourceRef),
      },
      recommendation: {
        priority: overdue.length >= 5 ? "high" : "medium",
        title: "Review and prioritize overdue receivables",
        description: "Validate invoice status and payment receipts, then prioritize customer follow-up using the original invoice and balance evidence.",
        expected_outcome: "Improve receivables visibility and reduce avoidable collection delays.",
      },
    });
  }

  return findings;
}
