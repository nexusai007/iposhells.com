import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeCsv } from "./audit-engine.ts";
import { generateExecutivePdf } from "./reports/pdf.ts";
import { calculateLaborOpportunity, calculateMeasuredHoursReleased, calculateValueOfMeasuredTimeReleased, formatCurrencyMinorUnits, formatHundredths, summarizeVerifiedNetFinancialBenefit, summarizeVerifiedRealizedSavings } from "./reports/value-calculations.ts";
import { generateExecutivePdf as generateLegacyExecutivePdf } from "./reports/legacy-pdf.ts";
import { buildReportFailureAlert, REPORT_FAILURE_ALERT_WINDOW_HOURS } from "./reports/failure-alert.ts";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, type CustomerScreeningPolicies } from "./intelligence/customer-screening-policies.ts";

export async function executeCsvAudit(args: {
  admin: SupabaseClient;
  userId: string;
  assetId: string;
  csvText: string;
  policies?: CustomerScreeningPolicies;
  siteUrl?: string;
  customerOrganization?: string;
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
  let reportGenerationStarted = false;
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
    const signalFindings = result.findings.filter((finding) => finding.severity !== "info");
    const baselineResult = await admin.from("customer_labor_baselines")
      .select("id,version,loaded_hourly_rate,average_review_minutes,eligible_review_percent,potential_avoidable_percent,currency,baseline_source,measurement_period_start,measurement_period_end,approval_status,approved_at")
      .eq("user_id", userId).eq("approval_status", "approved")
      .order("version", { ascending: false }).limit(1).maybeSingle();
    // Missing baseline schema in an older preview is fail-closed: no estimate is shown.
    const laborBaseline = baselineResult.error ? null : baselineResult.data;
    const laborOpportunity = laborBaseline
      ? calculateLaborOpportunity(currentManualReviewRows, {
          loaded_hourly_rate: laborBaseline.loaded_hourly_rate,
          average_review_minutes: laborBaseline.average_review_minutes,
          eligible_review_percent: laborBaseline.eligible_review_percent,
          potential_avoidable_percent: laborBaseline.potential_avoidable_percent,
          currency: laborBaseline.currency
        })
      : null;
    const eligibleReviewCount = laborOpportunity?.eligibleReviewCount ?? null;
    const reviewHoursHundredths = laborOpportunity ? BigInt(laborOpportunity.reviewHoursHundredths) : null;
    const avoidableHoursHundredths = laborOpportunity ? BigInt(laborOpportunity.potentialAvoidableHoursHundredths) : null;
    const reviewCostMinorUnits = laborOpportunity ? BigInt(laborOpportunity.estimatedReviewCostMinorUnits) : null;
    const potentialAvoidableValueMinorUnits = laborOpportunity ? BigInt(laborOpportunity.potentialAvoidableValueMinorUnits) : null;
    const hoursText = (hundredths: bigint | null) => hundredths === null ? "Not established" : formatHundredths(hundredths);
    const formatMinor = (minor: bigint | null, currency: string) =>
      minor === null ? "Not established" : formatCurrencyMinorUnits(minor, currency);
    const estimatedReviewHours = reviewHoursHundredths === null ? null : Number(reviewHoursHundredths) / 100;
    const estimatedLaborExposure = reviewCostMinorUnits === null || !laborBaseline ? null : formatMinor(reviewCostMinorUnits, laborBaseline.currency);
    const potentialAvoidableHours = avoidableHoursHundredths === null ? null : Number(avoidableHoursHundredths) / 100;
    const potentialAvoidableValue = potentialAvoidableValueMinorUnits === null || !laborBaseline ? null : formatMinor(potentialAvoidableValueMinorUnits, laborBaseline.currency);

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
        const { data: entitlement } = await admin.from("subscriptions")
          .select("status,workflow_ids").eq("user_id", userId).maybeSingle();
        const ticketWorkflowAllowed = entitlement?.status === "active"
          && Array.isArray(entitlement.workflow_ids)
          && entitlement.workflow_ids.includes("ticket-triage-routing");
        if (ticketWorkflowAllowed) {
          // Tickets are created by the finding trigger. Only use a ticket linked
          // to this exact finding, audit run, tenant and entitled workflow.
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
    }
    let persistedRecommendations: Array<{ id: string }> = [];
    if (recommendationRows.length) {
      const { data, error } = await admin.from("audit_recommendations").insert(recommendationRows).select("id");
      if (error) throw new Error("Unable to save audit recommendations.");
      persistedRecommendations = (data || []) as Array<{ id: string }>;
    }
    resultsPersisted = true;

    const deploymentOrigin = args.siteUrl || (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.NEXT_PUBLIC_SITE_URL || "https://runaudit.io");
    const parsedOrigin = new URL(deploymentOrigin);
    if (parsedOrigin.protocol !== "https:") throw new Error("Executive report links must use the secure HTTPS deployment origin.");
    const siteUrl = parsedOrigin.origin;
    const workspaceUrl = siteUrl + "/dashboard";
    const policyUrl = siteUrl + "/dashboard/policies#labor-baseline";
    const policyChecks = (Array.isArray(result.summary.policyChecks) ? result.summary.policyChecks : []) as Array<{ name: string; status: string; rule: string }>;
    const exceptionLines = result.findings
      .filter((finding) => finding.category === "operational_exceptions")
      .map((finding) => {
        const evidence = finding.evidence as Record<string, unknown>;
        return `Status exception signal | ${String(evidence.exceptionRecords ?? "n/a")} records | ${String(evidence.exceptionPercent ?? "n/a")}% | ${finding.title}`;
      });
    const categoryLines = signalFindings.map((finding) => {
      const evidence = finding.evidence as Record<string, unknown>;
      const count = evidence.exceptionRecords ?? evidence.missingRecords ?? evidence.duplicateRows ?? evidence.olderThan90Days ?? "See evidence";
      return {
        columns: [finding.category.replaceAll("_", " "), String(count), finding.severity.toUpperCase(), finding.title],
        columnWidths: [118, 58, 62, 278],
        kind: "tableRow" as const
      };
    }).slice(0, 12);
    const topActions = [...signalFindings]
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
    const recommendationIds = persistedRecommendations.map((item) => item.id).filter(Boolean);
    const interventionResult = recommendationIds.length
      ? await admin.from("improvement_interventions")
          .select("id,recommendation_id,status,completed_at,verified_at,actual_resolution_minutes,approval_required,approved_at")
          .eq("user_id", userId).in("recommendation_id", recommendationIds)
      : { data: [], error: null };
    if (interventionResult.error) throw new Error("Improvement status could not be verified for the executive report.");
    const interventions = (interventionResult.data || []) as Array<{
      id: string; recommendation_id: string; status: string; completed_at: string | null;
      verified_at: string | null; actual_resolution_minutes: number | null;
      approval_required: boolean; approved_at: string | null;
    }>;
    const eligibleInterventions = interventions.filter((item) =>
      item.status === "completed" && Boolean(item.completed_at) && Boolean(item.verified_at) &&
      (!item.approval_required || Boolean(item.approved_at))
    );
    const interventionIds = eligibleInterventions.map((item) => item.id);
    const measurementResult = interventionIds.length
      ? await admin.from("improvement_measurements")
          .select("id,intervention_id,measurement_type,metric_key,period_start,period_end,numeric_value,unit,currency,outcome_state,evidence_refs,method,sample_size,confidence_low,confidence_high,measured_at")
          .eq("user_id", userId).in("intervention_id", interventionIds)
      : { data: [], error: null };
    if (measurementResult.error) throw new Error("Improvement measurement evidence could not be verified.");
    const measurements = (measurementResult.data || []) as Array<{
      id: string; intervention_id: string; measurement_type: string; metric_key: string;
      period_start: string; period_end: string; numeric_value: number | string; unit: string;
      currency: string | null; outcome_state: string; evidence_refs: unknown; method: string;
      sample_size: number | null; confidence_low: number | string | null;
      confidence_high: number | string | null; measured_at: string;
    }>;
    const sourceIdsForMeasurement = (item: typeof measurements[number]) =>
      Array.isArray(item.evidence_refs)
        ? [...new Set(item.evidence_refs.filter((ref: any) => ref?.type === "source_version" && typeof ref.id === "string").map((ref: any) => ref.id as string))]
        : [];
    const candidatePairs: Array<{
      interventionId: string; baseline: typeof measurements[number]; followUp: typeof measurements[number];
      deltaHundredths: bigint; sourceIds: string[];
    }> = [];
    for (const interventionId of interventionIds) {
      const items = measurements.filter((item) =>
        item.intervention_id === interventionId && item.metric_key === "review_hours" && item.unit.toLowerCase() === "hours"
      );
      const baselines = items.filter((item) =>
        item.measurement_type === "baseline" && sourceIdsForMeasurement(item).length > 0
      ).sort((a, b) => b.measured_at.localeCompare(a.measured_at));
      const followUps = items.filter((item) =>
        ["follow_up", "recurrence"].includes(item.measurement_type) &&
        ["sustained", "partially_sustained", "reversed"].includes(item.outcome_state) &&
        sourceIdsForMeasurement(item).length > 0
      ).sort((a, b) => b.measured_at.localeCompare(a.measured_at));
      for (const followUp of followUps) {
        const followUpStart = Date.parse(followUp.period_start);
        const matchingBaseline = baselines.find((baseline) => {
          const baselineEnd = Date.parse(baseline.period_end);
          const duration = (periodStart: string, periodEnd: string) =>
            Math.round((Date.parse(periodEnd) - Date.parse(periodStart)) / 86400000);
          return Number.isFinite(followUpStart) && Number.isFinite(baselineEnd) &&
            followUpStart > baselineEnd &&
            duration(baseline.period_start, baseline.period_end) === duration(followUp.period_start, followUp.period_end);
        });
        if (!matchingBaseline) continue;
        const sourceIds = [...new Set([...sourceIdsForMeasurement(matchingBaseline), ...sourceIdsForMeasurement(followUp)])];
        candidatePairs.push({
          interventionId,
          baseline: matchingBaseline,
          followUp,
          deltaHundredths: BigInt(calculateMeasuredHoursReleased(matchingBaseline.numeric_value, followUp.numeric_value)),
          sourceIds
        });
        break;
      }
    }
    const measurementSourceUse = new Map<string, number>();
    for (const pair of candidatePairs) for (const sourceId of pair.sourceIds) {
      measurementSourceUse.set(sourceId, (measurementSourceUse.get(sourceId) || 0) + 1);
    }
    const measuredPairs = candidatePairs.filter((pair) =>
      pair.sourceIds.every((sourceId) => measurementSourceUse.get(sourceId) === 1)
    );
    const measuredHoursReleasedHundredths = measuredPairs.reduce((sum, pair) => sum + pair.deltaHundredths, 0n);
    const hasMeasuredLaborImpact = measuredPairs.length > 0;
    const measuredHoursReleased = hasMeasuredLaborImpact ? Number(measuredHoursReleasedHundredths) / 100 : null;
    const measuredHoursReleasedDisplay = hasMeasuredLaborImpact ? formatHundredths(measuredHoursReleasedHundredths) : null;
    const measuredByPeriod = new Map<string, { periodStart: string; periodEnd: string; hoursHundredths: bigint; interventionCount: number }>();
    for (const pair of measuredPairs) {
      const key = pair.followUp.period_start + "|" + pair.followUp.period_end;
      const current = measuredByPeriod.get(key);
      measuredByPeriod.set(key, {
        periodStart: pair.followUp.period_start,
        periodEnd: pair.followUp.period_end,
        hoursHundredths: (current?.hoursHundredths || 0n) + pair.deltaHundredths,
        interventionCount: (current?.interventionCount || 0) + 1
      });
    }
    const measuredTimeReleaseByPeriod = [...measuredByPeriod.values()]
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart) || a.periodEnd.localeCompare(b.periodEnd))
      .map((item) => {
        const valueMinorUnits = laborBaseline
          ? calculateValueOfMeasuredTimeReleased(item.hoursHundredths, laborBaseline.loaded_hourly_rate, laborBaseline.currency)
          : null;
        return {
          periodStart: item.periodStart,
          periodEnd: item.periodEnd,
          hoursHundredths: item.hoursHundredths.toString(),
          hours: formatHundredths(item.hoursHundredths),
          interventionCount: item.interventionCount,
          valueMinorUnits,
          valueDisplay: valueMinorUnits === null || !laborBaseline ? "Not established" : formatCurrencyMinorUnits(valueMinorUnits, laborBaseline.currency)
        };
      });
    const valueOfMeasuredTimeReleasedMinorUnits = hasMeasuredLaborImpact && laborBaseline
      ? calculateValueOfMeasuredTimeReleased(measuredHoursReleasedHundredths, laborBaseline.loaded_hourly_rate, laborBaseline.currency)
      : null;
    const valueOfMeasuredTimeReleasedDisplay = valueOfMeasuredTimeReleasedMinorUnits === null || !laborBaseline
      ? null
      : formatCurrencyMinorUnits(valueOfMeasuredTimeReleasedMinorUnits, laborBaseline.currency);

    const financialResult = await admin.from("financial_evidence_entries")
      .select("id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,calculation_version,supersedes_entry_id,methodology")
      .eq("user_id", userId).eq("audit_run_id", run.id);
    if (financialResult.error) throw new Error("Financial evidence could not be reconciled for the executive report.");
    const financialEvidence = (financialResult.data || []) as Array<{
      id: string; evidence_kind: string; amount_minor_units: number | string; currency: string;
      period_start: string; period_end: string; verification_status: string;
      calculation_version: string; supersedes_entry_id: string | null; methodology: Record<string, unknown> | null;
    }>;
    const financialSourceResult = financialEvidence.length
      ? await admin.from("financial_evidence_sources").select("evidence_entry_id,source_version_id")
          .eq("user_id", userId).in("evidence_entry_id", financialEvidence.map((item) => item.id))
      : { data: [], error: null };
    if (financialSourceResult.error) throw new Error("Financial source evidence could not be reconciled for the executive report.");
    const financialSources = (financialSourceResult.data || []) as Array<{ evidence_entry_id: string; source_version_id: string }>;
    const verifiedSavingsByPeriod = summarizeVerifiedRealizedSavings(financialEvidence, financialSources);
    const verifiedSavingsLines = verifiedSavingsByPeriod.map((item) => {
      const label = item.classification === "verified_benefit"
        ? "Verified realized savings"
        : item.classification === "verified_negative_outcome"
          ? "Verified negative realized outcome"
          : "Verified zero realized outcome";
      return label + ": " + formatMinor(BigInt(item.amountMinorUnits), item.currency) +
        "; period " + item.periodStart + " to " + item.periodEnd +
        "; " + item.sourceCount + " unique immutable source version(s).";
    });
    const verifiedSavingsEstablished = verifiedSavingsByPeriod.some((item) => item.classification === "verified_benefit");
    const verifiedNetBenefitByPeriod = summarizeVerifiedNetFinancialBenefit(financialEvidence, financialSources);
    const verifiedNetBenefitLines = verifiedNetBenefitByPeriod.map((item) =>
      `Verified net financial outcome: ${formatCurrencyMinorUnits(item.netBenefitMinorUnits, item.currency)} (${item.classification.replaceAll("_", " ")}); realized savings ${formatCurrencyMinorUnits(item.realizedSavingsMinorUnits, item.currency)} less verified incremental costs ${formatCurrencyMinorUnits(item.incrementalCostsMinorUnits, item.currency)} and RunAudit fees ${formatCurrencyMinorUnits(item.runAuditFeesMinorUnits, item.currency)}; period ${item.periodStart} to ${item.periodEnd}; ${item.sourceCount} unique immutable source version(s).`
    );
    const verifiedNetBenefitEstablished = verifiedNetBenefitByPeriod.length > 0;
    const completedInterventions = interventions.filter((item) => item.status === "completed" && item.completed_at);
    const highestPriority = topActions[0];
    const priorityAction = highestPriority
      ? `${highestPriority.recommendation.priority.toUpperCase()}: ${highestPriority.recommendation.title}`
      : "No priority action required by the configured screening thresholds.";
    const optimizationResult = await admin.from("optimization_programs")
      .select("status,cadence_days,last_run_at,next_run_at").eq("user_id", userId).maybeSingle();
    const optimization = optimizationResult.error ? null : optimizationResult.data;
    const completedAt = new Date().toISOString();
    const periodLabel = new Date(completedAt).toISOString();
    const customerOrganization = (args.customerOrganization || "Customer organization").slice(0, 120);
    const assessmentDate = new Date(completedAt).toLocaleDateString("en-CA");
    const reportingPeriod = "Not established from the uploaded source data";
    const screeningChecksCompleted = policyChecks.filter((item) => item.status !== "not_evaluated").length;
    const laborLines = [
      ...(laborBaseline && estimatedReviewHours !== null
        ? [
          `Estimated review workload: ${eligibleReviewCount} eligible records x ${Number(laborBaseline.average_review_minutes).toFixed(2)} customer-approved minutes / 60 = ${hoursText(reviewHoursHundredths)} hours.`,
          `Potential avoidable effort: ${hoursText(avoidableHoursHundredths)} hours, using the approved ${Number(laborBaseline.potential_avoidable_percent).toFixed(1)}% avoidable-effort assumption.`,
          `Estimated value of potential time: ${formatMinor(potentialAvoidableValueMinorUnits, laborBaseline.currency)} at the approved loaded labor rate. This is estimated capacity value, not realized savings.`,
          `Estimated workload cost equivalent: ${formatMinor(reviewCostMinorUnits, laborBaseline.currency)}. This is not a cost incurred, avoided, or saved.`
        ]
        : [
          "Estimated review workload: Not established because there is no complete, customer-approved labor baseline.",
          "Potential avoidable effort: Not established. Flagged records are not automatically eligible for manual review or avoidable."
        ]),
      `Measured hours released: ${hasMeasuredLaborImpact ? measuredHoursReleasedDisplay + " hours" : "Not established - no verified, comparable baseline and follow-up measurement pair."}`,
      `Value of measured time released: ${valueOfMeasuredTimeReleasedDisplay || "Not established"}; negative time release is preserved as an increase in effort.`,
      ...verifiedSavingsLines,
      ...(verifiedNetBenefitLines.length ? verifiedNetBenefitLines : ["Verified net financial benefit: Not established - verified realized savings, incremental costs and RunAudit fees with unique immutable source evidence are not all reconciled for the same currency and reporting period."]),
      ...(laborBaseline
        ? [{ text: "Review or update your approved labor baseline", url: policyUrl }]
        : [
          "Discover Your Potential Labor Savings",
          "Enter your organization's loaded hourly labor cost, eligible review share, average review time and avoidable-effort assumption to estimate administrative capacity.",
          { text: "Calculate My Labor Opportunity", url: policyUrl }
        ])
    ];
    const zeroFindings = signalFindings.length === 0;
    const negativeMeasuredEfficiency = hasMeasuredLaborImpact && measuredHoursReleasedHundredths < 0n;
    const statusRows = [
      `Assessment completed: YES - audit run ${run.id} completed after report registration.`,
      `Opportunities identified: ${signalFindings.length ? "YES - " + signalFindings.length + " screening opportunities" : "NO - no exceptions detected under the configured screening rules"}.`,
      `Actions prioritized: ${topActions.length ? "YES - " + topActions.length + " recommendations presented; approval not implied" : "NO - no priority action generated"}.`,
      `Improvements implemented: ${completedInterventions.length} recorded completed intervention(s).`,
      `Labor impact measured: ${negativeMeasuredEfficiency ? "YES - processing effort increased compared with the approved baseline" : hasMeasuredLaborImpact ? "YES - approved intervention with source-backed, comparable baseline and follow-up review_hours measurements" : "NOT ESTABLISHED"}.`,
      `Financial benefit verified: ${verifiedSavingsEstablished ? "YES - positive source-backed realized-savings evidence exists" : "NOT ESTABLISHED"}.`,
      `Net financial benefit: ${verifiedNetBenefitEstablished ? "YES - realized savings less verified incremental costs and RunAudit fees reconciled by currency and period" : "NOT ESTABLISHED - required evidence is incomplete or not uniquely attributable"}.`
    ];
    const nextMilestone = optimization?.status === "active" && optimization.next_run_at
      ? `Next scheduled optimization milestone: ${new Date(optimization.next_run_at).toLocaleString("en-CA")} (cadence ${optimization.cadence_days} days). This CSV assessment itself was initiated by a manual upload; scheduled execution must not be confused with automatic source-system refresh.`
      : "Next improvement milestone: Review and disposition prioritized actions, then upload the next comparable CSV export. No active scheduled optimization milestone is recorded.";
    const executiveSummary = negativeMeasuredEfficiency
      ? "Operational Efficiency Requires Attention. Measured processing effort increased compared with the approved baseline. Review the available evidence and priority recommendations to determine the contributing factors."
      : zeroFindings
        ? "Assessment Complete: No Exceptions Detected. RunAudit analyzed the supplied records using the configured screening checks. No exceptions were identified under those rules. Continue periodic screening to monitor for new issues as operational data changes."
        : `RunAudit analyzed ${result.rowCount.toLocaleString()} records and identified ${currentManualReviewRows.toLocaleString()} unique records flagged for review. The signals and recommended next actions are summarized below; flagged records are not confirmed issues or verified savings.`;
    const sections: Parameters<typeof generateExecutivePdf>[0]["sections"] = [
      {
        heading: "Page 1 | Executive Decision Brief",
        lines: [
          `Customer organization: ${customerOrganization}`,
          `Reporting period: ${reportingPeriod} | Assessment date: ${assessmentDate} | Assessment type: initial CSV upload`,
          "CUSTOMER VALUE SCOREBOARD",
          { columns: ["Measure", "Current assessment"], columnWidths: [170, 346], kind: "tableHeader" },
          { columns: ["Records analyzed", result.rowCount.toLocaleString()], columnWidths: [170, 346], kind: "tableRow" },
          { columns: ["Screening checks completed", String(screeningChecksCompleted)], columnWidths: [170, 346], kind: "tableRow" },
          { columns: ["Unique Records Flagged for Review", `${currentManualReviewRows.toLocaleString()} (${result.rowCount ? (currentManualReviewRows / result.rowCount * 100).toFixed(1) : "0.0"}%)`], columnWidths: [170, 346], kind: "tableRow" },
          { columns: ["Improvement opportunities identified", String(signalFindings.length)], columnWidths: [170, 346], kind: "tableRow" },
          { columns: ["Highest-priority recommendation", priorityAction], columnWidths: [170, 346], kind: "tableRow" },
          { columns: ["Labor measurement status", negativeMeasuredEfficiency ? "Measured - processing effort increased" : hasMeasuredLaborImpact ? "Measured" : laborBaseline ? "Approved estimate only; no measured release" : "Baseline not established"], columnWidths: [170, 346], kind: "tableRow" },
          { columns: ["Financial verification status", verifiedNetBenefitEstablished ? "Verified net financial outcome reconciled" : verifiedSavingsEstablished ? "Verified realized-savings evidence; net benefit not established" : "Not established"], columnWidths: [170, 346], kind: "tableRow" },
          "BOARDROOM SUMMARY",
          executiveSummary,
          "CUSTOMER VALUE RECEIPT",
          `Automated screening completed: ${policyChecks.filter((item) => item.status !== "not_evaluated").length} checks evaluated; ${policyChecks.filter((item) => item.status === "not_evaluated").length} not evaluated due to missing or insufficient source fields.`,
          `Screening findings identified: ${signalFindings.length}; recommendations prepared: ${topActions.length}. Findings are screening signals, not confirmed issues.`,
          "CUSTOMER VALUE STATUS",
          ...statusRows,
          "POTENTIAL LABOR OPPORTUNITY",
          ...laborLines,
          "NEXT CUSTOMER ACTION",
          negativeMeasuredEfficiency
            ? "Review the measured-effort evidence and priority recommendations to identify the factors associated with increased processing effort."
            : zeroFindings
              ? "Continue periodic screening to monitor for new issues as operational data changes."
              : `Review the highest-priority recommendation: ${priorityAction}`,
          nextMilestone
        ]
      },
      {
        heading: "Page 2 | Exception Intelligence & Action Plan",
        pageBreakBefore: true,
        lines: [
          "OPERATIONAL FINDINGS BY CATEGORY",
          { columns: ["Category", "Records", "Severity", "Finding"], columnWidths: [118, 58, 62, 278], kind: "tableHeader" },
          ...(categoryLines.length ? categoryLines : [{ columns: ["No exceptions detected", "0", "INFO", "No screening findings"], columnWidths: [118, 58, 62, 278], kind: "tableRow" as const }]),
          { text: "Open the authenticated customer workspace to review record-level evidence", url: workspaceUrl },
          "EXECUTIVE ACTION PLAN | PRIORITY RECOMMENDATIONS",
          "Priority indicates suggested sequencing. PRIORITIZE is not approval. Owners remain customer-designated; no action is represented as approved or completed without an authorized disposition.",
          ...actionLines,
          "Ticket links are displayed only when a ticket is linked to this exact finding and audit run for this tenant. The destination requires authentication and tenant authorization. If a ticket is unavailable, no action link is shown.",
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
          `Customer organization: ${customerOrganization} | Source type: customer-uploaded CSV | Completed at: ${periodLabel}`,
          `Labor baseline: ${laborBaseline ? `version ${laborBaseline.version}, ${laborBaseline.approval_status}, source ${laborBaseline.baseline_source}, period ${laborBaseline.measurement_period_start} to ${laborBaseline.measurement_period_end}` : "No approved baseline available"}`,
          "METRIC EVIDENCE REGISTER",
          { columns: ["Ref", "Metric", "Source, method and verification"], columnWidths: [34, 132, 350], kind: "tableHeader" },
          { columns: ["E1", "Unique Records Flagged for Review", `Source asset ${assetId}; distinct 1-based CSV source row numbers (header row is 1), unioned across threshold-qualified signals; this ingestion run only; automated screening; run ${run.id}.`], columnWidths: [34, 132, 350], kind: "tableRow" },
          { columns: ["E2", "Records screened", `Source asset ${assetId}; parsed data-row count excluding header and blank lines; this ingestion run only; parser output; run ${run.id}.`], columnWidths: [34, 132, 350], kind: "tableRow" },
          { columns: ["E3", "Screening findings", `Deterministic screening engine; generated signal count, not independently confirmed issues; this ingestion run only; run ${run.id}.`], columnWidths: [34, 132, 350], kind: "tableRow" },
          { columns: ["E4", "Missing cells", `Source asset ${assetId}; blank cells in parsed columns; this ingestion run only; screening-derived; run ${run.id}.`], columnWidths: [34, 132, 350], kind: "tableRow" },
          { columns: ["E5", "Exact duplicate rows", `Source asset ${assetId}; exact SHA-256 row fingerprints; all members of duplicate groups are included; this ingestion run only; run ${run.id}.`], columnWidths: [34, 132, 350], kind: "tableRow" },
          "RECORD IDENTITY AND PERIOD COMPARABILITY",
          `The current CSV review uses ingestion run ${run.id} plus the source row number as its evidence identity. A row number is not a stable business-record identifier. No claim is made that a transaction or entity in this upload is the same record as one in a prior upload. Cross-upload matching requires a verified tenant, source system, entity type and stable business key; these were not supplied as a governed identity mapping in this CSV upload.`,
          "CUSTOMER SCREENING RULES",
          ...policyChecks.map((check) => `${check.name}: ${check.status === "pass" ? "[PASS]" : check.status === "review" ? "[REVIEW]" : "[NOT EVALUATED]"} | Rule: ${check.rule}`),
          `Configured thresholds: missing values ${policies.missingValuePercent}%; duplicates ${policies.duplicatePercent}%; status exceptions ${policies.statusExceptionPercent}%; stale records ${policies.staleRecordPercent}%; stale age ${policies.staleDays} days.`,
          "CALCULATION ASSUMPTIONS AND VALUE CLASSIFICATIONS",
          ...(laborBaseline && eligibleReviewCount !== null
            ? [
              `Baseline version ${laborBaseline.version} approved ${laborBaseline.approved_at}; source: ${laborBaseline.baseline_source}; period: ${laborBaseline.measurement_period_start} to ${laborBaseline.measurement_period_end}.`,
              `Estimated review workload: ${currentManualReviewRows} flagged records x ${Number(laborBaseline.eligible_review_percent).toFixed(1)}% eligible = ${eligibleReviewCount} eligible records; x ${Number(laborBaseline.average_review_minutes).toFixed(2)} minutes / 60 = ${hoursText(reviewHoursHundredths)} hours.`,
              `Potential avoidable effort: ${hoursText(avoidableHoursHundredths)} hours using ${Number(laborBaseline.potential_avoidable_percent).toFixed(1)}% approved assumption. Estimated capacity value: ${formatMinor(potentialAvoidableValueMinorUnits, laborBaseline.currency)}.`,
              `Estimated workload cost equivalent: ${formatMinor(reviewCostMinorUnits, laborBaseline.currency)}. Not actual expense or realized savings.`
            ]
            : ["No workload calculation performed; an approved versioned baseline is required."]),
          `Measured hours released: ${hasMeasuredLaborImpact ? measuredHoursReleasedDisplay + " hours" : "Not established"}.`,
          ...measuredTimeReleaseByPeriod.map((item) => `Measured time release period ${item.periodStart} to ${item.periodEnd}: ${item.hours} hours; ${item.valueDisplay}; ${item.interventionCount} verified intervention(s).`),
          ...verifiedSavingsLines,
          "Potential avoidable effort is not a verified saving. It remains an estimate based on the approved customer assumption.",
          "Net verified financial benefit is displayed only when verified realized savings, verified incremental costs and verified RunAudit fees share the same currency and reporting period and each has unique immutable source evidence.",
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

    const reportV6Enabled = process.env.ENABLE_RUNAUDIT_6_REPORT !== "false";
    reportGenerationStarted = true;
    const pdf = reportV6Enabled
      ? generateExecutivePdf({
          title: "RunAudit 6.0 | Executive Decision Brief",
          subtitle: "Customer value, evidence and prioritized action plan",
          reportId,
          sections
        })
      : generateLegacyExecutivePdf({
          title: "RunAudit Executive Report (Rollback Mode)",
          subtitle: "Legacy PDF renderer active; report payload and evidence records are unchanged",
          sections: sections.map((section) => ({
            heading: section.heading,
            lines: section.lines.map((line) => typeof line === "string" ? line : line.columns ? line.columns.join(" | ") : line.text || "")
          }))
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
        report_version: reportV6Enabled ? "6.0.1" : "5.0-rollback",
        calculation_version: "runaudit-value-v1",
        pdf_renderer: reportV6Enabled ? "executive-v6" : "legacy-rollback",
        analysis_type: "deterministic_csv_profile",
        findings_count: signalFindings.length,
        source_records_reviewed: result.rowCount,
        source_columns_reviewed: result.columnCount,
        report_payload: {
          customerOrganization,
          reportingPeriod,
          assessmentDate,
          recordsAnalyzed: result.rowCount,
          screeningChecksCompleted,
          screeningChecksNotEvaluated: policyChecks.length - screeningChecksCompleted,
          uniqueRecordsFlaggedForReview: currentManualReviewRows,
          improvementOpportunitiesIdentified: signalFindings.length,
          estimatedReviewHours,
          potentialAvoidableHours,
          potentialAvoidableValue,
          measuredHoursReleased: hasMeasuredLaborImpact ? measuredHoursReleased : null,
          measuredHoursReleasedDisplay,
          valueOfMeasuredTimeReleased: valueOfMeasuredTimeReleasedDisplay,
          valueOfMeasuredTimeReleasedMinorUnits: valueOfMeasuredTimeReleasedMinorUnits?.toString() ?? null,
          measuredTimeReleaseByPeriod,
          verifiedSavings: verifiedSavingsByPeriod,
          verifiedNetBenefit: verifiedNetBenefitByPeriod,
          customerValueStatus: statusRows,
          nextMilestone
        }
      }
    });
    if (reportError) throw new Error("Unable to register the executive PDF report.");
    reportRegistered = true;

    const { error: finishError } = await admin.from("audit_runs").update({
      status: "completed",
      row_count: result.rowCount,
      findings_count: result.findings.length,
      summary: {
        ...result.summary,
        report_version: "6.0.1",
        calculation_version: "runaudit-value-v1",
        manualReviewRows: result.manualReviewRows,
        flaggedSourceRowNumbers: result.flaggedSourceRowNumbers,
        estimatedReviewHours,
        estimatedLaborExposure,
        potentialAvoidableHours,
        potentialAvoidableValue,
        measuredHoursReleased: hasMeasuredLaborImpact ? measuredHoursReleased : null,
        measuredHoursReleasedDisplay,
        valueOfMeasuredTimeReleased: valueOfMeasuredTimeReleasedDisplay,
        valueOfMeasuredTimeReleasedMinorUnits: valueOfMeasuredTimeReleasedMinorUnits?.toString() ?? null,
        measuredTimeReleaseByPeriod,
        verifiedSavings: verifiedSavingsByPeriod,
          verifiedNetBenefit: verifiedNetBenefitByPeriod,
        customerValueStatus: statusRows,
        reportPayload: {
          customerOrganization,
          reportingPeriod,
          assessmentDate,
          recordsAnalyzed: result.rowCount,
          screeningChecksCompleted,
          screeningChecksNotEvaluated: policyChecks.length - screeningChecksCompleted,
          uniqueRecordsFlaggedForReview: currentManualReviewRows,
          improvementOpportunitiesIdentified: signalFindings.length,
          estimatedReviewHours,
          potentialAvoidableHours,
          potentialAvoidableValue,
          measuredHoursReleased: hasMeasuredLaborImpact ? measuredHoursReleased : null,
          measuredHoursReleasedDisplay,
          valueOfMeasuredTimeReleased: valueOfMeasuredTimeReleasedDisplay,
          valueOfMeasuredTimeReleasedMinorUnits: valueOfMeasuredTimeReleasedMinorUnits?.toString() ?? null,
          measuredTimeReleaseByPeriod,
          verifiedSavings: verifiedSavingsByPeriod,
          verifiedNetBenefit: verifiedNetBenefitByPeriod,
          customerValueStatus: statusRows,
          nextMilestone
        }
      },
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
    if (reportGenerationStarted) {
      // Alert telemetry must never mask the original customer-visible failure or rollback result.
      try {
        const since = new Date(Date.now() - REPORT_FAILURE_ALERT_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
        const { data: recentFailures, error: failureLookupError } = await admin.from("audit_runs")
          .select("id")
          .eq("user_id", userId)
          .eq("status", "failed")
          .gte("created_at", since)
          .limit(3);
        const alert = !failureLookupError ? buildReportFailureAlert((recentFailures || []).length) : null;
        await admin.from("automation_events").insert({
          user_id: userId,
          event_type: alert?.eventType || "executive_report.generation_failed",
          payload: {
            audit_run_id: run.id,
            ...(alert?.payload || { alert_threshold: 3, window_hours: REPORT_FAILURE_ALERT_WINDOW_HOURS })
          }
        });
      } catch {
        // The failed audit remains recorded; alert telemetry is best-effort and non-blocking.
      }
    }
    throw error;
  }
}
