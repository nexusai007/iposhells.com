import type { SupabaseClient } from "@supabase/supabase-js";
import { buildQuickBooksFindings, type QuickBooksAuditRecord } from "./analytics.ts";
import { generateExecutivePdf } from "../../reports/pdf.ts";

const PAGE_SIZE = 1000;
const MAX_ANALYSIS_RECORDS = 100000;

export async function loadQuickBooksAuditRecords(
  admin: SupabaseClient,
  userId: string,
  connectionId: string,
): Promise<QuickBooksAuditRecord[]> {
  const records: QuickBooksAuditRecord[] = [];
  for (let offset = 0; offset <= MAX_ANALYSIS_RECORDS; offset += PAGE_SIZE) {
    const { data, error } = await admin.from("integration_source_records")
      .select("id,connection_id,sync_run_id,entity_type,source_record_id,normalized_data,source_metadata,source_fingerprint")
      .eq("user_id", userId)
      .eq("connection_id", connectionId)
      .eq("record_status", "normalized")
      .in("entity_type", ["Bill", "Purchase", "Invoice"])
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error("Unable to load normalized QuickBooks records for analysis.");
    const page = (data || []) as QuickBooksAuditRecord[];
    if (records.length + page.length > MAX_ANALYSIS_RECORDS) {
      throw new Error("QuickBooks analysis exceeds the supported 100,000-record limit; narrow the reporting scope before retrying.");
    }
    records.push(...page);
    if (page.length < PAGE_SIZE) return records;
  }
  throw new Error("QuickBooks analysis could not verify the complete source-record population.");
}

