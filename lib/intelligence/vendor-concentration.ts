export type VendorAnalyticsSourceRecord = {
  entity_type: string;
  source_record_id: string;
  normalized_data: Record<string, unknown>;
};

export type VendorConcentrationRow = {
  vendor_reference: string;
  display_name: string;
  active: boolean | null;
  bill_count: number;
  amount_minor_units: number;
  share_percent: number;
};

export type VendorConcentrationSummary = {
  currency: string;
  total_bill_amount_minor_units: number;
  bill_count: number;
  vendor_count: number;
  top_vendors: VendorConcentrationRow[];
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
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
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
export function buildVendorConcentration(records: VendorAnalyticsSourceRecord[]): VendorConcentrationSummary[] {
  const vendorMasters = new Map(records.filter((record) => record.entity_type === "Vendor")
    .map((record) => [record.source_record_id, record.normalized_data]));
  const groups = new Map<string, {
    currency: string;
    vendorReference: string;
    displayName: string;
    active: boolean | null;
    amountMinorUnits: number;
    billCount: number;
  }>();

  for (const record of records) {
    if (record.entity_type !== "Bill") continue;
    const data = record.normalized_data;
    const vendorReference = text(data.vendor_ref);
    const currency = text(data.currency).toUpperCase();
    if (!vendorReference || !/^[A-Z]{3}$/.test(currency)) continue;
    const amount = minorUnits(data.total_amount, currency);
    if (amount === null) continue;
    const key = currency + "|" + vendorReference;
    const master = vendorMasters.get(vendorReference);
    const displayName = text(master?.display_name) || "Vendor " + vendorReference;
    const active = typeof master?.active === "boolean" ? master.active : null;
    const existing = groups.get(key);
    if (existing) {
      existing.amountMinorUnits += amount;
      existing.billCount += 1;
      if (!Number.isSafeInteger(existing.amountMinorUnits)) throw new Error("Vendor amount aggregation exceeded the safe integer range.");
    } else {
      groups.set(key, { currency, vendorReference, displayName, active, amountMinorUnits: amount, billCount: 1 });
    }
  }

  const byCurrency = new Map<string, typeof groups extends Map<string, infer V> ? V[] : never>();
  for (const item of groups.values()) byCurrency.set(item.currency, [...(byCurrency.get(item.currency) || []), item]);

  return [...byCurrency.entries()].map(([currency, vendors]) => {
    const total = vendors.reduce((sum, vendor) => sum + vendor.amountMinorUnits, 0);
    if (!Number.isSafeInteger(total)) throw new Error("Vendor concentration total exceeded the safe integer range.");
    const ranked = [...vendors].sort((a, b) => b.amountMinorUnits - a.amountMinorUnits || a.vendorReference.localeCompare(b.vendorReference));
    return {
      currency,
      total_bill_amount_minor_units: total,
      bill_count: vendors.reduce((sum, vendor) => sum + vendor.billCount, 0),
      vendor_count: vendors.length,
      top_vendors: ranked.slice(0, 10).map((vendor) => ({
        vendor_reference: vendor.vendorReference,
        display_name: vendor.displayName,
        active: vendor.active,
        bill_count: vendor.billCount,
        amount_minor_units: vendor.amountMinorUnits,
        share_percent: total > 0 ? Number((vendor.amountMinorUnits / total * 100).toFixed(2)) : 0,
      })),
    };
  }).sort((a, b) => a.currency.localeCompare(b.currency));
}
