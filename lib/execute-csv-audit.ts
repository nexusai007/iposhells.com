import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeCsv } from "./audit-engine.ts";
import { generateExecutivePdf } from "./reports/pdf.ts";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, type CustomerScreeningPolicies } from "./intelligence/customer-screening-policies.ts";

export async function executeCsvAudit(args: {
  admin: SupabaseClient;
  userId: string;
  assetId: string;
  csvText: string;
  policies?: CustomerScreeningPolicies;
  siteUrl?: string;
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
    const { data: optimization } = await admin.from("optimization_programs")
      .select("status,next_run_at")
      .eq("user_id", userId)
      .maybeSingle();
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

    let persistedFindings: Array<{ id: string; category: string; title: string }> = [];
    const ticketByFindingId = new Map<string, string>();
    if (findingRows.length) {
      const { data: insertedFindings, error } = await admin.from("audit_findings")
        .insert(findingRows).select("id,category,title");
      if (error) throw new Error("Unable to save audit findings.");
      persistedFindings = (insertedFindings || []) as Array<{ id: string; category: string; title: string }>;
      resultsPersisted = true;
      const findingIds = persistedFindings.map((finding) => finding.id).filter(Boolean);
      if (findingIds.length) {
        // Tickets are created by the finding trigger. Only use a ticket that is
        // linked to this exact finding, audit run, and tenant.
        const { data: linkedTickets, error: ticketLookupError } = await admin.from("operational_tickets")
          .select("id,finding_id")
          .eq("user_id", userId)
          .eq("audit_run_id", run.id)
          .in("finding_id", findingIds);
        if (!ticketLookupError) {
          for (const ticket of (linkedTickets || []) as Array<{ id: string; finding_id: string }>) {
            if (findingIds.includes(ticket.finding_id)) ticketByFindingId.set(ticket.finding_id, ticket.id);
          }
        }
      }
    }
    if (recommendationRows.length) {
      const { error } = await admin.from("audit_recommendations").insert(recommendationRows);
      if (error) throw new Error("Unable to save audit recommendations.");
    }
    resultsPersisted = true;

    const completedAt = new Date().toISOString();
    const workspaceUrl = siteUrl + "/dashboard";
    const policyUrl = siteUrl + "/dashboard/policies#labor-baseline";
    const reportUrl = siteUrl + "/api/reports/" + reportId;
    const periodLabel = new Date(completedAt).toISOString();
    const evidenceRef = `asset:${assetId} | run:${run.id}`;
    const policyChecks = (Array.isArray(result.summary.policyChecks) ? result.summary.policyChecks : []) as Array<{ name: string; status: string; rule: string }>;
    const exceptionLines = result.findings
      .filter((finding) => finding.category === "operational_exceptions")
      .map((finding) => {
        const evidence = finding.evidence as Record<string, unknown>;
        return `Status exception signal | ${String(evidence.exceptionRecords ?? "n/a")} records | ${String(evidence.exceptionPercent ?? "n/a")}% | ${finding.title}`;
      });
    const statusBreakdown = (Array.isArray(result.summary.statusExceptionBreakdown) ? result.summary.statusExceptionBreakdown : []) as Array<{ category: string; count: number }>;
    const categoryLines = [
      ...statusBreakdown.map((item) => `${item.category} | ${item.count} | Status-value signal | Source column: ${String(result.summary.statusColumn || "status field")}`),
      ...result.findings.map((finding) => {
        const evidence = finding.evidence as Record<string, unknown>;
        const count = evidence.exceptionRecords ?? evidence.missingRecords ?? evidence.duplicateRows ?? evidence.olderThan90Days ?? "See finding evidence";
        return `${finding.category.replaceAll("_", " ")} | ${String(count)} | ${finding.severity.toUpperCase()} | ${finding.title}`;
      })
    ].slice(0, 10);
    const siteUrl = (args.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "https://runaudit.io").replace(/\/$/, "");
    const topActions = [...result.findings]
      .sort((left, right) => {
        const rank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
        return (rank[left.recommendation.priority] ?? 4) - (rank[right.recommendation.priority] ?? 4);
      }).slice(0, 3);
    const actionLines = topActions.length ? topActions.flatMap((finding, index) => {
      const persisted = persistedFindings.find((item) => item.category === finding.category && item.title === finding.title);
      const ticketId = persisted ? ticketByFindingId.get(persisted.id) : undefined;
      return [
        `${index + 1}. Priority: ${finding.recommendation.priority.toUpperCase()} | Action: ${finding.recommendation.title}`,
        `Owner: Unassigned - customer to designate | Status: PRIORITIZE - approval not recorded`,
        finding.recommendation.description,
        ...(ticketId ? [{
          text: "Open the related ticket in your authenticated RunAudit workspace",
          url: new URL(`/dashboard/operations/${ticketId}`, siteUrl).toString()
        }] : ["Ticket link unavailable for this finding; review the recommendation in your authenticated workspace."])
      ];
    }) : ["No exception-led actions were generated by this screening run. Review the clean-screening result and confirm whether additional controls are required."];
    const laborLines = estimatedReviewHours !== null
      ? [
          `Potential labor opportunity: ${estimatedReviewHours.toFixed(2)} review hours | ${formatLabor(estimatedLaborExposure!, policies.laborCostCurrency!)} labor-cost equivalent.`,
          `Formula: ${currentManualReviewRows} unique affected records x ${policies.minutesPerException} customer-entered average review minutes / 60 x ${formatLabor(policies.laborCostPerHour!, policies.laborCostCurrency!)}/hour.`,
          "Period: this uploaded file and screening run only. Verification: ESTIMATE based on customer-supplied assumptions; not verified savings or a booked financial benefit.",
          `Evidence: ${evidenceRef}. Configure or update assumptions in the authenticated workspace: ${policyUrl}`,
        ]
      : [
          "Potential labor opportunity: Not quantified because customer review-time and hourly labor assumptions are not configured.",
          "No monetary value is inferred from flagged records. Set average review minutes per affected record and hourly labor cost to calculate a planning estimate.",
          `Configure assumptions in the authenticated workspace: ${policyUrl}`,
        ];
    const milestoneLines = [
      ...(optimization?.status === "active" && optimization.next_run_at
        ? [`Next improvement milestone: scheduled screening is configured. Next run: ${new Date(optimization.next_run_at).toISOString()}.`, "Verification: schedule record is active; actual completion remains subject to successful worker execution."]
        : ["Next improvement milestone: review and disposition the prioritized actions, then upload the next comparable data export.", "This report was generated from a manual upload. No recurring screening schedule is confirmed for this report."]),
      `Authenticated workspace: ${workspaceUrl}`,
      `Authenticated report route: ${reportUrl}`,
    ];
    const sections = [
      {
        heading: "Page 1 | Executive Decision Brief",
        lines: [
          "RUN AUDIT 6.0 | EXECUTIVE DECISION BRIEF",
          `Unique affected records: ${currentManualReviewRows.toLocaleString()} of ${result.rowCount.toLocaleString()} reviewed (${result.summary.manualReviewPercent}%). Source=${assetId}; calculation=distinct row indexes triggering at least one rule; period=${periodLabel}; verification=screening-derived; evidence=${run.id}.`,
          `Records reviewed: ${result.rowCount.toLocaleString()}. Source=${assetId}; calculation=parsed data-row count excluding header and blank lines; period=${periodLabel}; verification=parsed input; evidence=${run.id}.`,
          `Screening findings: ${result.findings.length}. Source=screening engine; calculation=generated finding count; period=${periodLabel}; verification=deterministic rule output, not independently confirmed; evidence=${run.id}.`,
          `Missing cells: ${result.missingCells}. Source=${assetId}; calculation=blank cells across parsed columns; period=${periodLabel}; verification=screening-derived; evidence=${run.id}.`,
          `Exact duplicate rows: ${result.duplicateRows}. Source=${assetId}; calculation=matching SHA-256 row fingerprints; period=${periodLabel}; verification=exact-match screening; evidence=${run.id}.`,
          `Boardroom Summary: RunAudit screened ${result.rowCount.toLocaleString()} records from the customer-provided file and identified ${currentManualReviewRows.toLocaleString()} unique records requiring review. The findings below are screening signals for management prioritization; they do not establish root cause, completed remediation, or verified financial savings.`,
          "WORK COMPLETED RECEIPT",
          `Actions performed: parsed ${result.rowCount} data rows across ${result.columnCount} columns; screened completeness, exact duplicates, recognized status exceptions and record freshness where evaluable; applied ${policyChecks.length} customer screening rules.`,
          `Screening result: ${result.findings.length} findings generated. These are screening outputs, not confirmed issues or completed corrective actions.`,
          "POTENTIAL LABOR OPPORTUNITY",
          ...laborLines,
          "NEXT IMPROVEMENT MILESTONE",
          ...milestoneLines,
          "EXECUTIVE EVIDENCE STANDARD",
          `Period: single upload completed ${periodLabel}. Source: customer CSV asset ${assetId}. Calculation: unique row indexes triggering one or more screening signals; duplicate triggers are counted once.`,
          `Verification: source-file screening result. Evidence reference: ${evidenceRef}. Audit run UUID: ${run.id}. Report UUID: ${reportId}.`,
        ]
      },
      {
        heading: "Page 2 | Exception Intelligence & Action Plan",
        pageBreakBefore: true,
        lines: [
          "EXCEPTION INTELLIGENCE PREVIEW",
          "Category | Signal count | Severity | Finding",
          ...(categoryLines.length ? categoryLines : ["No exception categories were raised by this screening run."]),
          ...exceptionLines,
          `Full evidence and record-level review: sign in to the authenticated customer workspace at ${workspaceUrl}`,
          `This report is delivered through the authenticated report route: ${reportUrl}`,
          "EXECUTIVE ACTION PLAN | TOP 3 PRIORITIES",
          "Priority identifies suggested sequencing. PRIORITIZE is not approval; no action is marked approved unless an authorized customer records that decision in the workspace.",
          ...actionLines,
          "Approval authority remains with the customer. Owner is unassigned until the customer designates an accountable person.",
        ]
      },
      {
        heading: "Page 3 | Appendix - Evidence & Methodology",
        pageBreakBefore: true,
        lines: [
          "RUN IDENTIFIERS AND SOURCE REFERENCES",
          `Audit run UUID: ${run.id}`,
          `Report UUID: ${reportId}`,
          `Source asset UUID: ${assetId}`,
          `Source type: customer-uploaded CSV | Completed: ${periodLabel}`,
          "METRIC EVIDENCE REGISTER",
          `Unique affected records | Source: CSV asset ${assetId} | Method: distinct row indexes with at least one screening signal | Period: this upload | Verification: screening-derived | Evidence: audit run ${run.id}`,
          `Records reviewed | Source: CSV asset ${assetId} | Method: parsed data-row count excluding header and blank lines | Period: this upload | Verification: parsed input | Evidence: audit run ${run.id}`,
          `Screening findings | Source: screening engine output | Method: generated finding count | Period: this upload | Verification: deterministic rule output, not independently confirmed issues | Evidence: audit run ${run.id}`,
          `Missing cells | Source: CSV asset ${assetId} | Method: count of blank cells in parsed columns | Period: this upload | Verification: screening-derived | Evidence: audit run ${run.id}`,
          `Exact duplicate rows | Source: CSV asset ${assetId} | Method: SHA-256 of canonicalized row values across uploaded columns | Period: this upload | Verification: exact-match screening | Evidence: audit run ${run.id}`,
          "CUSTOMER SCREENING RULES",
          ...policyChecks.map((check) => `${check.name}: ${check.status === "pass" ? "PASS" : check.status === "review" ? "REVIEW REQUIRED" : "NOT EVALUATED"} | Rule: ${check.rule}`),
          `Configured thresholds: missing values ${policies.missingValuePercent}%; duplicates ${policies.duplicatePercent}%; status exceptions ${policies.statusExceptionPercent}%; stale records ${policies.staleRecordPercent}%; stale age ${policies.staleDays} days.`,
          "CALCULATION ASSUMPTIONS",
          ...(estimatedReviewHours !== null
            ? [`Review effort estimate: unique affected records x customer-entered ${policies.minutesPerException} minutes / 60 = ${estimatedReviewHours.toFixed(2)} hours.`, `Labor-cost equivalent: estimated hours x customer-entered ${formatLabor(policies.laborCostPerHour!, policies.laborCostCurrency!)} per hour = ${formatLabor(estimatedLaborExposure!, policies.laborCostCurrency!)}.`]
            : ["No labor calculation performed. Required customer assumptions are incomplete."]),
          "COMPLIANCE AND USE DISCLAIMER",
          "This report reflects deterministic screening of the customer-provided file and configured rules for the stated period. It does not independently verify source-system completeness, transaction validity, business context, root cause, control effectiveness, remediation, or financial outcomes.",
          "Potential labor opportunity is an estimate based on customer-supplied assumptions. It is not actual savings, a booked benefit, an accounting loss, a forecast, or a guaranteed cost reduction.",
          "Findings are screening signals and should be validated by an authorized customer. Recommended actions are not approvals. No action is represented as approved or completed without a recorded customer disposition.",
          "This report is an operational management aid, not an audit opinion, assurance engagement, compliance certification, legal advice, or accounting advice.",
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
