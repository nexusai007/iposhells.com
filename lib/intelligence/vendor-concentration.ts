export type VendorAnalyticsSourceRecord = {
  entity_type: string;
  source_record_id: string;
  connection_id?: string;
  connection_label?: string;
  normalized_data: Record<string, unknown>;
};

export type VendorConcentrationRow = {
  vendor_reference: string;
  company_label: string;
  display_name: string;
  active: boolean | null;
  bill_count: number;
  amount_minor_units: number;
  share_percent: number;
  outstanding_minor_units: number;
  overdue_minor_units: number;
  bills_with_known_balance: number;
};

export type VendorConcentrationSummary = {
  currency: string;
  total_bill_amount_minor_units: number;
  bill_count: number;
  vendor_count: number;
  outstanding_balance_minor_units: number;
  overdue_balance_minor_units: number;
  bills_with_known_balance: number;
  bills_with_unknown_balance: number;
  top_vendors: VendorConcentrationRow[];
};

type VendorAggregate = {
  currency: string;
  vendorReference: string;
  connectionId: string;
  companyLabel: string;
  displayName: string;
  active: boolean | null;
  amountMinorUnits: number;
  billCount: number;
  outstandingMinorUnits: number;
  overdueMinorUnits: number;
  billsWithKnownBalance: number;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function minorUnits(value: unknown, currency: string): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  try {
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    const result = Math.round(amount * (10 ** digits));
    return Number.isSafeInteger(result) ? result : null;
  } catch {
    return null;
  }
}

/**
 * Summarizes normalized QuickBooks Bill document amounts by currency and vendor.
 * This is recorded bill volume, not cash paid, realized savings, or a forecast.
 * No currency conversion is performed.
 */
export function buildVendorConcentration(records: VendorAnalyticsSourceRecord[], asOfDate = new Date().toISOString()): VendorConcentrationSummary[] {
  const asOf = Date.parse(asOfDate);
  if (!Number.isFinite(asOf)) throw new Error("A valid as-of timestamp is required.");
  const vendorMasters = new Map(records.filter((record) => record.entity_type === "Vendor")
    .map((record) => [[text(record.connection_id) || "default", record.source_record_id].join("|"), record.normalized_data]));
  const groups = new Map<string, VendorAggregate>();

  for (const record of records) {
    if (record.entity_type !== "Bill") continue;
    const data = record.normalized_data;
    const vendorReference = text(data.vendor_ref);
    const currency = text(data.currency).toUpperCase();
    if (!vendorReference || !/^[A-Z]{3}$/.test(currency)) continue;
    const amount = minorUnits(data.total_amount, currency);
    if (amount === null) continue;
    const balance = minorUnits(data.balance, currency);
    const dueAt = Date.parse(text(data.due_date));
    const outstanding = balance ?? 0;
    const overdue = balance !== null && balance > 0 && Number.isFinite(dueAt) && dueAt < asOf ? balance : 0;
    const connectionId = text(record.connection_id) || "default";
    const companyLabel = text(record.connection_label) || (connectionId === "default" ? "QuickBooks company" : "QuickBooks company " + connectionId.slice(0, 8));
    const key = [currency, connectionId, vendorReference].join("|");
    const master = vendorMasters.get([connectionId, vendorReference].join("|"));
    const displayName = text(master?.display_name) || "Vendor " + vendorReference;
    const active = typeof master?.active === "boolean" ? master.active : null;
    const existing = groups.get(key);
    if (existing) {
      existing.amountMinorUnits += amount;
      existing.billCount += 1;
      existing.outstandingMinorUnits += outstanding;
      existing.overdueMinorUnits += overdue;
      if (balance !== null) existing.billsWithKnownBalance += 1;
      if (![existing.amountMinorUnits, existing.outstandingMinorUnits, existing.overdueMinorUnits].every(Number.isSafeInteger)) {
        throw new Error("Vendor amount aggregation exceeded the safe integer range.");
      }
    } else {
      groups.set(key, {
        currency, vendorReference, connectionId, companyLabel, displayName, active, amountMinorUnits: amount, billCount: 1,
        outstandingMinorUnits: outstanding, overdueMinorUnits: overdue, billsWithKnownBalance: balance === null ? 0 : 1,
      });
    }
  }

  const byCurrency = new Map<string, VendorAggregate[]>();
  for (const item of groups.values()) byCurrency.set(item.currency, [...(byCurrency.get(item.currency) || []), item]);

  return [...byCurrency.entries()].map(([currency, vendors]) => {
    const total = vendors.reduce((sum, vendor) => sum + vendor.amountMinorUnits, 0);
    const outstandingTotal = vendors.reduce((sum, vendor) => sum + vendor.outstandingMinorUnits, 0);
    const overdueTotal = vendors.reduce((sum, vendor) => sum + vendor.overdueMinorUnits, 0);
    const knownBalanceBills = vendors.reduce((sum, vendor) => sum + vendor.billsWithKnownBalance, 0);
    const totalBills = vendors.reduce((sum, vendor) => sum + vendor.billCount, 0);
    if (![total, outstandingTotal, overdueTotal].every(Number.isSafeInteger)) throw new Error("Vendor concentration total exceeded the safe integer range.");
    const ranked = [...vendors].sort((a, b) => b.amountMinorUnits - a.amountMinorUnits || a.vendorReference.localeCompare(b.vendorReference));
    return {
      currency,
      total_bill_amount_minor_units: total,
      bill_count: vendors.reduce((sum, vendor) => sum + vendor.billCount, 0),
      vendor_count: vendors.length,
      outstanding_balance_minor_units: outstandingTotal,
      overdue_balance_minor_units: overdueTotal,
      bills_with_known_balance: knownBalanceBills,
      bills_with_unknown_balance: totalBills - knownBalanceBills,
      top_vendors: ranked.slice(0, 10).map((vendor) => ({
        vendor_reference: vendor.vendorReference,
        company_label: vendor.companyLabel,
        display_name: vendor.displayName,
        active: vendor.active,
        bill_count: vendor.billCount,
        amount_minor_units: vendor.amountMinorUnits,
        share_percent: total > 0 ? Number((vendor.amountMinorUnits / total * 100).toFixed(2)) : 0,
        outstanding_minor_units: vendor.outstandingMinorUnits,
        overdue_minor_units: vendor.overdueMinorUnits,
        bills_with_known_balance: vendor.billsWithKnownBalance,
      })),
    };
  }).sort((a, b) => a.currency.localeCompare(b.currency));
}
