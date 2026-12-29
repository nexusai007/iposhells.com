import { createHash } from "node:crypto";

export const AP_RULESET_VERSION = "ap-rules-1.0.0";
const APPROVAL_BOTTLENECK_DAYS = 5;
const MONEY_TOLERANCE = 0.01;

export type APSourceRecord = {
  source_id: string;
  period: string;
  invoice_date: string;
  due_date: string;
  vendor_id: string;
  invoice_number: string;
  currency: string;
  amount: string | number;
  po_amount?: string | number | null;
  po_required?: boolean;
  po_id?: string | null;
  receipt_id?: string | null;
  receipt_required?: boolean;
  approval_required?: boolean;
  approval_started_at?: string | null;
  approved_at?: string | null;
  paid_at?: string | null;
  outstanding_balance?: string | number | null;
  vendor_status?: string | null;
  evidence?: {
    po_available?: boolean;
    receipt_available?: boolean;
    approval_history_available?: boolean;
    payment_status_available?: boolean;
    vendor_master_available?: boolean;
    vendor_master_source_version_id?: string | null;
  };
};

export type APFinding = {
  finding_key: string;
  rule_id: string;
  category: string;
  severity: "low" | "medium" | "high";
  confidence: "high" | "medium";
  source_record_ids: string[];
  evidence: Record<string, string | number | boolean | null | string[]>;
  explanation: string;
  ruleset_version: string;
};

export type APEvidenceGap = {
  rule_id: string;
  source_record_id: string;
  reason: string;
};

export type APAnalysis = {
  ruleset_version: string;
  records_assessed: number;
  findings: APFinding[];
  evidence_gaps: APEvidenceGap[];
};