export async function executeQuickBooksAuditAndReport(args: {
  admin: SupabaseClient;
  userId: string;
  connectionId: string;
  syncRunId: string;
  realmId: string;
}) {
  const { admin, userId, connectionId, syncRunId, realmId } = args;
  const typedRecords = await loadQuickBooksAuditRecords(admin, userId, connectionId);
  const { data: syncRunData, error: syncRunError } = await admin.from("integration_sync_runs")
    .select("source_counts,normalized_counts,quarantined_counts,reconciliation,started_at,completed_at")
    .eq("id", syncRunId)
    .eq("user_id", userId)
    .single();
  if (syncRunError || !syncRunData) throw new Error("Unable to load the reconciliation record for this report.");
  const findings = buildQuickBooksFindings(typedRecords);
  const { data: existingRun, error: existingError } = await admin.from("audit_runs")
    .select("id")
    .eq("integration_sync_run_id", syncRunId)
    .maybeSingle();
  if (existingError) throw new Error("Unable to check for an existing QuickBooks analysis run.");

  let auditRunId: string;
  if (existingRun?.id) {
    auditRunId = existingRun.id;
    const { error: resetError } = await admin.from("audit_runs").update({
      status: "running",
      error_message: null,
      completed_at: null,
      started_at: new Date().toISOString(),
    }).eq("id", auditRunId).eq("user_id", userId);
    if (resetError) throw new Error("Unable to resume QuickBooks analysis.");
    const [{ error: deleteFindingsError }, { error: deleteRecommendationsError }] = await Promise.all([
      admin.from("audit_findings").delete().eq("audit_run_id", auditRunId).eq("user_id", userId),
      admin.from("audit_recommendations").delete().eq("audit_run_id", auditRunId).eq("user_id", userId),
    ]);
    if (deleteFindingsError || deleteRecommendationsError) {
      throw new Error("Unable to safely reset the previous QuickBooks analysis results.");
    }
  } else {
    const { data: run, error: runError } = await admin.from("audit_runs").insert({
      user_id: userId,
      integration_sync_run_id: syncRunId,
      status: "running",
      source_type: "integration",
      started_at: new Date().toISOString(),
    }).select("id").single();
    if (runError || !run) throw new Error("Unable to create QuickBooks analysis run.");
    auditRunId = run.id;
  }

  try {
    if (findings.length) {
      const findingRows = findings.map((finding) => ({
        audit_run_id: auditRunId,
        user_id: userId,
        severity: finding.severity,
        category: finding.category,
        title: finding.title,
        description: finding.description,
        evidence: finding.evidence,
      }));
      const recommendationRows = findings.map((finding) => ({
        audit_run_id: auditRunId,
        user_id: userId,
        priority: finding.recommendation.priority,
        title: finding.recommendation.title,
        description: finding.recommendation.description,
        expected_outcome: finding.recommendation.expected_outcome,
      }));
      const [{ error: findingError }, { error: recommendationError }] = await Promise.all([
        admin.from("audit_findings").insert(findingRows),
        admin.from("audit_recommendations").insert(recommendationRows),
      ]);
      if (findingError || recommendationError) throw new Error("Unable to persist QuickBooks findings and recommendations.");
    }

    const completedAt = new Date().toISOString();
    const summary = {
      analysis_type: "deterministic_quickbooks_controls",
      provider: "quickbooks",
      realm_id: realmId,
      sync_run_id: syncRunId,
      source_records_reviewed: typedRecords.length,
      findings_count: findings.length,
      source_counts: syncRunData.source_counts,
      normalized_counts: syncRunData.normalized_counts,
      quarantined_counts: syncRunData.quarantined_counts,
      reconciliation: syncRunData.reconciliation,
      limitations: [
        "This is deterministic screening, not an audit opinion, assurance engagement or compliance certification.",
        "Accounting ledger data alone does not establish employee hours or overtime; no overtime savings are calculated.",
        "Potential duplicate documents and overdue balances are review signals, not proof of loss, payment or recoverability.",
        "Amounts remain in source currencies; no foreign-exchange conversion is inferred.",
      ],
    };
    const { error: finishError } = await admin.from("audit_runs").update({
      status: "completed",
      row_count: typedRecords.length,
      findings_count: findings.length,
      summary,
      completed_at: completedAt,
    }).eq("id", auditRunId).eq("user_id", userId);
    if (finishError) throw new Error("Unable to complete QuickBooks analysis.");

    const { data: existingReport, error: existingReportError } = await admin.from("executive_reports")
      .select("id,storage_path")
      .eq("sync_run_id", syncRunId)
      .maybeSingle();
    if (existingReportError) throw new Error("Unable to check for an existing executive report.");
    const reportId = existingReport?.id || syncRunId;
    const storagePath = `${userId}/${reportId}.pdf`;
    const sections = [
      {
        heading: "Executive overview",
        lines: [
          `QuickBooks company reference: ${realmId}`,
          `Sync run: ${syncRunId}`,
          `Source records reviewed: ${typedRecords.length}`,
          `Findings generated: ${findings.length}`,
          `Source counts by entity: ${JSON.stringify(syncRunData.source_counts)}`,
          `Normalized counts by entity: ${JSON.stringify(syncRunData.normalized_counts)}`,
          `Quarantined counts by entity: ${JSON.stringify(syncRunData.quarantined_counts)}`,
          `Reconciliation: ${JSON.stringify(syncRunData.reconciliation)}`,
          `Report generated: ${completedAt}`,
        ],
      },
      {
        heading: "Findings and evidence",
        lines: findings.length ? findings.flatMap((finding, index) => [
          `${index + 1}. ${finding.title} [${finding.severity}]`,
          finding.description,
          `Method: ${String(finding.evidence.method || "Not specified")}`,
          `Calculation: ${String(finding.evidence.calculation || "Not specified")}`,
          `Confidence: ${String(finding.evidence.confidence || "Not rated")}`,
          `Source references: ${JSON.stringify(finding.evidence.source_refs || [])}`,
          `Assumptions: ${JSON.stringify(finding.evidence.assumptions || [])}`,
          "",
        ]) : ["No findings were generated by the current deterministic control checks."],
      },
      {
        heading: "Methodology and limitations",
        lines: summary.limitations,
      },
    ];
    const pdf = generateExecutivePdf({
      title: "RunAudit Executive Controls Report",
      subtitle: "QuickBooks Online | Deterministic accounting control screening",
      sections,
    });
    const { error: uploadError } = await admin.storage.from("executive-reports").upload(storagePath, pdf, {
      contentType: "application/pdf",
      upsert: true,
    });
    if (uploadError) throw new Error("Unable to store the executive PDF report.");

    const { error: reportError } = await admin.from("executive_reports").upsert({
      id: reportId,
      user_id: userId,
      audit_run_id: auditRunId,
      connection_id: connectionId,
      sync_run_id: syncRunId,
      storage_path: storagePath,
      status: "ready",
      report_format: "application/pdf",
      metadata: {
        findings_count: findings.length,
        source_records_reviewed: typedRecords.length,
        source_counts: syncRunData.source_counts,
        quarantined_counts: syncRunData.quarantined_counts,
      },
    }, { onConflict: "sync_run_id" });
    if (reportError) throw new Error("Unable to register the executive PDF report.");

    await admin.from("automation_events").insert({
      user_id: userId,
      event_type: "executive_report.ready",
      payload: { report_id: reportId, audit_run_id: auditRunId, sync_run_id: syncRunId },
    });
    return { auditRunId, reportId, findingsCount: findings.length, sourceRecordsReviewed: typedRecords.length };
  } catch (error) {
    await admin.from("audit_runs").update({
      status: "failed",
      error_message: error instanceof Error ? error.message.slice(0, 300) : "QuickBooks analysis/report failed",
      completed_at: new Date().toISOString(),
    }).eq("id", auditRunId).eq("user_id", userId);
    throw error;
  }
}
