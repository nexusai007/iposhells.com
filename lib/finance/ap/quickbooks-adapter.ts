import type { APSourceRecord } from "./analyze.ts";

export type QuickBooksBillRecord = {
  id: string;
  connection_id: string;
  sync_run_id: string;
  entity_type: string;
  source_record_id: string;
  source_fingerprint: string;
  source_version_id?: string;
  normalized_data: Record<string, unknown>;
};

function textValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function numericValue(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Maps only the QuickBooks Bill contract produced by normalizeQuickBooksRecord.
 * Purchase is deliberately excluded: a QBO Purchase is not a purchase order.
 * QBO Bill records do not currently carry PO, goods-receipt, approval-history,
 * vendor-master lifecycle, or settlement-date evidence in RunAudit's normalized
 * contract. Those controls therefore remain evidence gaps, not negative findings.
 */
export function mapQuickBooksBillsToAP(records: QuickBooksBillRecord[]): APSourceRecord[] {
  const vendors = new Map(records.filter((record) => record.entity_type === "Vendor")
    .map((record) => [record.source_record_id, record]));
  return records
    .filter((record) => record.entity_type === "Bill")
    .map((record) => {
      const data = record.normalized_data;
      const transactionDate = textValue(data.transaction_date);
      const balance = numericValue(data.balance);
      const vendor = vendors.get(textValue(data.vendor_ref));
      const vendorActive = vendor?.normalized_data.active;
      const vendorMasterAvailable = typeof vendorActive === "boolean";
      return {
        source_id: record.source_version_id ?? record.id,
        period: transactionDate.slice(0, 7),
        invoice_date: transactionDate,
        due_date: textValue(data.due_date),
        vendor_id: textValue(data.vendor_ref),
        invoice_number: textValue(data.document_number),
        currency: textValue(data.currency).toUpperCase(),
        amount: numericValue(data.total_amount) ?? "",
        outstanding_balance: balance,
        po_required: true,
        receipt_required: true,
        approval_required: true,
        paid_at: null,
        vendor_status: vendorMasterAvailable ? (vendorActive ? "active" : "inactive") : null,
        evidence: {
          po_available: false,
          receipt_available: false,
          approval_history_available: false,
          payment_status_available: balance !== null && balance >= 0,
          vendor_master_available: vendorMasterAvailable,
          vendor_master_source_version_id: vendor?.source_version_id ?? null,
        },
      };
    });
}
