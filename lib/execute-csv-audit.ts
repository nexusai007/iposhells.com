import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeCsv } from "./audit-engine.ts";
import { generateExecutivePdf } from "./reports/pdf.ts";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, type CustomerScreeningPolicies } from "./intelligence/customer-screening-policies.ts";

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2).slice(0, 8000);
  } catch {
    return "Evidence could not be serialized.";
  }
}

export async function executeCsvAudit(args: {
  admin: SupabaseClient;
  userId: string;
  assetId: string;
  csvText: string;
  policies?: CustomerScreeningPolicies;
}) {
  const { admin, userId, assetId, csvText } = args;
  const { data: run, error: runError } = await admin.from("audit_runs").insert({
    user_id: userId,
    data_asset_id: assetId,
    status: "running",
    source_type: "csv_upload",
    started_at: new Date().toISOString()
  }).select("id").single();

  if (runError || !run) throw runError || new Error("Unable to create the audit run.");

  let resultsPersisted = false;
  let reportUploaded = false;
  let reportRegistered = false;
  const reportId = randomUUID();
  const storagePath = `${userId}/${reportId}.pdf`;

  const rollbackResults = async () => {
    const [{ error: findingsError }, { error: recommendationsError }] = await Promise.all([
      admin.from("audit_findings").delete().eq("audit_run_id", run.id).eq("user_id", userId),
      admin.from("audit_recommendations").delete().eq("audit_run_id", run.id).eq("user_id", userId)
    ]);
    if (findingsError || recommendationsError) {
      throw new Error("Audit result rollback failed; this run must remain failed and be reviewed.");
    }
  };

  const markFailed = async (error: unknown) => {
    await admin.from("audit_runs").update({
      status: "failed",
      error_message: error instanceof Error ? error.message.slice(0, 300) : "Audit processing failed",
      completed_at: new Date().toISOString()
    }).eq("id", run.id).eq("user_id", userId);
  };

  try {
    const result = analyzeCsv(csvText, args.policies || DEFAULT_CUSTOMER_SCREENING_POLICIES);
    const { data: previousRun } = await admin.from("audit_runs")
      .select("id,summary,completed_at")
      .eq("user_id", userId)
      .eq("source_type", "csv_upload")
      .eq("status", "completed")
      .neq("id", run.id)
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const previousSummary = previousRun?.summary && typeof previousRun.summary === "object"
      ? previousRun.summary as Record<string, unknown> : null;
    const previousManualReviewRows = typeof previousSummary?.manualReviewRows === "number"
      ? previousSummary.manualReviewRows : null;
    const previousRowCount = typeof previousSummary?.rows === "number" ? previousSummary.rows : null;
    const policies = args.policies || DEFAULT_CUSTOMER_SCREENING_POLICIES;
    const currentManualReviewRows = result.manualReviewRows;
    const laborInputsComplete = typeof policies.laborCostPerHour === "number"
      && typeof policies.minutesPerException === "number"
      && typeof policies.laborCostCurrency === "string";
    const estimatedReviewHours = laborInputsComplete
      ? currentManualReviewRows * policies.minutesPerException! / 60 : null;
    const estimatedLaborExposure = estimatedReviewHours !== null
      ? estimatedReviewHours * policies.laborCostPerHour! : null;
    const formatLabor = (amount: number, currency: string) => {
      try { return new Intl.NumberFormat("en", { style: "currency", currency }).format(amount); }
      catch { return amount.toFixed(2) + " " + currency; }
    };
    const findingRows = result.findings.map((finding) => ({
      audit_run_id: run.id,
      user_id: userId,
      severity: finding.severity,
      category: finding.category,
      title: finding.title,
      description: finding.description,
      evidence: finding.evidence
    }));
    const recommendationRows = result.findings.map((finding) => ({
      audit_run_id: run.id,
      user_id: userId,
      priority: finding.recommendation.priority,
      title: finding.recommendation.title,
      description: finding.recommendation.description,
      expected_outcome: finding.recommendation.expected_outcome
    }));

    if (findingRows.length) {
      const { error } = await admin.from("audit_findings").insert(findingRows);
      if (error) throw new Error("Unable to save audit findings.");
      resultsPersisted = true;
    }
    if (recommendationRows.length) {
      const { error } = await admin.from("audit_recommendations").insert(recommendationRows);
      if (error) throw new Error("Unable to save audit recommendations.");
    }
    resultsPersisted = true;

    const completedAt = new Date().toISOString();
    const sections = [
      {
        heading: "Customer value receipt",
        lines: [
          `Records reviewed this period: ${result.rowCount.toLocaleString()}`,
          `Records requiring manual review: ${currentManualReviewRows.toLocaleString()} (${result.summary.manualReviewPercent}%)`,
          ...(estimatedReviewHours !== null ? [`Estimated review effort at your configured assumptions: ${estimatedReviewHours.toFixed(1)} hours`, `Estimated active labor exposure remaining at your configured rate: ${formatLabor(estimatedLaborExposure!, policies.laborCostCurrency!)}`] : ["Labor effort and cost estimates are not configured. Add your organization's review minutes, hourly labor cost and currency in Screening Policies to enable this estimate."]),
          ...(previousManualReviewRows !== null && previousRowCount ? [
            `Previous completed review: ${previousManualReviewRows.toLocaleString()} of ${previousRowCount.toLocaleString()} records required review (${(previousManualReviewRows / previousRowCount * 100).toFixed(1)}%).`,
            `Current versus previous review workload: ${currentManualReviewRows - previousManualReviewRows > 0 ? "+" : ""}${(currentManualReviewRows - previousManualReviewRows).toLocaleString()} records requiring review. This is a workload comparison, not a verified count of actions resolved.`,
          ] : ["This report establishes the first comparable manual-review workload baseline for this account."]),
          "Exceptions confirmed resolved since the previous run: Not measurable from a CSV snapshot alone; confirmed closure requires tracked action dispositions.",\n          "Labor figures are planning estimates based on customer-supplied assumptions. They are not verified savings, accounting losses, or guaranteed cost reductions.",
        ]
      },
      {
        heading: "Executive summary",
        lines: [
          `Review reference: ${run.id}`,
          `Source file: ${assetId}`,
          `Records reviewed: ${result.rowCount.toLocaleString()} across ${result.columnCount} fields`,
          `Screening findings: ${result.findings.length}`,
          `Unique records requiring review: ${currentManualReviewRows.toLocaleString()}`,
          `Missing data cells: ${result.missingCells.toLocaleString()}`,
          `Exact duplicate rows: ${result.duplicateRows.toLocaleString()}`,
          `Report generated: ${completedAt}`
        ]
      },
      {
        heading: "Customer policy results",
        lines: [
          "Results against the operating thresholds configured by your organization.",
          ...((Array.isArray(result.summary.policyChecks) ? result.summary.policyChecks : []) as Array<{ name: string; status: string; rule: string; evidence: Record<string, unknown> }>).map((check) =>
            `${check.name}: ${check.status === "pass" ? "PASS" : check.status === "review" ? "REVIEW REQUIRED" : "NOT EVALUATED"} - ${check.rule}`
          )
        ]
      },
      {
        heading: "Priority findings and recommended actions",
        lines: result.findings.flatMap((finding, index) => [
          `${index + 1}. ${finding.title} [${finding.severity.toUpperCase()}]`,
          finding.description,
          `Recommended action: ${finding.recommendation.title}`,
          finding.recommendation.description,
          `Expected operational outcome: ${finding.recommendation.expected_outcome}`,
          ""
        ])
      },
      {
        heading: "Run-over-run performance",
        lines: previousManualReviewRows !== null && previousRowCount ? [
          `Previous review: ${previousManualReviewRows} records requiring review out of ${previousRowCount}.`,
          `Current review: ${currentManualReviewRows} records requiring review out of ${result.rowCount}.`,
          `Change in review workload count: ${currentManualReviewRows - previousManualReviewRows > 0 ? "+" : ""}${currentManualReviewRows - previousManualReviewRows} records.`,
          "A lower count is an encouraging screening trend, but it does not by itself prove corrective actions were completed or that the same underlying issues were resolved.",
        ] : ["A previous comparable completed review is not available. This report establishes the baseline for the next review cycle."]
      },
      {
        heading: "Evidence appendix",
        lines: [
          "Structured screening metrics and source evidence are retained here for operational review.",
          "Profile metrics: " + safeJson({
            rows: result.rowCount, columns: result.columnCount, missingCells: result.missingCells,
            duplicateRows: result.duplicateRows, manualReviewRows: result.manualReviewRows,
            manualReviewPercent: result.summary.manualReviewPercent, appliedCustomerPolicies: policies,
          }),
          ...result.findings.flatMap((finding, index) => [
            `Finding ${index + 1}: ${finding.title}`, safeJson(finding.evidence),
          ]),
          "Policy check evidence: " + safeJson(result.summary.policyChecks),
        ]
      },
      {
        heading: "Methodology and limitations",
        lines: [
          "RunAudit screens the CSV export supplied by the customer for missing values, exact duplicate rows, recognized status exceptions and record freshness.",
          "Manual-review workload counts unique rows that triggered at least one configured screening signal; a row flagged by multiple checks is counted once.",
          "The labor estimate multiplies flagged records by the customer-entered average review minutes and hourly labor cost. Actual handling time and outcomes may differ.",
          "The screening does not independently verify source-system completeness, transaction validity, business context, root cause, control effectiveness, or financial outcomes.",
          "This report is an operational screening and management aid. It is not an audit opinion, assurance engagement, compliance certification, or legal/accounting advice."
        ]
      }
    ];

    const pdf = generateExecutivePdf({
      title: "Run Audit - CSV Data Screening Report",
      subtitle: "Customer-provided data | Deterministic screening",
      sections
    });
    if (pdf.byteLength > 9 * 1024 * 1024) {
      throw new Error("The generated report exceeds the secure report size limit. Reduce the CSV size or column count and retry.");
    }

    const { error: uploadError } = await admin.storage.from("executive-reports").upload(storagePath, pdf, {
      contentType: "application/pdf",
      upsert: false
    });
    if (uploadError) throw new Error("Unable to store the executive PDF report.");
    reportUploaded = true;

    const { error: reportError } = await admin.from("executive_reports").insert({
      id: reportId,
      user_id: userId,
      audit_run_id: run.id,
      storage_path: storagePath,
      status: "ready",
      report_format: "application/pdf",
      metadata: {
        analysis_type: "deterministic_csv_profile",
        findings_count: result.findings.length,
        source_records_reviewed: result.rowCount,
        source_columns_reviewed: result.columnCount
      }
    });
    if (reportError) throw new Error("Unable to register the executive PDF report.");
    reportRegistered = true;

    const { error: finishError } = await admin.from("audit_runs").update({
      status: "completed",
      row_count: result.rowCount,
      findings_count: result.findings.length,
      summary: { ...result.summary, manualReviewRows: result.manualReviewRows, previousManualReviewRows, estimatedReviewHours, estimatedLaborExposure, laborCostCurrency: policies.laborCostCurrency, previousAuditRunId: previousRun?.id || null },
      completed_at: completedAt
    }).eq("id", run.id).eq("user_id", userId);
    if (finishError) throw new Error("Unable to finalize the audit run.");

    // Activity logging is useful but must not invalidate an already stored report.
    await admin.from("automation_events").insert({
      user_id: userId,
      event_type: "executive_report.ready",
      payload: { report_id: reportId, audit_run_id: run.id, findings: result.findings.length }
    });

    return {
      auditRunId: run.id,
      reportId,
      rowCount: result.rowCount,
      findingsCount: result.findings.length,
      summary: result.summary
    };
  } catch (error) {
    if (reportRegistered) {
      await admin.from("executive_reports").delete().eq("id", reportId).eq("user_id", userId);
    }
    if (reportUploaded) {
      await admin.storage.from("executive-reports").remove([storagePath]);
    }
    if (resultsPersisted) {
      try {
        await rollbackResults();
      } catch (rollbackError) {
        await markFailed(rollbackError);
        throw rollbackError;
      }
    }
    await markFailed(error);
    throw error;
  }
}
