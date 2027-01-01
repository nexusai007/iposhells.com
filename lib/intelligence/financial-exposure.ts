export type FinancialExposureTransaction = {
  entity_type: "Bill" | "Invoice";
  company_label?: string;
  source_record_id: string;
  source_version_id: string | null;
  currency: string | null;
  due_date: string | null;
  outstanding_balance: number | string | null;
};
export type FinancialExposureAccount = {
  company_label?: string;
  source_record_id: string;
  source_version_id: string | null;
  account_type: string | null;
  currency: string | null;
  current_balance: number | string | null;
};

function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function rounded(value: number): number { return Number(value.toFixed(2)); }

/** Source-backed working-capital view; never substitutes document total for missing Balance. */
export function buildFinancialExposure(input: {
  transactions: FinancialExposureTransaction[];
  accounts: FinancialExposureAccount[];
  asOf?: string;
  truncated?: boolean;
}) {
  const asOf = input.asOf ? new Date(input.asOf) : new Date();
  if (!Number.isFinite(asOf.getTime())) throw new Error("A valid financial-exposure reference time is required.");
  const buckets = new Map<string, {
    company_label: string; currency: string; receivables_outstanding: number; receivables_overdue: number;
    payables_outstanding: number; payables_overdue: number; reported_bank_account_balance: number;
    invoice_count: number; overdue_invoice_count: number; bill_count: number; overdue_bill_count: number;
    bank_account_count: number;
  }>();
  const getBucket = (companyLabel: string, currency: string) => {
    const key = companyLabel + "|" + currency;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { company_label: companyLabel, currency, receivables_outstanding: 0, receivables_overdue: 0, payables_outstanding: 0,
        payables_overdue: 0, reported_bank_account_balance: 0, invoice_count: 0, overdue_invoice_count: 0,
        bill_count: 0, overdue_bill_count: 0, bank_account_count: 0 };
      buckets.set(key, bucket);
    }
    return bucket;
  };
  let unknownBalanceCount = 0;
  let unknownCurrencyCount = 0;
  let sourceVersionsLinked = 0;
  let invoiceCount = 0;
  let billCount = 0;
  let bankAccountCount = 0;

  for (const transaction of input.transactions) {
    const isInvoice = transaction.entity_type === "Invoice";
    if (isInvoice) invoiceCount += 1; else billCount += 1;
    if (transaction.source_version_id) sourceVersionsLinked += 1;
    const currency = typeof transaction.currency === "string" ? transaction.currency.toUpperCase() : "";
    if (!/^[A-Z]{3}$/.test(currency)) { unknownCurrencyCount += 1; continue; }
    const bucket = getBucket(transaction.company_label?.trim() || "Unknown company", currency);
    if (isInvoice) bucket.invoice_count += 1; else bucket.bill_count += 1;
    const balance = numeric(transaction.outstanding_balance);
    if (balance === null) { unknownBalanceCount += 1; continue; }
    if (balance <= 0) continue;
    const due = transaction.due_date ? new Date(transaction.due_date) : null;
    const overdue = Boolean(due && Number.isFinite(due.getTime()) &&
      Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate()) <
      Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate()));
    if (isInvoice) {
      bucket.receivables_outstanding += balance;
      if (overdue) { bucket.receivables_overdue += balance; bucket.overdue_invoice_count += 1; }
    } else {
      bucket.payables_outstanding += balance;
      if (overdue) { bucket.payables_overdue += balance; bucket.overdue_bill_count += 1; }
    }
  }

  for (const account of input.accounts) {
    if (account.account_type !== "Bank") continue;
    bankAccountCount += 1;
    if (account.source_version_id) sourceVersionsLinked += 1;
    const currency = typeof account.currency === "string" ? account.currency.toUpperCase() : "";
    const balance = numeric(account.current_balance);
    if (!/^[A-Z]{3}$/.test(currency)) { unknownCurrencyCount += 1; continue; }
    if (balance === null) { unknownBalanceCount += 1; continue; }
    const bucket = getBucket(account.company_label?.trim() || "Unknown company", currency);
    bucket.reported_bank_account_balance += balance;
    bucket.bank_account_count += 1;
  }

  const currencyBreakdown = [...buckets.values()].map((bucket) => ({
    ...bucket,
    receivables_outstanding: rounded(bucket.receivables_outstanding),
    receivables_overdue: rounded(bucket.receivables_overdue),
    payables_outstanding: rounded(bucket.payables_outstanding),
    payables_overdue: rounded(bucket.payables_overdue),
    reported_bank_account_balance: rounded(bucket.reported_bank_account_balance),
    net_document_exposure: rounded(bucket.receivables_outstanding - bucket.payables_outstanding),
  })).sort((a, b) => a.company_label.localeCompare(b.company_label) || a.currency.localeCompare(b.currency));

  return {
    as_of: asOf.toISOString(),
    currency_breakdown: currencyBreakdown,
    coverage: {
      invoices_reviewed: invoiceCount, bills_reviewed: billCount, bank_accounts_reviewed: bankAccountCount,
      source_versions_linked: sourceVersionsLinked, missing_balance_or_currency: unknownBalanceCount + unknownCurrencyCount,
      truncated: input.truncated === true,
    },
    interpretation: "Receivables and payables use explicit QuickBooks outstanding Balance fields only; document totals are never assumed unpaid. Bank balances are QuickBooks-reported chart-of-accounts CurrentBalance values, not live bank-verified cash. Net document exposure is not a cash-flow forecast. Values remain separated by currency.",
  };
}
