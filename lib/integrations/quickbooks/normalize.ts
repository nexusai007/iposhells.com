import { createHash } from "node:crypto";

export type QuickBooksEntity = "Account" | "Invoice" | "Bill" | "Purchase" | "Vendor" | "Department" | "Class";

export type NormalizedQuickBooksRecord = {
  sourceRecordId: string;
  sourceUpdatedAt: string | null;
  recordStatus: "normalized" | "quarantined" | "deleted" | "archived";
  normalizedData: Record<string, unknown>;
  sourceMetadata: Record<string, unknown>;
  sourceFingerprint: string;
  quarantineReason: string | null;
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function parseQuickBooksNumericValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function validDate(value: unknown): string | null {
  const raw = stringValue(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const ACCOUNT_TYPES = new Set([
  "Bank", "Accounts Receivable", "Other Current Asset", "Fixed Asset",
  "Other Asset", "Accounts Payable", "Credit Card", "Other Current Liability",
  "Long Term Liability", "Equity", "Income", "Other Income",
  "Cost of Goods Sold", "Expense", "Other Expense",
]);

export function normalizeQuickBooksRecord(
  entity: QuickBooksEntity,
  rawValue: unknown,
  realmId: string,
  homeCurrency: string | null = null,
): NormalizedQuickBooksRecord {
  const raw = object(rawValue);
  const meta = object(raw.MetaData);
  const sourceUpdatedAt = validDate(meta.LastUpdatedTime);
  const sourceId = stringValue(raw.Id);
  const amount = parseQuickBooksNumericValue(raw.TotalAmt);
  const balance = parseQuickBooksNumericValue(raw.Balance);
  const currencyRef = object(raw.CurrencyRef);
  const currency = (stringValue(currencyRef.value) || homeCurrency)?.toUpperCase() || null;
  const txnDate = validDate(raw.TxnDate);
  const sourceFingerprint = createHash("sha256")
    .update(JSON.stringify({ entity, raw }))
    .digest("hex");
  const sourceRecordId = sourceId || `missing-${sourceFingerprint.slice(0, 32)}`;

  let quarantineReason: string | null = null;
  let normalizedData: Record<string, unknown> = {};
  let recordStatus: NormalizedQuickBooksRecord["recordStatus"] = "normalized";

  if (stringValue(raw.status)?.toLowerCase() === "deleted") {
    recordStatus = "deleted";
  } else if (!sourceId) {
    quarantineReason = "Source record has no stable QuickBooks ID.";
  } else if (entity === "Vendor") {
    const displayName = stringValue(raw.DisplayName) || stringValue(raw.CompanyName);
    if (!displayName) quarantineReason = "Vendor display name is missing.";
    else {
      normalizedData = {
        entity_type: entity,
        source_id: sourceId,
        display_name: displayName,
        company_name: stringValue(raw.CompanyName),
        active: typeof raw.Active === "boolean" ? raw.Active : null,
        vendor_1099: typeof raw.Vendor1099 === "boolean" ? raw.Vendor1099 : null,
        currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
      };
    }
  } else if (entity === "Department" || entity === "Class") {
    const name = stringValue(raw.Name) || stringValue(raw.FullyQualifiedName);
    if (!name) quarantineReason = `${entity} name is missing.`;
    else {
      normalizedData = {
        entity_type: entity,
        source_id: sourceId,
        name,
        fully_qualified_name: stringValue(raw.FullyQualifiedName) || name,
        parent_ref: stringValue(object(raw.ParentRef).value),
        active: typeof raw.Active === "boolean" ? raw.Active : null,
        is_sub_entity: entity === "Department" ? raw.SubDepartment === true : raw.SubClass === true,
      };
    }
  } else if (entity === "Account") {
    const name = stringValue(raw.Name);
    const accountType = stringValue(raw.AccountType);
    if (!name) quarantineReason = "Account name is missing.";
    else if (!accountType || !ACCOUNT_TYPES.has(accountType)) {
      quarantineReason = "Account type is missing or not mapped to the supported chart-of-accounts taxonomy.";
    } else {
      normalizedData = {
        entity_type: entity,
        source_id: sourceId,
        name,
        account_number: stringValue(raw.AcctNum),
        account_type: accountType,
        account_sub_type: stringValue(raw.AccountSubType),
        current_balance: parseQuickBooksNumericValue(raw.CurrentBalance),
        currency,
        active: raw.Active === true,
      };
      if (raw.Active === false) recordStatus = "archived";
    }
  } else {
    if (!txnDate) quarantineReason = "Transaction date is missing or invalid.";
    else if (amount === null || !Number.isFinite(amount)) quarantineReason = "Transaction total is missing or invalid.";
    else if (!currency || !/^[A-Z]{3}$/.test(currency)) {
      quarantineReason = "Transaction currency is missing or invalid; company home currency was unavailable.";
    } else {
      normalizedData = {
        entity_type: entity,
        source_id: sourceId,
        transaction_date: txnDate,
        total_amount: amount,
        currency,
        document_number: stringValue(raw.DocNumber),
        due_date: validDate(raw.DueDate),
        balance,
        account_ref: stringValue(object(raw.AccountRef).value),
        customer_ref: stringValue(object(raw.CustomerRef).value),
        vendor_ref: stringValue(object(raw.VendorRef).value),
        department_ref: stringValue(object(raw.DepartmentRef).value),
        department_name: stringValue(object(raw.DepartmentRef).name),
        class_ref: stringValue(object(raw.ClassRef).value),
        class_name: stringValue(object(raw.ClassRef).name),
        lines: (Array.isArray(raw.Line) ? raw.Line : []).map((lineValue) => {
          const line = object(lineValue);
          const detailType = stringValue(line.DetailType);
          const detail = object(detailType === "ItemBasedExpenseLineDetail"
            ? line.ItemBasedExpenseLineDetail
            : detailType === "AccountBasedExpenseLineDetail"
              ? line.AccountBasedExpenseLineDetail
              : {});
          const accountRef = object(detail.AccountRef);
          const itemRef = object(detail.ItemRef);
          const classRef = object(detail.ClassRef);
          const customerRef = object(detail.CustomerRef);
          return {
            line_id: stringValue(line.Id),
            line_number: parseQuickBooksNumericValue(line.LineNum),
            detail_type: detailType,
            description: stringValue(line.Description),
            amount: parseQuickBooksNumericValue(line.Amount),
            account_ref: stringValue(accountRef.value),
            account_name: stringValue(accountRef.name),
            item_ref: stringValue(itemRef.value),
            item_name: stringValue(itemRef.name),
            class_ref: stringValue(classRef.value),
            class_name: stringValue(classRef.name),
            customer_ref: stringValue(customerRef.value),
            customer_name: stringValue(customerRef.name),
            billable_status: stringValue(detail.BillableStatus),
          };
        }),
        account_refs: (() => {
          const refs = new Map<string, { id: string; name: string | null; line_ids: string[]; amounts: number[] }>();
          const lines = Array.isArray(raw.Line) ? raw.Line : [];
          for (const lineValue of lines) {
            const line = object(lineValue);
            const detailType = stringValue(line.DetailType);
            const detail = object(detailType === "AccountBasedExpenseLineDetail" ? line.AccountBasedExpenseLineDetail : {});
            const accountRef = object(detail.AccountRef);
            const id = stringValue(accountRef.value);
            if (!id) continue;
            const existing = refs.get(id) || { id, name: stringValue(accountRef.name), line_ids: [], amounts: [] };
            if (stringValue(line.Id)) existing.line_ids.push(stringValue(line.Id)!);
            const lineAmount = parseQuickBooksNumericValue(line.Amount);
            if (lineAmount !== null) existing.amounts.push(lineAmount);
            refs.set(id, existing);
          }
          return [...refs.values()];
        })(),
        class_refs: (() => {
          const refs = new Map<string, string | null>();
          const transactionRef = stringValue(object(raw.ClassRef).value);
          if (transactionRef) refs.set(transactionRef, stringValue(object(raw.ClassRef).name));
          const lines = Array.isArray(raw.Line) ? raw.Line : [];
          for (const lineValue of lines) {
            const line = object(lineValue);
            const detailType = stringValue(line.DetailType);
            const detail = object(detailType === "ItemBasedExpenseLineDetail"
              ? line.ItemBasedExpenseLineDetail
              : detailType === "AccountBasedExpenseLineDetail"
                ? line.AccountBasedExpenseLineDetail
                : {});
            const classRef = object(detail.ClassRef);
            const id = stringValue(classRef.value);
            if (id) refs.set(id, stringValue(classRef.name) || refs.get(id) || null);
          }
          return [...refs].map(([id, name]) => ({ id, name }));
        })(),
      };
      if (raw.Balance !== undefined && raw.Balance !== null && balance === null) {
        quarantineReason = "Transaction balance is invalid.";
        normalizedData = {};
      }
    }
  }

  const sourceMetadata = {
    provider: "quickbooks",
    realm_id: realmId,
    entity_type: entity,
    source_record_id: sourceRecordId,
    source_updated_at: sourceUpdatedAt,
    document_number: stringValue(raw.DocNumber),
    txn_date: stringValue(raw.TxnDate),
  };

  return {
    sourceRecordId,
    sourceUpdatedAt,
    recordStatus: quarantineReason ? "quarantined" : recordStatus,
    normalizedData,
    sourceMetadata,
    sourceFingerprint,
    quarantineReason,
  };
}
