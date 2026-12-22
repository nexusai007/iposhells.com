import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeCsv } from "./audit-engine.ts";
import { generateExecutivePdf } from "./reports/pdf.ts";

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value).slice(0, 1200);
  } catch {
    return "Evidence could not be serialized.";
  }
}

export async function executeCsvAudit(args: {
  admin: SupabaseClient;
  userId: string;
  assetId: string;
  csvText: string;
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
    const result = analyzeCsv(csvText);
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
        heading: "Executive summary",
        lines: [
          `Audit reference: ${run.id}`,
          `Source file asset: ${assetId}`,
          `Records reviewed: ${result.rowCount}`,
          `Columns reviewed: ${result.columnCount}`,
          `Findings generated: ${result.findings.length}`,
          `Missing cells: ${result.missingCells}`,
          `Exact duplicate rows: ${result.duplicateRows}`,
          `Profile summary: ${safeJson(result.summary)}`,
          `Report generated: ${completedAt}`
        ]
      },
      {
        heading: "Baseline policy screening",
        lines: [
          "These are default data-screening rules, not customer-specific legal, regulatory, accounting, or contractual compliance tests.",
          ...((Array.isArray(result.summary.policyChecks) ? result.summary.policyChecks : []) as Array<{ name: string; status: string; rule: string; evidence: Record<string, unknown> }>).map((check) =>
            `${check.name}: ${check.status.toUpperCase()} — ${check.rule} Evidence: ${safeJson(check.evidence)}`
          )
        ]
      },
      {
        heading: "Findings and recommendations",
        lines: result.findings.flatMap((finding, index) => [
          `${index + 1}. ${finding.title} [${finding.severity.toUpperCase()}]`,
          finding.description,
          `Evidence: ${safeJson(finding.evidence)}`,
          `Recommended action: ${finding.recommendation.title}`,
          finding.recommendation.description,
          `Expected outcome: ${finding.recommendation.expected_outcome}`,
          ""
        ])
      },
      {
        heading: "Methodology and limitations",
        lines: [
          "This report is a deterministic screening of the CSV file supplied by the customer.",
          "Checks cover missing values, exact duplicate rows, recognized status exceptions, and date freshness.",
          "The screening does not verify source-system completeness, underlying transactions, business context, control design, or management assertions.",
          "This report is not an audit opinion, assurance engagement, compliance certification, or legal/accounting advice.",
          "Findings are indicators for customer review. They do not establish root cause, loss, recoverability, or verified financial savings."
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
      summary: result.summary,
      completed_at: completedAt
    }).eq("id", run.id).eq("user_id", userId);
    if (finishError) throw new Error("Unable to finalize the audit run.");

    // Queue a durable, idempotently deliverable notification only after the report is ready.
    const { error: notificationError } = await admin.from("automation_outbox").insert({
      user_id: userId,
      event_type: "executive_report.ready",
      channel: "email",
      template_key: "executive_report_ready",
      payload: { report_id: reportId, audit_run_id: run.id },
      status: "queued"
    });
    if (notificationError) throw new Error("Unable to queue the report-ready email notification.");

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
