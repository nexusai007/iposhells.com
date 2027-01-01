import { parse } from "csv-parse/sync";
import { createHash } from "node:crypto";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, type CustomerScreeningPolicies } from "./intelligence/customer-screening-policies.ts";

export type AuditFinding = {
  severity: "critical" | "high" | "medium" | "low" | "info";
  category: string;
  title: string;
  description: string;
  evidence: Record<string, unknown>;
  recommendation: {
    priority: "urgent" | "high" | "medium" | "low";
    title: string;
    description: string;
    expected_outcome: string;
  };
};

export type CsvAuditResult = {
  rowCount: number;
  columnCount: number;
  columns: string[];
  missingCells: number;
  duplicateRows: number;
  manualReviewRows: number;
  flaggedSourceRowNumbers: number[];
  findings: AuditFinding[];
  summary: Record<string, unknown>;
};

const blank = (value: unknown) => value === null || value === undefined || String(value).trim() === "";
const pct = (count: number, total: number) => total ? Math.round(count / total * 1000) / 10 : 0;

export function analyzeCsv(content: string, policies: CustomerScreeningPolicies = DEFAULT_CUSTOMER_SCREENING_POLICIES): CsvAuditResult {
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
    relax_column_count: false,
    max_record_size: 100000
  }) as Record<string, string>[];

  if (!records.length) throw new Error("The CSV file contains a header but no data rows.");
  if (records.length > 50000) throw new Error("This CSV exceeds the 50,000-row analysis limit. Split it into smaller files.");

  const columns = Object.keys(records[0] || {}).map((column) => column.trim()).filter(Boolean);
  if (!columns.length) throw new Error("The CSV must contain named columns.");
  if (columns.length > 250) throw new Error("This CSV exceeds the 250-column analysis limit. Split it into smaller files.");

  const findings: AuditFinding[] = [];
  const manualReviewRowIndexes = new Set<number>();
  let missingCells = 0;
  const columnStats = columns.map((column) => {
    const missingIndexes = records.map((row, index) => blank(row[column]) ? index : -1).filter((index) => index >= 0);
    const missing = missingIndexes.length;
    missingCells += missing;
    const rate = pct(missing, records.length);
    if (missing > 0 && rate >= policies.missingValuePercent) {
      missingIndexes.forEach((index) => manualReviewRowIndexes.add(index));
      const severity = rate >= 30 ? "high" : rate >= 15 ? "medium" : "low";
      findings.push({
        severity,
        category: "data_quality",
        title: `Missing values in ${column}`,
        description: `${missing} of ${records.length} records (${rate}%) have no value in this field. Missing information can weaken downstream reporting and automated decisions.`,
        evidence: { column, missingRecords: missing, totalRecords: records.length, missingPercent: rate },
        recommendation: {
          priority: rate >= 30 ? "high" : rate >= 15 ? "medium" : "low",
          title: `Review completeness of ${column}`,
          description: `Identify why ${column} is blank, define whether it is required, and correct the upstream capture or validation rule.`,
          expected_outcome: "A measurable reduction in incomplete records and fewer downstream exceptions."
        }
      });
    }
    return { column, missing, missingPercent: rate };
  });

  const seen = new Map<string, number>();
  const duplicateGroupIndexes = new Set<number>();
  let duplicateRows = 0;
  for (const [rowIndex, row] of records.entries()) {
    const canonical = columns.map((column) => String(row[column] ?? "").trim()).join(String.fromCharCode(31));
    const key = createHash("sha256").update(canonical).digest("hex");
    const firstIndex = seen.get(key);
    if (firstIndex !== undefined) {
      duplicateRows += 1;
      duplicateGroupIndexes.add(firstIndex);
      duplicateGroupIndexes.add(rowIndex);
    } else seen.set(key, rowIndex);
  }

  const duplicateRate = pct(duplicateRows, records.length);
  if (duplicateRows && duplicateRate >= policies.duplicatePercent) {
    duplicateGroupIndexes.forEach((index) => manualReviewRowIndexes.add(index));
    findings.push({
      severity: duplicateRate >= 10 ? "high" : "medium",
      category: "data_quality",
      title: "Duplicate records detected",
      description: `${duplicateRows} of ${records.length} rows (${duplicateRate}%) are exact duplicates across the uploaded columns. Duplicates can inflate counts and create repeated work.`,
      evidence: { duplicateRows, totalRows: records.length, duplicatePercent: duplicateRate },
      recommendation: {
        priority: duplicateRate >= 10 ? "high" : "medium",
        title: "Review duplicate record handling",
        description: "Identify the correct business key, define a deduplication rule, and prevent repeat submissions at the source where appropriate.",
        expected_outcome: "Cleaner reporting and fewer repeated records in downstream workflows."
      }
    });
  }

  const statusColumn = columns.find((column) =>
    /^(status|state|outcome|result|disposition|processing_status)$/i.test(column) ||
    /(^|_)(status|outcome|result)$/i.test(column)
  );
  if (statusColumn) {
    const statusExceptionIndexes = records.map((row, index) =>
      /fail|error|reject|overdue|blocked|exception/i.test(String(row[statusColumn] || "")) ? index : -1
    ).filter((index) => index >= 0);
    const failed = statusExceptionIndexes.length;
    const failureRate = pct(failed, records.length);
    if (failed && failureRate >= policies.statusExceptionPercent) {
      statusExceptionIndexes.forEach((index) => manualReviewRowIndexes.add(index));
      findings.push({
        severity: failureRate >= 15 ? "high" : failureRate >= 5 ? "medium" : "low",
        category: "operational_exceptions",
        title: "Exceptions in status records",
        description: `${failed} of ${records.length} records (${failureRate}%) have a status that appears to indicate failure, rejection, overdue work, or an exception. This is a signal for investigation, not a diagnosis of root cause.`,
        evidence: { statusColumn, exceptionRecords: failed, totalRows: records.length, exceptionPercent: failureRate },
        recommendation: {
          priority: failureRate >= 15 ? "high" : failureRate >= 5 ? "medium" : "low",
          title: "Triage recurring operational exceptions",
          description: `Group the exceptions in ${statusColumn} by source, owner, and reason code; resolve the highest-volume causes and monitor the rate over time.`,
          expected_outcome: "Improved visibility into recurring exceptions and a measurable reduction in the exception rate."
        }
      });
    }
  }

  const statusExceptionBreakdown = new Map<string, number>();
  if (statusColumn) {
    for (const row of records) {
      const rawStatus = String(row[statusColumn] || "").trim();
      if (!/fail|error|reject|overdue|blocked|exception/i.test(rawStatus)) continue;
      const category = /overdue/i.test(rawStatus) ? "Overdue"
        : /reject/i.test(rawStatus) ? "Rejected"
        : /fail|error/i.test(rawStatus) ? "Failed"
        : /blocked/i.test(rawStatus) ? "Blocked"
        : "Exception";
      statusExceptionBreakdown.set(category, (statusExceptionBreakdown.get(category) || 0) + 1);
    }
  }

  const dateColumn = columns.find((column) => /(date|time|created|updated|modified|timestamp)/i.test(column));
  let freshnessEvaluated = false;
  if (dateColumn) {
    const now = Date.now();
    const valid = records.map((row) => Date.parse(String(row[dateColumn] || ""))).filter(Number.isFinite);
    const staleIndexes = records.map((row, index) => ({ index, date: Date.parse(String(row[dateColumn] || "")) })).filter((entry) => Number.isFinite(entry.date) && entry.date < now - policies.staleDays * 86400000);
    const stale = staleIndexes.length;
    const staleRate = pct(stale, valid.length);
    freshnessEvaluated = valid.length >= Math.max(5, Math.floor(records.length * 0.25));
    if (freshnessEvaluated && stale > 0 && staleRate >= policies.staleRecordPercent) {
      staleIndexes.forEach((entry) => manualReviewRowIndexes.add(entry.index));
      findings.push({
        severity: staleRate >= 60 ? "high" : "medium",
        category: "process_freshness",
        title: "Older records may need review",
        description: `${stale} of ${valid.length} parseable dates in ${dateColumn} (${staleRate}%) are more than ${policies.staleDays} days old. Whether this is an issue depends on the dataset's intended retention and refresh cycle.`,
        evidence: { dateColumn, olderThan90Days: stale, parseableDates: valid.length, olderPercent: staleRate },
        recommendation: {
          priority: staleRate >= 60 ? "high" : "medium",
          title: "Confirm the data refresh and retention policy",
          description: `Confirm whether ${dateColumn} should be refreshed, archived, or excluded from current operational reporting; document the accepted freshness threshold.`,
          expected_outcome: "Clearer data freshness controls and fewer decisions based on out-of-date records."
        }
      });
    }
  }

  const policyChecks = [
    {
      policy_id: "data_completeness",
      name: "Data completeness",
      status: findings.some((finding) => finding.title.startsWith("Missing values in ")) ? "review" : "pass",
      rule: `Review any column with at least ${policies.missingValuePercent}% missing values.`,
      evidence: { columns_reviewed: columnStats.length, columns_flagged: columnStats.filter((column) => column.missing > 0 && column.missingPercent >= policies.missingValuePercent).length }
    },
    {
      policy_id: "duplicate_records",
      name: "Duplicate record screening",
      status: duplicateRows > 0 && duplicateRate >= policies.duplicatePercent ? "review" : "pass",
      rule: `Review exact duplicate rows across all uploaded columns when the duplicate rate reaches ${policies.duplicatePercent}%.`,
      evidence: { duplicate_rows: duplicateRows, total_rows: records.length }
    },
    {
      policy_id: "status_exceptions",
      name: "Operational status exceptions",
      status: !statusColumn ? "not_evaluated" : findings.some((finding) => finding.category === "operational_exceptions") ? "review" : "pass",
      rule: `Review status values containing failure, error, reject, overdue, blocked or exception indicators when they reach ${policies.statusExceptionPercent}%.`,
      evidence: { status_column: statusColumn || null }
    },
    {
      policy_id: "record_freshness",
      name: "Record freshness",
      status: !dateColumn || !freshnessEvaluated ? "not_evaluated" : findings.some((finding) => finding.category === "process_freshness") ? "review" : "pass",
      rule: `Review date fields where at least ${policies.staleRecordPercent}% of a sufficiently sized valid sample is older than ${policies.staleDays} days.`,
      evidence: { date_column: dateColumn || null }
    }
  ];

  if (!findings.length) {
    findings.push({
      severity: "info",
      category: "data_quality",
      title: "No threshold-based issues detected in this upload",
      description: "The initial CSV profile did not find missing-value, exact-duplicate, recognized status-exception, or date-freshness rates above its screening thresholds. This is not a certification or a full business-process audit.",
      evidence: { rows: records.length, columns: columns.length, checks: ["missing_values", "exact_duplicate_rows", "recognized_status_exceptions", "date_freshness"] },
      recommendation: {
        priority: "low",
        title: "Add business context for a deeper review",
        description: "Provide column definitions, process ownership, target service levels, and the business outcome represented by each record to enable more specific rules.",
        expected_outcome: "More context-specific checks and recommendations in subsequent assessments."
      }
    });
  }

  // Source row numbers are scoped to this ingestion run only; they are not
  // stable cross-upload business identities.
  const flaggedSourceRowNumbers = [...manualReviewRowIndexes].sort((a, b) => a - b).map((index) => index + 2);

  return {
    rowCount: records.length,
    columnCount: columns.length,
    columns,
    missingCells,
    duplicateRows,
    manualReviewRows: manualReviewRowIndexes.size,
    flaggedSourceRowNumbers,
    findings,
    summary: {
      rows: records.length,
      columns: columns.length,
      missingCells,
      missingPercent: pct(missingCells, records.length * columns.length),
      duplicateRows,
      manualReviewRows: manualReviewRowIndexes.size,
      flaggedSourceRowNumbers,
      recordIdentityScope: "ingestion_run_and_csv_source_row_number",
      manualReviewPercent: pct(manualReviewRowIndexes.size, records.length),
      duplicatePercent: duplicateRate,
      statusColumn: statusColumn || null,
      statusExceptionBreakdown: [...statusExceptionBreakdown.entries()].map(([category, count]) => ({ category, count })),
      checksRun: 4,
      analysisType: "deterministic_csv_profile",
      policyScreeningType: "customer_configurable_csv_policy_screening",
      appliedCustomerPolicies: policies,
      policyChecks,
      complianceDisclaimer: "Configured operational screening thresholds only. Customer-specific legal, regulatory, accounting and contractual obligations are not evaluated.",
      limitations: "Automated screening of the uploaded CSV only; findings require business context and do not constitute assurance, compliance certification, or verified financial savings.",
      columnStats
    }
  };
}
