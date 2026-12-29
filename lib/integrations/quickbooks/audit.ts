import type { SupabaseClient } from "@supabase/supabase-js";
import { buildQuickBooksFindings, type QuickBooksAuditRecord, type QuickBooksFinding } from "./analytics.ts";
import { analyzeAccountsPayable } from "../../finance/ap/analyze.ts";
import { mapQuickBooksBillsToAP } from "../../finance/ap/quickbooks-adapter.ts";
import { persistQuickBooksBillGraph } from "../../intelligence/quickbooks-graph.ts";
import { buildAccountConcentration, buildAccountConcentrationReviewCandidates } from "../../intelligence/account-concentration.ts";
import { generateExecutivePdf } from "../../reports/pdf.ts";

const PAGE_SIZE = 1000;
const MAX_ANALYSIS_RECORDS = 100000;

function formatMinorUnits(value: number, currency: string): string {
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(value / (10 ** digits));
}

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
      .in("record_status", ["normalized", "archived"])
      .in("entity_type", ["Account", "Bill", "Purchase", "Invoice", "Vendor", "Department", "Class"])
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error("Unable to load normalized QuickBooks records for analysis.");
    const page = (data || []) as QuickBooksAuditRecord[];
    if (page.length) {
      const { data: versions, error: versionsError } = await admin.from("integration_source_record_versions")
        .select("id,entity_type,source_record_id,source_fingerprint,created_at")
        .eq("user_id", userId)
        .eq("connection_id", connectionId)
        .in("source_record_id", [...new Set(page.map((record) => record.source_record_id))])
        .in("source_fingerprint", [...new Set(page.map((record) => record.source_fingerprint))]);
      if (versionsError) throw new Error("Unable to verify immutable QuickBooks source versions.");
      const versionByKey = new Map<string, { id: string; created_at: string }>((versions || []).map((version) => [
        [version.entity_type, version.source_record_id, version.source_fingerprint].join("|"),
        { id: version.id, created_at: version.created_at },
      ] as const));
      for (const record of page) {
        const version = versionByKey.get([record.entity_type, record.source_record_id, record.source_fingerprint].join("|"));
        if (!version?.id || !version.created_at) throw new Error("A normalized QuickBooks record is missing its immutable source version timestamp; analysis was stopped to preserve evidence traceability.");
        record.source_version_id = version.id;
        record.source_version_created_at = version.created_at;
      }
    }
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
  const asOfDate = new Date().toISOString();
  const graphStats = await persistQuickBooksBillGraph(admin, userId, typedRecords);
  const accountConcentration = buildAccountConcentration(typedRecords);
  const accountReviewCandidates = buildAccountConcentrationReviewCandidates(accountConcentration);
  const accountReviewFindings: QuickBooksFinding[] = accountReviewCandidates.map((candidate) => {
    const sourceRefs = candidate.source_refs.map((source) => {
      const record = typedRecords.find((item) => item.connection_id === source.connection_id && item.entity_type === "Bill" && item.source_record_id === source.source_record_id);
      if (!record?.source_version_id) throw new Error("Expense category review candidate is missing immutable Bill source-version provenance.");
      return {
        provider: "quickbooks", connection_id: record.connection_id, sync_run_id: record.sync_run_id,
        entity_type: record.entity_type, source_record_row_id: record.id, source_record_id: record.source_record_id,
        source_version_id: record.source_version_id, source_fingerprint: record.source_fingerprint,
        line_ids: source.line_ids,
      };
    });
    return {
      severity: "medium", category: "expense_category_concentration_review",
      title: "High-concentration expense category merits optimization review",
      description: candidate.account_name + " represents " + candidate.share_percent + "% of categorized QuickBooks Bill-line spend for " + candidate.company_label + " (" + formatMinorUnits(candidate.amount_minor_units, candidate.currency) + " across " + candidate.bill_count + " bills). This is a quantified review candidate, not a finding of waste or a savings estimate.",
      evidence: {
        method: "Account-based Bill-line spend concentration threshold v1 (at least 35% and at least 3 bills)",
        calculation: formatMinorUnits(candidate.amount_minor_units, candidate.currency) + " / categorized Bill-line spend in " + candidate.currency + " = " + candidate.share_percent + "%",
        amount_minor_units: candidate.amount_minor_units, currency: candidate.currency,
        share_percent: candidate.share_percent, bill_count: candidate.bill_count,
        source_ref_sample_limit: 25, source_refs_are_sampled: true,
        ruleset_version: "qbo-expense-category-review-v1", confidence: "medium", source_refs: sourceRefs,
        assumptions: [
          "Concentration is a prioritization signal, not proof of waste, overspend, or poor value.",
          "No savings amount is estimated; any opportunity must be validated against contract terms, usage, service levels and an approved baseline.",
        ],
      },
      recommendation: {
        priority: "medium", title: "Validate high-concentration expense category",
        description: "Review supplier contracts, utilization, unit pricing, duplicate tools and purchasing controls for this category. Compare against an approved budget and service requirements, assign an owner, and quantify any opportunity only after the baseline and proposed change are verified.",
        expected_outcome: "Identify evidence-backed procurement or usage improvements without assuming savings or degrading required service.",
      },
    };
  });
  const apRecords = mapQuickBooksBillsToAP(typedRecords);
  const apAnalysis = analyzeAccountsPayable(apRecords, { asOfDate });
  const apSourceById = new Map(typedRecords.map((record) => [record.source_version_id, record]));
  const apControlFindings: QuickBooksFinding[] = apAnalysis.findings
    .filter((finding) => finding.category !== "duplicate_invoice" && finding.category !== "duplicate_document_conflict")
    .map((finding) => {
      const sourceRefs = finding.source_record_ids.map((id) => {
        const record = apSourceById.get(id);
        if (!record) throw new Error("AP finding references a source record outside the loaded tenant dataset.");
        return {
          provider: "quickbooks",
          connection_id: record.connection_id,
          sync_run_id: record.sync_run_id,
          entity_type: record.entity_type,
          source_record_row_id: record.id,
          source_record_id: record.source_record_id,
          source_version_id: record.source_version_id,
          source_fingerprint: record.source_fingerprint,
        };
      });
      const vendorVersionId = finding.evidence.vendor_master_source_version_id;
      if (typeof vendorVersionId === "string") {
        const vendor = apSourceById.get(vendorVersionId);
        if (!vendor || vendor.entity_type !== "Vendor") {
          throw new Error("AP vendor finding references a vendor master outside the loaded tenant dataset.");
        }
        sourceRefs.push({
          provider: "quickbooks",
          connection_id: vendor.connection_id,
          sync_run_id: vendor.sync_run_id,
          entity_type: vendor.entity_type,
          source_record_row_id: vendor.id,
          source_record_id: vendor.source_record_id,
          source_version_id: vendor.source_version_id,
          source_fingerprint: vendor.source_fingerprint,
        });
      }
      const titleByCategory: Record<string, string> = {
        po_amount_mismatch: "Invoice amount differs from purchase-order evidence",
        missing_receipt_evidence: "Expected receipt evidence is missing",
        approval_bottleneck: "Invoice approval cycle exceeds the review threshold",
        overdue_payment: "Supplier bill remains overdue",
        vendor_master_exception: "Supplier bill references an inactive vendor",
      };
      const title = titleByCategory[finding.category] || "Accounts payable control exception";
      return {
        severity: finding.severity,
        category: `accounts_payable_${finding.category}`,
        title,
        description: finding.explanation,
        evidence: {
          method: `Deterministic AP rule ${finding.rule_id}`,
          calculation: JSON.stringify(finding.evidence),
          confidence: finding.confidence,
          ruleset_version: finding.ruleset_version,
          finding_key: finding.finding_key,
          source_refs: sourceRefs,
          assumptions: ["This is a review signal, not proof of loss, realized savings, or authorization to change a payment."],
        },
        recommendation: {
          priority: finding.severity,
          title: `Review: ${title.toLowerCase()}`,
          description: "Validate the linked source documents and supporting records, record the disposition, and obtain the required human approval before any operational change.",
          expected_outcome: "Improve accounts-payable control coverage while preserving source evidence and an auditable decision trail.",
        },
      };
    });
  const findings = [...buildQuickBooksFindings(typedRecords), ...apControlFindings, ...accountReviewFindings];
  const apEvidenceGapCounts = apAnalysis.evidence_gaps.reduce<Record<string, number>>((counts, gap) => {
    counts[gap.rule_id] = (counts[gap.rule_id] || 0) + 1;
    return counts;
  }, {});
  const { data: existingRun, error: existingError } = await admin.from("audit_runs")
    .select("id")
    .eq("integration_sync_run_id", syncRunId)
    .eq("user_id", userId)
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
      operational_intelligence_graph: {
        entities_upserted: graphStats.entitiesUpserted,
        observations_recorded: graphStats.observationsRecorded,
        relationships_recorded: graphStats.relationshipsRecorded,
        vendor_master_records_included: typedRecords.some((record) => record.entity_type === "Vendor"),
        unmatched_vendor_references_are_reference_only: true,
      },
      expense_category_review_candidates: accountReviewFindings.length,
      expense_category_intelligence: accountConcentration.map((group) => ({
        currency: group.currency,
        total_categorized_amount_minor_units: group.total_categorized_amount_minor_units,
        categorized_line_count: group.categorized_line_count,
        categorized_bill_count: group.categorized_bill_count,
        account_count: group.account_count,
        uncategorized_bill_count: group.uncategorized_bill_count,
        top_accounts: group.top_accounts.slice(0, 10),
      })),
      accounts_payable_controls: {
        ruleset_version: apAnalysis.ruleset_version,
        bill_records_assessed: apAnalysis.records_assessed,
        control_findings_count: apAnalysis.findings.length,
        evidence_gap_count: apAnalysis.evidence_gaps.length,
        evidence_gaps_by_rule: apEvidenceGapCounts,
        source_version_provenance_complete: apRecords.every((record) => Boolean(apSourceById.get(record.source_id)?.source_version_id)),
        as_of_date: asOfDate,
      },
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
      .eq("user_id", userId)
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
          `Operational graph entities upserted: ${graphStats.entitiesUpserted}`,
          `Operational graph observations recorded: ${graphStats.observationsRecorded}`,
          `Operational graph relationships recorded: ${graphStats.relationshipsRecorded}`,
          "Vendor references link to versioned QuickBooks Vendor masters when available; unmatched references remain explicitly unverified.",
          `AP bills assessed: ${apAnalysis.records_assessed}`,
          `AP control findings: ${apAnalysis.findings.length}`,
          `AP evidence gaps: ${JSON.stringify(apEvidenceGapCounts)}`,
          `AP analysis as of: ${asOfDate}`,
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
        heading: "Operational intelligence graph coverage",
        lines: [
          `Entities upserted: ${graphStats.entitiesUpserted}`,
          `Versioned observations recorded: ${graphStats.observationsRecorded}`,
          `Source-backed relationships recorded: ${graphStats.relationshipsRecorded}`,
          "Bill entities retain immutable source-version observations. Vendor references are explicitly marked as reference-only, not verified vendor master records.",
        ],
      },
      {
        heading: "Expense category intelligence",
        lines: accountConcentration.length ? accountConcentration.flatMap((group) => [
          group.currency + ": " + group.total_categorized_amount_minor_units + " minor units across " + group.categorized_line_count + " categorized lines, " + group.categorized_bill_count + " bills and " + group.account_count + " accounts.",
          "Bills with incomplete category coverage: " + group.uncategorized_bill_count + ".",
          ...group.top_accounts.slice(0, 10).map((account) =>
            account.account_name + " (" + account.company_label + "): " + account.amount_minor_units + " minor units; " + account.share_percent + "% of categorized amount; " + account.bill_count + " bills; " + account.line_count + " lines."
          ),
          "",
        ]) : ["No account-based Bill expense lines were available for category concentration analysis."],
      },
      {
        heading: "Accounts payable evidence coverage",
        lines: [
          `Ruleset: ${apAnalysis.ruleset_version}`,
          `Bill records assessed: ${apAnalysis.records_assessed}`,
          `Control findings: ${apAnalysis.findings.length}`,
          `Evidence gaps by control: ${JSON.stringify(apEvidenceGapCounts)}`,
          "QuickBooks normalized Bill records currently provide transaction date, document number, vendor reference, total, due date, currency and balance.",
          "Purchase-order matching, goods-receipt evidence, approval history and settlement dates remain unverified unless separately connected source evidence is available. Vendor lifecycle status is assessed only where a versioned QuickBooks Vendor master exists.",
          "QuickBooks Purchase entities are not treated as purchase orders.",
        ],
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
        accounts_payable_controls: summary.accounts_payable_controls,
        operational_intelligence_graph: summary.operational_intelligence_graph,
        expense_category_intelligence: summary.expense_category_intelligence,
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
