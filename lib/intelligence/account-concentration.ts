export type AccountAnalyticsSourceRecord = {
  entity_type: string;
  source_record_id: string;
  connection_id?: string;
  connection_label?: string;
  sync_run_id?: string;
  source_fingerprint?: string;
  source_version_id?: string;
  normalized_data: Record<string, unknown>;
};

export type AccountConcentrationRow = {
  account_reference: string;
  company_label: string;
  account_name: string;
  account_type: string | null;
  line_count: number;
  bill_count: number;
  amount_minor_units: number;
  share_percent: number;
  source_refs: Array<{ connection_id: string; source_record_id: string; source_fingerprint: string | null; source_version_id: string | null; sync_run_id: string | null; line_ids: string[] }>;
};

export type AccountConcentrationSummary = {
  currency: string;
  total_categorized_amount_minor_units: number;
  categorized_line_count: number;
  categorized_bill_count: number;
  account_count: number;
  uncategorized_bill_count: number;
  top_accounts: AccountConcentrationRow[];
};

type Aggregate = {
  currency: string;
  accountReference: string;
  connectionId: string;
  companyLabel: string;
  accountName: string;
  accountType: string | null;
  lineCount: number;
  billIds: Set<string>;
  amountMinorUnits: number;
  sourceRefs: AccountConcentrationRow["source_refs"];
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
 * Summarizes Bill line amounts assigned to AccountBasedExpenseLineDetail accounts.
 * Item-based lines are excluded until their Item-to-income/expense account mapping
 * is independently synchronized. Values remain recorded source amounts, not savings.
 */
export function buildAccountConcentration(records: AccountAnalyticsSourceRecord[]): AccountConcentrationSummary[] {
  const accountMasters = new Map(records.filter((record) => record.entity_type === "Account")
    .map((record) => [[text(record.connection_id) || "default", record.source_record_id].join("|"), record.normalized_data]));
  const groups = new Map<string, Aggregate>();
  const billsWithUncategorizedLines = new Set<string>();

  for (const record of records) {
    if (record.entity_type !== "Bill") continue;
    const connectionId = text(record.connection_id) || "default";
    const billKey = connectionId + "|" + record.source_record_id;
    const data = record.normalized_data;
    const currency = text(data.currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      billsWithUncategorizedLines.add(billKey);
      continue;
    }
    const lines = Array.isArray(data.lines) ? data.lines : [];
    for (const value of lines) {
      if (!value || typeof value !== "object") continue;
      const line = value as Record<string, unknown>;
      if (line.detail_type === "ItemBasedExpenseLineDetail") { billsWithUncategorizedLines.add(billKey); continue; }
      if (line.detail_type !== "AccountBasedExpenseLineDetail") continue;
      const accountReference = text(line.account_ref);
      const amount = minorUnits(line.amount, currency);
      if (!accountReference || amount === null) {
        billsWithUncategorizedLines.add(billKey);
        continue;
      }
      const key = [currency, connectionId, accountReference].join("|");
      const master = accountMasters.get([connectionId, accountReference].join("|"));
      const companyLabel = text(record.connection_label) || "QuickBooks company " + connectionId.slice(0, 8);
      const aggregate = groups.get(key) || {
        currency,
        accountReference,
        connectionId,
        companyLabel,
        accountName: text(master?.name) || text(line.account_name) || "Account " + accountReference,
        accountType: text(master?.account_type) || null,
        lineCount: 0,
        billIds: new Set<string>(),
        amountMinorUnits: 0,
        sourceRefs: [],
      };
      aggregate.lineCount += 1;
      aggregate.billIds.add(billKey);
      aggregate.amountMinorUnits += amount;
      if (!Number.isSafeInteger(aggregate.amountMinorUnits)) throw new Error("Account amount aggregation exceeded the safe integer range.");
      if (aggregate.sourceRefs.length < 25) {
        const existing = aggregate.sourceRefs.find((item) => item.connection_id === connectionId && item.source_record_id === record.source_record_id);
        if (existing) {
          const lineId = text(line.line_id);
          if (lineId && !existing.line_ids.includes(lineId)) existing.line_ids.push(lineId);
        } else {
          aggregate.sourceRefs.push({
            connection_id: connectionId,
            source_record_id: record.source_record_id,
            source_fingerprint: text(record.source_fingerprint) || null,
            source_version_id: text(record.source_version_id) || null,
            sync_run_id: text(record.sync_run_id) || null,
            line_ids: text(line.line_id) ? [text(line.line_id)] : [],
          });
        }
      }
      groups.set(key, aggregate);
    }
    if (!lines.length) billsWithUncategorizedLines.add(billKey);
  }

  const byCurrency = new Map<string, Aggregate[]>();
  for (const value of groups.values()) byCurrency.set(value.currency, [...(byCurrency.get(value.currency) || []), value]);
  return [...byCurrency.entries()].map(([currency, accounts]) => {
    const total = accounts.reduce((sum, item) => sum + item.amountMinorUnits, 0);
    if (!Number.isSafeInteger(total)) throw new Error("Account concentration total exceeded the safe integer range.");
    const ranked = [...accounts].sort((a, b) => b.amountMinorUnits - a.amountMinorUnits || a.accountName.localeCompare(b.accountName));
    return {
      currency,
      total_categorized_amount_minor_units: total,
      categorized_line_count: accounts.reduce((sum, item) => sum + item.lineCount, 0),
      categorized_bill_count: new Set(accounts.flatMap((item) => [...item.billIds])).size,
      account_count: accounts.length,
      uncategorized_bill_count: [...billsWithUncategorizedLines].filter((key) => {
        const bill = records.find((item) => item.entity_type === "Bill" && ((text(item.connection_id) || "default") + "|" + item.source_record_id) === key);
        return bill && text(bill.normalized_data.currency).toUpperCase() === currency;
      }).length,
      top_accounts: ranked.slice(0, 10).map((item) => ({
        account_reference: item.accountReference,
        company_label: item.companyLabel,
        account_name: item.accountName,
        account_type: item.accountType,
        line_count: item.lineCount,
        bill_count: item.billIds.size,
        amount_minor_units: item.amountMinorUnits,
        share_percent: total > 0 ? Number((item.amountMinorUnits / total * 100).toFixed(2)) : 0,
        source_refs: item.sourceRefs,
      })),
    };
  }).sort((a, b) => a.currency.localeCompare(b.currency));
}

export type AccountConcentrationReviewCandidate = {
  currency: string;
  account_reference: string;
  company_label: string;
  account_name: string;
  account_type: string | null;
  bill_count: number;
  amount_minor_units: number;
  share_percent: number;
  source_refs: AccountConcentrationRow["source_refs"];
};

/**
 * A high concentration is a review candidate, not proof of waste or a savings estimate.
 * The default threshold requires at least 35% of categorized bill-line spend and three bills.
 */
export function buildAccountConcentrationReviewCandidates(
  summaries: AccountConcentrationSummary[],
  minimumSharePercent = 35,
  minimumBillCount = 3,
): AccountConcentrationReviewCandidate[] {
  if (!Number.isFinite(minimumSharePercent) || minimumSharePercent <= 0 || minimumSharePercent > 100) {
    throw new Error("A valid category review concentration threshold is required.");
  }
  if (!Number.isInteger(minimumBillCount) || minimumBillCount < 1) {
    throw new Error("A positive whole-number bill threshold is required.");
  }
  return summaries.flatMap((summary) => summary.top_accounts
    .filter((account) => account.share_percent >= minimumSharePercent && account.bill_count >= minimumBillCount)
    .map((account) => ({
      currency: summary.currency,
      account_reference: account.account_reference,
      company_label: account.company_label,
      account_name: account.account_name,
      account_type: account.account_type,
      bill_count: account.bill_count,
      amount_minor_units: account.amount_minor_units,
      share_percent: account.share_percent,
      source_refs: account.source_refs,
    })))
    .sort((a, b) => b.share_percent - a.share_percent || b.amount_minor_units - a.amount_minor_units);
}