function amount(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function key(ruleId: string, ids: string[]): string {
  return createHash("sha256")
    .update(`${AP_RULESET_VERSION}|${ruleId}|${[...ids].sort().join("|")}`)
    .digest("hex");
}

export function analyzeAccountsPayable(
  records: APSourceRecord[],
  options: { asOfDate: string; approvalBottleneckDays?: number },
): APAnalysis {
  const findings: APFinding[] = [];
  const evidenceGaps: APEvidenceGap[] = [];
  const seenIds = new Set<string>();
  const thresholdDays = options.approvalBottleneckDays ?? APPROVAL_BOTTLENECK_DAYS;
  const asOf = validTime(options.asOfDate);
  if (asOf === null) throw new Error("A valid asOfDate is required.");

  const addFinding = (
    ruleId: string,
    category: string,
    severity: APFinding["severity"],
    confidence: APFinding["confidence"],
    ids: string[],
    evidence: APFinding["evidence"],
    explanation: string,
  ) => findings.push({
    finding_key: key(ruleId, ids),
    rule_id: ruleId,
    category,
    severity,
    confidence,
    source_record_ids: [...ids].sort(),
    evidence,
    explanation,
    ruleset_version: AP_RULESET_VERSION,
  });

  for (const record of records) {
    if (!record.source_id || seenIds.has(record.source_id)) {
      throw new Error("Every AP source record must have a unique, non-empty source_id.");
    }
    seenIds.add(record.source_id);
  }

  // Duplicate invoice candidates: same vendor, document number and currency.
  // Different amounts are a document conflict, not silently treated as savings.
  const duplicateGroups = new Map<string, APSourceRecord[]>();
  for (const record of records) {
    const vendor = record.vendor_id.trim().toLowerCase();
    const document = record.invoice_number.trim().toLowerCase();
    const currency = record.currency.trim().toUpperCase();
    if (!vendor || !document || !/^[A-Z]{3}$/.test(currency)) continue;
    const groupKey = [vendor, document, currency].join("|");
    duplicateGroups.set(groupKey, [...(duplicateGroups.get(groupKey) ?? []), record]);
  }
  for (const group of duplicateGroups.values()) {
    if (group.length < 2) continue;
    const ids = group.map((row) => row.source_id);
    const amounts = group.map((row) => amount(row.amount));
    if (amounts.some((value) => value === null)) {
      for (const row of group) evidenceGaps.push({
        rule_id: "AP_DUPLICATE_AMOUNT_COMPARISON",
        source_record_id: row.source_id,
        reason: "Duplicate-document candidates were found, but one or more invoice amounts are unavailable; conflict classification was withheld.",
      });
      continue;
    }
    const sameAmount = amounts.every((value) => Math.abs(value! - amounts[0]!) <= MONEY_TOLERANCE);
    addFinding(
      sameAmount ? "AP_DUPLICATE_INVOICE_CANDIDATE" : "AP_DUPLICATE_DOCUMENT_CONFLICT",
      sameAmount ? "duplicate_invoice" : "duplicate_document_conflict",
      "high",
      "high",
      ids,
      {
        vendor_id: group[0].vendor_id,
        invoice_number: group[0].invoice_number,
        currency: group[0].currency,
        source_record_ids: ids,
        amounts: amounts.map((value) => value === null ? "unknown" : value.toFixed(2)),
      },
      sameAmount
        ? "Multiple source records share the same vendor, invoice number, currency, and amount. Review source documents and payment state before determining exposure or loss."
        : "Multiple source records share the same vendor, invoice number, and currency but have different amounts. This is a document conflict requiring review, not a confirmed duplicate payment.",
    );
  }

  for (const row of records) {
    const evidence = row.evidence ?? {};

    if (row.po_required !== false) {
      if (evidence.po_available !== true || amount(row.po_amount) === null) {
        evidenceGaps.push({ rule_id: "AP_PO_AMOUNT_MATCH", source_record_id: row.source_id, reason: "Purchase-order amount evidence is unavailable or incomplete." });
      } else {
        const invoiceAmount = amount(row.amount);
        const poAmount = amount(row.po_amount);
        if (invoiceAmount !== null && poAmount !== null && Math.abs(invoiceAmount - poAmount) > MONEY_TOLERANCE) {
          addFinding("AP_PO_AMOUNT_MISMATCH", "po_amount_mismatch", "high", "high", [row.source_id], {
            invoice_amount: invoiceAmount.toFixed(2),
            purchase_order_amount: poAmount.toFixed(2),
            currency: row.currency,
            purchase_order_id: row.po_id ?? null,
            variance: (invoiceAmount - poAmount).toFixed(2),
          }, "Invoice amount differs from the linked purchase-order amount beyond the configured tolerance.");
        }
      }
    }

    if (row.receipt_required !== false) {
      if (evidence.receipt_available !== true) {
        evidenceGaps.push({ rule_id: "AP_RECEIPT_EVIDENCE", source_record_id: row.source_id, reason: "Receipt evidence availability has not been established." });
      } else if (!row.receipt_id) {
        addFinding("AP_MISSING_RECEIPT_EVIDENCE", "missing_receipt_evidence", "high", "high", [row.source_id], {
          purchase_order_id: row.po_id ?? null,
          receipt_id: null,
        }, "Receipt evidence was expected and the source indicates no linked receipt record.");
      }
    }

    if (row.approval_required !== false) {
      const start = validTime(row.approval_started_at);
      const approved = validTime(row.approved_at);
      if (evidence.approval_history_available !== true || start === null || approved === null) {
        evidenceGaps.push({ rule_id: "AP_APPROVAL_CYCLE_TIME", source_record_id: row.source_id, reason: "Approval history or valid approval timestamps are unavailable." });
      } else {
        const durationDays = (approved - start) / 86400000;
        if (durationDays > thresholdDays) {
          addFinding("AP_APPROVAL_BOTTLENECK", "approval_bottleneck", "medium", "high", [row.source_id], {
            approval_duration_days: Number(durationDays.toFixed(2)),
            threshold_days: thresholdDays,
          }, "Recorded approval duration exceeds the configured bottleneck threshold.");
        }
      }
    }

    if (evidence.payment_status_available !== true) {
      evidenceGaps.push({ rule_id: "AP_PAYMENT_TIMELINESS", source_record_id: row.source_id, reason: "Payment status evidence is unavailable." });
    } else {
      const due = validTime(row.due_date);
      const paid = validTime(row.paid_at);
      if (due === null) {
        evidenceGaps.push({ rule_id: "AP_PAYMENT_TIMELINESS", source_record_id: row.source_id, reason: "A valid due date is unavailable." });
      } else if (paid !== null && paid > due) {
        const daysLate = Math.ceil((paid - due) / 86400000);
        addFinding("AP_LATE_PAYMENT", "overdue_payment", "medium", "high", [row.source_id], {
          due_date: row.due_date,
          paid_at: row.paid_at!,
          days_late: daysLate,
          currency: row.currency,
        }, "Payment evidence shows settlement occurred after the recorded due date.");
      } else if (paid === null && asOf > due) {
        const balance = amount(row.outstanding_balance);
        if (balance !== null && balance < 0) {
          evidenceGaps.push({ rule_id: "AP_PAYMENT_TIMELINESS", source_record_id: row.source_id, reason: "Outstanding balance is negative or inconsistent; payment state cannot be safely classified." });
        } else if (balance !== null && balance <= MONEY_TOLERANCE) {
          evidenceGaps.push({ rule_id: "AP_PAYMENT_SETTLEMENT_DATE", source_record_id: row.source_id, reason: "The source shows a zero outstanding balance but does not provide a settlement date; late settlement cannot be assessed." });
        } else if (balance !== null || row.outstanding_balance === undefined) {
          const daysLate = Math.ceil((asOf - due) / 86400000);
          addFinding("AP_OVERDUE_UNPAID", "overdue_payment", "high", "high", [row.source_id], {
            due_date: row.due_date,
            as_of_date: options.asOfDate,
            days_overdue: daysLate,
            outstanding_balance: balance,
            currency: row.currency,
          }, "The invoice has a positive evidenced outstanding balance after its recorded due date.");
        } else {
          evidenceGaps.push({ rule_id: "AP_PAYMENT_TIMELINESS", source_record_id: row.source_id, reason: "Outstanding balance is unavailable; unpaid status cannot be established." });
        }
      }
    }

    if (evidence.vendor_master_available !== true) {
      evidenceGaps.push({ rule_id: "AP_VENDOR_MASTER_STATUS", source_record_id: row.source_id, reason: "Vendor master status evidence is unavailable." });
    } else if (row.vendor_status?.toLowerCase() === "inactive") {
      addFinding("AP_INACTIVE_VENDOR", "vendor_master_exception", "high", "high", [row.source_id], {
        vendor_id: row.vendor_id,
        vendor_status: row.vendor_status,
        vendor_master_source_version_id: evidence.vendor_master_source_version_id ?? null,
      }, "The invoice references a vendor whose available master record is marked inactive.");
    }
  }

  findings.sort((a, b) => a.rule_id.localeCompare(b.rule_id) || a.finding_key.localeCompare(b.finding_key));
  evidenceGaps.sort((a, b) => a.rule_id.localeCompare(b.rule_id) || a.source_record_id.localeCompare(b.source_record_id));
  return {
    ruleset_version: AP_RULESET_VERSION,
    records_assessed: records.length,
    findings,
    evidence_gaps: evidenceGaps,
  };
}
