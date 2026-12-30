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

    const deploymentOrigin = args.siteUrl || (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.NEXT_PUBLIC_SITE_URL || "https://runaudit.io");
    const parsedOrigin = new URL(deploymentOrigin);
    if (parsedOrigin.protocol !== "https:") throw new Error("Executive report links must use the secure HTTPS deployment origin.");
    const siteUrl = parsedOrigin.origin;
    const completedAt = new Date().toISOString();
    const workspaceUrl = siteUrl + "/dashboard";
    const policyUrl = siteUrl + "/dashboard/policies#labor-baseline";
    const periodLabel = new Date(completedAt).toISOString();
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
          `Estimated review workload: ${estimatedReviewHours.toFixed(2)} hours for ${currentManualReviewRows.toLocaleString()} unique records flagged for review.`,
          `Calculation: ${currentManualReviewRows} flagged records x ${policies.minutesPerException} customer-entered average review minutes / 60 = ${estimatedReviewHours.toFixed(2)} estimated hours.`,
          `Planning cost equivalent: ${formatLabor(estimatedLaborExposure!, policies.laborCostCurrency!)} at ${formatLabor(policies.laborCostPerHour!, policies.laborCostCurrency!)}/hour. This is an estimate of review workload cost, not savings.`,
          "Potential avoidable effort: Not quantified. A flagged record is not automatically avoidable work; the customer must validate which review steps can be prevented.",
          "Measured hours released: Not recorded. Requires a measured before/after intervention baseline.",
          "Verified financial benefit: Not established by this screening run. Requires a customer-approved, evidence-backed ledger entry.",
          { text: "Review or update your labor baseline", url: policyUrl }
        ]
      : [
          "Estimated review workload: Not quantified because the customer labor baseline is incomplete.",
          "Potential avoidable effort: Not quantified; flagged records are not automatically avoidable work.",
          "Measured hours released: Not recorded. Verified financial benefit: Not established.",
          "Discover Your Potential Labor Savings",
          "Enter your organization's hourly labor cost and average review time to estimate the administrative effort associated with the findings.",
          { text: "Calculate My Labor Opportunity", url: policyUrl }
        ];
    const sections = [
      {
        heading: "Page 1 | Executive Decision Brief",
        lines: [
          "CUSTOMER VALUE SCOREBOARD",
          `Unique Records Flagged for Review: ${currentManualReviewRows.toLocaleString()} of ${result.rowCount.toLocaleString()} records (${result.summary.manualReviewPercent}%). Source: customer-uploaded CSV. Method: union of run-scoped source row numbers across completeness, duplicate, status and freshness signals. Period: this upload. Verification: automated screening, not confirmation. Evidence: E1.`,
          `Records screened: ${result.rowCount.toLocaleString()}. Source: customer-uploaded CSV. Method: parsed data rows excluding header and blank lines. Period: this upload. Verification: parser count. Evidence: E2.`,
          `Screening findings: ${result.findings.length}. Source: screening engine. Method: generated rule findings. Period: this upload. Verification: deterministic screening signals, not confirmed issues. Evidence: E3.`,
          `Missing cells: ${result.missingCells}. Source: customer-uploaded CSV. Method: blank cells across parsed columns. Period: this upload. Verification: screening-derived. Evidence: E4.`,
          `Exact duplicate rows: ${result.duplicateRows}. Source: customer-uploaded CSV. Method: exact canonical row fingerprint matches; every row in a duplicate group is included in the review union. Period: this upload. Verification: exact-match screen. Evidence: E5.`,
          "BOARDROOM SUMMARY",
          `RunAudit screened ${result.rowCount.toLocaleString()} records and identified ${currentManualReviewRows.toLocaleString()} unique records flagged for review. These are evidence-backed screening signals for management prioritization, not confirmed operational exceptions, root causes, completed remediation, or verified financial savings.`,
          "WORK COMPLETED RECEIPT",
          `Parsed ${result.rowCount} data rows across ${result.columnCount} columns; screened completeness, exact duplicate rows, recognized status values and record freshness where evaluable; applied ${policyChecks.length} customer-configured screening rules.`,
          `The work receipt describes screening actions performed. It does not imply that the flagged records were individually investigated or corrected.`,
          "POTENTIAL LABOR OPPORTUNITY",
          ...laborLines,
          "NEXT IMPROVEMENT MILESTONE",
          "Review and disposition the prioritized actions, then upload the next comparable CSV export. This report comes from a manual upload; no automatic recurring CSV re-screening or cross-upload transaction matching is claimed.",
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
          { text: "Open the authenticated customer workspace to review record-level evidence", url: workspaceUrl },
          "EXECUTIVE ACTION PLAN | TOP 3 PRIORITIES",
          "Priority indicates suggested sequencing. PRIORITIZE is not approval. Owners remain customer-designated; no action is represented as approved or completed without an authorized disposition.",
          ...actionLines,
          "If a related ticket exists, the action link opens the authenticated, tenant-checked ticket detail page. If no matching ticket is available, no broken ticket link is printed.",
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
          `Source type: customer-uploaded CSV | Completed at: ${periodLabel}`,
          "METRIC EVIDENCE REGISTER",
          `E1 | Unique Records Flagged for Review | Source asset ${assetId} | Method: distinct 1-based CSV source row numbers (header is row 1), unioned across all row-level screening signals | Period: this ingestion run only | Verification: automated screening | Audit run: ${run.id}`,
          `E2 | Records screened | Source asset ${assetId} | Method: parsed data-row count | Period: this ingestion run only | Verification: parser output | Audit run: ${run.id}`,
          `E3 | Screening findings | Source: deterministic screening engine | Method: count of generated findings | Period: this ingestion run only | Verification: rule output, not independently confirmed issues | Audit run: ${run.id}`,
          `E4 | Missing cells | Source asset ${assetId} | Method: count of blank cells in parsed columns | Period: this ingestion run only | Verification: screening-derived | Audit run: ${run.id}`,
          `E5 | Exact duplicate rows | Source asset ${assetId} | Method: exact SHA-256 row fingerprints; all members of duplicate groups are flagged | Period: this ingestion run only | Verification: exact-match screening | Audit run: ${run.id}`,
          "RECORD IDENTITY AND PERIOD COMPARABILITY",
          `The current CSV review uses ingestion run ${run.id} plus the source row number as its evidence identity. A row number is not a stable business-record identifier. No claim is made that a transaction or entity in this upload is the same record as one in a prior upload. Cross-upload matching requires a verified tenant, source system, entity type and stable business key; these were not supplied as a governed identity mapping in this CSV upload.`,
          "CUSTOMER SCREENING RULES",
          ...policyChecks.map((check) => `${check.name}: ${check.status === "pass" ? "[PASS]" : check.status === "review" ? "[REVIEW]" : "[NOT EVALUATED]"} | Rule: ${check.rule}`),
          `Configured thresholds: missing values ${policies.missingValuePercent}%; duplicates ${policies.duplicatePercent}%; status exceptions ${policies.statusExceptionPercent}%; stale records ${policies.staleRecordPercent}%; stale age ${policies.staleDays} days.`,
          "CALCULATION ASSUMPTIONS AND VALUE CLASSIFICATIONS",
          ...(estimatedReviewHours !== null
            ? [`Estimated review workload: ${currentManualReviewRows} unique flagged records x customer-entered ${policies.minutesPerException} minutes / 60 = ${estimatedReviewHours.toFixed(2)} hours.`, `Estimated workload cost equivalent: ${estimatedReviewHours.toFixed(2)} hours x ${formatLabor(policies.laborCostPerHour!, policies.laborCostCurrency!)} per hour = ${formatLabor(estimatedLaborExposure!, policies.laborCostCurrency!)}. This is not a verified benefit.`]
            : ["No workload calculation performed; labor assumptions are incomplete."]),
          "Potential avoidable effort is not calculated from screening counts. It requires a validated subset of tasks that can actually be prevented.",
          "Measured hours released require recorded before-and-after time measurements tied to an approved intervention.",
          "Verified financial benefit requires customer-approved, source-backed evidence with verification_status=verified. No such benefit is inferred here.",
          "COMPLIANCE AND USE DISCLAIMER",
          "This report reflects deterministic screening of a customer-provided file and configured rules for the stated period. It does not independently verify source-system completeness, transaction validity, business context, root cause, control effectiveness, remediation, or financial outcomes.",
          "Freshness signals identify older records for review; they are not automatically classified as confirmed operational exceptions.",
          "Findings are screening signals and should be validated by an authorized customer. Recommended actions are not approvals. No action is represented as approved or completed without a recorded customer disposition.",
          "This report is an operational management aid, not an audit opinion, assurance engagement, compliance certification, legal advice, or accounting advice.",
        ]
      }
    ];

    const pdf = generateExecutivePdf({
      title: "RunAudit 6.0 | Executive Decision Brief",
      subtitle: "Customer value, evidence and prioritized action plan",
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
      summary: { ...result.summary, manualReviewRows: result.manualReviewRows, flaggedSourceRowNumbers: result.flaggedSourceRowNumbers, estimatedReviewHours, estimatedLaborExposure, laborCostCurrency: policies.laborCostCurrency },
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
