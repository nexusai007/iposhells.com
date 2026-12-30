import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { buildVendorConcentration } from "@/lib/intelligence/vendor-concentration";
import { buildAccountConcentration } from "@/lib/intelligence/account-concentration";
import { buildEarlyWarnings, buildOperationalCsvWarnings } from "@/lib/intelligence/early-warning";
import { buildOperationalDigitalTwin } from "@/lib/intelligence/operational-digital-twin";
import { buildFinancialExposure } from "@/lib/intelligence/financial-exposure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view operational intelligence." }, { status: 401, headers: { "Cache-Control": "no-store" } });

    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("status,workflow_ids").eq("user_id", user.id).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    const workflows = subscription?.workflow_ids || [];
    if (subscription?.status !== "active" || (!workflows.includes("ticket-triage-routing") && !workflows.includes("multi-system-sync"))) {
      return NextResponse.json({ error: "An active subscription with eligible operational workflows is required." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }

    const [entities, relationships, observations, objectives, events, interventions, ledger, measurements, readiness] = await Promise.all([
      supabase.from("operational_entities").select("id,entity_type,provider,display_label,lifecycle_status,observed_at,source_version_id,attributes").eq("user_id", user.id).order("observed_at", { ascending: false }).limit(100),
      supabase.from("operational_relationships").select("id,from_entity_id,to_entity_id,relationship_type,confidence,valid_from,observed_at,source_version_id,evidence").eq("user_id", user.id).order("observed_at", { ascending: false }).limit(150),
      supabase.from("operational_entity_observations").select("id,entity_id,source_version_id,observation_type,lifecycle_status,observed_at,attributes").eq("user_id", user.id).order("observed_at", { ascending: false }).limit(251),
      supabase.from("customer_objectives").select("id,objective_key,objective_version,title,description,metric_key,target_value,unit,priority,hard_constraints,status,origin,effective_from,effective_to,updated_at").eq("user_id", user.id).is("effective_to", null).order("priority", { ascending: true }).limit(50),
      supabase.from("recommendation_events").select("id,recommendation_id,event_type,actor_type,actor_ref,event_at,payload").eq("user_id", user.id).order("event_at", { ascending: false }).limit(100),
      supabase.from("improvement_interventions").select("id,recommendation_id,ticket_id,objective_id,intervention_type,status,disposition,planned_action,actual_action,actual_resolution_minutes,approval_required,approved_by_ref,approved_at,started_at,implemented_at,completed_at,verified_at,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(75),
      supabase.from("financial_evidence_entries").select("id,intervention_id,objective_id,evidence_kind,amount_minor_units,currency,period_start,period_end,verification_status,calculation_version,confidence,methodology,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("improvement_measurements").select("id,intervention_id,financial_evidence_entry_id,measurement_type,metric_key,period_start,period_end,numeric_value,unit,currency,sample_size,confidence_low,confidence_high,outcome_state,method,evidence_refs,measured_at").eq("user_id", user.id).order("measured_at", { ascending: false }).limit(100),
      supabase.from("automation_readiness_assessments").select("id,entity_id,objective_id,repetition_score,standardization_score,data_quality_score,risk_score,reversibility_score,authorization_score,expected_benefit_score,overall_score,authorization_gate_passed,readiness_decision,blockers,evidence_refs,rubric_version,assessed_at").eq("user_id", user.id).order("assessed_at", { ascending: false }).limit(50)
    ]);

    const results = [entities, relationships, observations, objectives, events, interventions, ledger, measurements, readiness];
    if (results.some((result) => result.error)) {
      console.error("runaudit.workspace.intelligence_read_failed");
      return NextResponse.json({ error: "Some operational intelligence records are temporarily unavailable. Please try again or contact support." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    // Service-role access is used only after authenticating the customer and
    // explicitly constraining the query to that user's tenant.
    const admin = createSupabaseAdminClient();
    const ledgerSourceResult = (ledger.data || []).length
      ? await supabase.from("financial_evidence_sources")
          .select("id,evidence_entry_id,source_version_id,source_role,contribution_minor_units,created_at")
          .eq("user_id", user.id)
          .in("evidence_entry_id", (ledger.data || []).map((entry) => entry.id))
          .limit(1000)
      : { data: [], error: null };
    const eventSourceResult = (events.data || []).length
      ? await supabase.from("recommendation_event_sources")
          .select("id,recommendation_event_id,source_version_id,source_role,created_at")
          .eq("user_id", user.id)
          .in("recommendation_event_id", (events.data || []).map((event) => event.id))
          .limit(1000)
      : { data: [], error: null };
    if (ledgerSourceResult.error || eventSourceResult.error) {
      console.error("runaudit.workspace.evidence_source_links_read_failed");
      return NextResponse.json({ error: "Immutable evidence source links are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const sourceVersionIdsFromRefs = (refs: unknown): string[] => Array.isArray(refs)
      ? refs.flatMap((ref) => {
          if (!ref || typeof ref !== "object") return [];
          const candidate = ref as { type?: unknown; id?: unknown };
          return candidate.type === "source_version" && typeof candidate.id === "string" ? [candidate.id] : [];
        })
      : [];
    const linkedVersionIds = [...new Set([
      ...(observations.data || []).map((row) => row.source_version_id),
      ...(ledgerSourceResult.data || []).map((row) => row.source_version_id),
      ...(eventSourceResult.data || []).map((row) => row.source_version_id),
      ...(measurements.data || []).flatMap((row) => sourceVersionIdsFromRefs(row.evidence_refs)),
      ...(readiness.data || []).flatMap((row) => sourceVersionIdsFromRefs(row.evidence_refs)),
    ].filter((id): id is string => typeof id === "string"))];
    const sourceVersionRows: Array<Record<string, unknown>> = [];
    for (let offset = 0; offset < linkedVersionIds.length; offset += 500) {
      const batch = linkedVersionIds.slice(offset, offset + 500);
      const { data, error } = await admin.from("integration_source_record_versions")
        .select("id,connection_id,entity_type,source_record_id,source_fingerprint,created_at")
        .eq("user_id", user.id)
        .in("id", batch)
        .limit(batch.length);
      if (error) {
        console.error("runaudit.workspace.evidence_source_versions_read_failed");
        return NextResponse.json({ error: "Immutable source-version details are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      sourceVersionRows.push(...(data || []));
    }
    const sourceVersionById = new Map(sourceVersionRows.map((version) => [version.id, version]));
    const graphObservations = (observations.data || []).slice(0, 250).map((observation) => ({
      ...observation,
      source: sourceVersionById.get(observation.source_version_id) || null,
    }));
    const ledgerSourcesTruncated = (ledgerSourceResult.data || []).length >= 1000;
    const eventSourcesTruncated = (eventSourceResult.data || []).length >= 1000;
    const financialEvidence = (ledger.data || []).map((entry) => {
      const sources = (ledgerSourceResult.data || []).filter((source) => source.evidence_entry_id === entry.id).map((source) => ({
        ...source,
        source: sourceVersionById.get(source.source_version_id) || null,
      }));
      return {
        ...entry,
        source_count: sources.length,
        source_versions_linked: sources.filter((source) => Boolean(source.source)).length,
        source_links_truncated: ledgerSourcesTruncated,
        sources,
      };
    });
    const improvementMeasurements = (measurements.data || []).map((measurement) => ({
      ...measurement,
      evidence_sources: sourceVersionIdsFromRefs(measurement.evidence_refs).map((id) => sourceVersionById.get(id) || null),
    }));
    const automationReadiness = (readiness.data || []).map((assessment) => ({
      ...assessment,
      evidence_sources: sourceVersionIdsFromRefs(assessment.evidence_refs).map((id) => sourceVersionById.get(id) || null),
    }));
    const recommendationEvents = (events.data || []).map((event) => {
      const sources = (eventSourceResult.data || []).filter((source) => source.recommendation_event_id === event.id).map((source) => ({
        ...source,
        source: sourceVersionById.get(source.source_version_id) || null,
      }));
      return {
        ...event,
        source_count: sources.length,
        source_versions_linked: sources.filter((source) => Boolean(source.source)).length,
        source_links_truncated: eventSourcesTruncated,
        sources,
      };
    });

    const sourceResult = workflows.includes("multi-system-sync")
      ? await admin.from("integration_source_records")
          .select("id,connection_id,sync_run_id,entity_type,source_record_id,normalized_data,source_fingerprint,source_updated_at")
          .eq("user_id", user.id)
          .in("record_status", ["normalized", "archived"])
          .in("entity_type", ["Account", "Bill", "Vendor", "Invoice"])
          .order("source_updated_at", { ascending: false })
          .limit(10001)
      : { data: [], error: null };
    if (sourceResult.error) {
      console.error("runaudit.workspace.vendor_analytics_read_failed");
      return NextResponse.json({ error: "Vendor analytics are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const connectionResult = workflows.includes("multi-system-sync")
      ? await admin.from("integration_connections").select("id,display_name,status,last_synced_at")
          .eq("user_id", user.id).eq("provider", "quickbooks")
      : { data: [], error: null };
    if (connectionResult.error) {
      console.error("runaudit.workspace.connection_labels_read_failed");
      return NextResponse.json({ error: "Connected company labels are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const csvConnectionResult = workflows.includes("csv-data-screening")
      ? await admin.from("integration_connections").select("id,display_name,status,last_synced_at")
          .eq("user_id", user.id).eq("provider", "csv")
      : { data: [], error: null };
    if (csvConnectionResult.error) {
      console.error("runaudit.workspace.csv_connection_read_failed");
      return NextResponse.json({ error: "Uploaded operational source labels are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const csvConnectionIds = (csvConnectionResult.data || []).map((connection) => connection.id);
    const csvSourceResult = csvConnectionIds.length
      ? await admin.from("integration_source_records")
          .select("id,connection_id,source_record_id,normalized_data,source_fingerprint,source_updated_at")
          .eq("user_id", user.id)
          .eq("entity_type", "OperationalRecord")
          .in("connection_id", csvConnectionIds)
          .in("record_status", ["normalized", "archived"])
          .order("source_updated_at", { ascending: false })
          .limit(1000)
      : { data: [], error: null };
    if (csvSourceResult.error) {
      console.error("runaudit.workspace.csv_operational_records_read_failed");
      return NextResponse.json({ error: "Uploaded operational records are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const csvSourceRows = csvSourceResult.data || [];
    const csvVersionResult = csvSourceRows.length
      ? await admin.from("integration_source_record_versions")
          .select("id,connection_id,source_record_id,source_fingerprint,created_at")
          .eq("user_id", user.id)
          .eq("entity_type", "OperationalRecord")
          .in("connection_id", csvConnectionIds)
          .in("source_record_id", [...new Set(csvSourceRows.map((row) => row.source_record_id))])
          .in("source_fingerprint", [...new Set(csvSourceRows.map((row) => row.source_fingerprint))])
          .limit(1000)
      : { data: [], error: null };
    if (csvVersionResult.error) {
      console.error("runaudit.workspace.csv_source_version_read_failed");
      return NextResponse.json({ error: "Uploaded operational source provenance is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const csvVersionByKey = new Map((csvVersionResult.data || []).map((version) => [
      [version.connection_id, version.source_record_id, version.source_fingerprint].join("|"),
      version,
    ]));
    const operationalCsvRecords = csvSourceRows.map((row) => {
      const data = row.normalized_data || {};
      const version = csvVersionByKey.get([row.connection_id, row.source_record_id, row.source_fingerprint].join("|"));
      return {
        connection_id: row.connection_id,
        source_record_id: row.source_record_id,
        source_version_id: version?.id || null,
        status: typeof data.status === "string" ? data.status : "unknown",
        owner: typeof data.owner === "string" ? data.owner : null,
        reason_code: typeof data.reason_code === "string" ? data.reason_code : typeof data.error_code === "string" ? data.error_code : null,
        source_system: typeof data.source_system === "string" ? data.source_system : typeof data.source === "string" ? data.source : typeof data.system === "string" ? data.system : null,
        source_updated_at: row.source_updated_at || (typeof data.updated_at === "string" ? data.updated_at : null),
        observed_at: version?.created_at || row.source_updated_at || null,
      };
    });
    const connectionLabels = new Map((connectionResult.data || []).map((connection) => [
      connection.id,
      connection.display_name || ("QuickBooks company " + connection.id.slice(0, 8)),
    ]));
    const vendorSourceRows = (sourceResult.data || []).slice(0, 10000).map((row) => ({
      ...row,
      connection_label: connectionLabels.get(row.connection_id) || ("QuickBooks company " + row.connection_id.slice(0, 8)),
    }));
    const vendorConcentration = buildVendorConcentration(vendorSourceRows as Array<{ entity_type: string; source_record_id: string; connection_id: string; connection_label: string; normalized_data: Record<string, unknown> }>);
    const accountConcentration = buildAccountConcentration(vendorSourceRows as Array<{ entity_type: string; source_record_id: string; connection_id: string; connection_label: string; sync_run_id: string; source_fingerprint: string; normalized_data: Record<string, unknown> }>);
    const allBillRows = vendorSourceRows.filter((row) => row.entity_type === "Bill");
    const allInvoiceRows = vendorSourceRows.filter((row) => row.entity_type === "Invoice");
    const billRows = allBillRows.slice(0, 50);
    const invoiceRows = allInvoiceRows.slice(0, 50);
    const accountRows = vendorSourceRows.filter((row) => row.entity_type === "Account").slice(0, 100);
    const transactionRows = [...billRows, ...invoiceRows];
    const provenanceRows = [...transactionRows, ...accountRows];
    let sourceTransactions: Array<Record<string, unknown>> = [];
    let accountBalances: Array<Record<string, unknown>> = [];
    if (provenanceRows.length) {
      const versionsResult = await admin.from("integration_source_record_versions")
        .select("id,connection_id,entity_type,source_record_id,source_fingerprint,created_at")
        .eq("user_id", user.id)
        .in("source_record_id", [...new Set(provenanceRows.map((row) => row.source_record_id))])
        .in("source_fingerprint", [...new Set(provenanceRows.map((row) => row.source_fingerprint))])
        .limit(1000);
      if (versionsResult.error) {
        console.error("runaudit.workspace.source_version_read_failed");
        return NextResponse.json({ error: "Financial source provenance is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      const versionByKey = new Map((versionsResult.data || []).map((version) => [
        [version.connection_id, version.entity_type, version.source_record_id, version.source_fingerprint].join("|"),
        version,
      ]));
      const vendorNames = new Map(vendorSourceRows.filter((row) => row.entity_type === "Vendor")
        .map((row) => [[row.connection_id, row.source_record_id].join("|"), String(row.normalized_data?.display_name || "Vendor " + row.source_record_id)]));
      sourceTransactions = transactionRows.map((row) => {
        const data = row.normalized_data || {};
        const version = versionByKey.get([row.connection_id, row.entity_type, row.source_record_id, row.source_fingerprint].join("|"));
        const isBill = row.entity_type === "Bill";
        const counterpartyReference = isBill ? data.vendor_ref : data.customer_ref;
        const counterpartyName = isBill
          ? (vendorNames.get([row.connection_id, String(counterpartyReference || "")].join("|")) || ("Vendor reference " + String(counterpartyReference || "unknown")))
          : ("Customer reference " + String(counterpartyReference || "unknown"));
        return {
          id: row.id,
          entity_type: row.entity_type,
          transaction_type: isBill ? "payable" : "receivable",
          connection_id: row.connection_id,
          company_label: row.connection_label,
          source_record_id: row.source_record_id,
          source_version_id: version?.id || null,
          source_fingerprint: row.source_fingerprint,
          sync_run_id: row.sync_run_id,
          counterparty_name: counterpartyName,
          counterparty_reference: typeof counterpartyReference === "string" ? counterpartyReference : null,
          vendor_name: isBill ? counterpartyName : null,
          vendor_reference: isBill && typeof counterpartyReference === "string" ? counterpartyReference : null,
          customer_reference: !isBill && typeof counterpartyReference === "string" ? counterpartyReference : null,
          document_number: data.document_number || null,
          transaction_date: data.transaction_date || null,
          due_date: data.due_date || null,
          total_amount: data.total_amount ?? null,
          currency: data.currency || null,
          outstanding_balance: data.balance ?? null,
          provenance_status: version?.id ? "immutable source version linked" : "source version missing",
          observed_at: version?.created_at || row.source_updated_at || null,
        };
      });
      accountBalances = accountRows.map((row) => {
        const data = row.normalized_data || {};
        const version = versionByKey.get([row.connection_id, "Account", row.source_record_id, row.source_fingerprint].join("|"));
        return {
          company_label: row.connection_label,
          source_record_id: row.source_record_id,
          source_version_id: version?.id || null,
          account_type: typeof data.account_type === "string" ? data.account_type : null,
          currency: typeof data.currency === "string" ? data.currency : null,
          current_balance: data.current_balance ?? null,
        };
      });
    }

    const generatedAt = new Date().toISOString();
    const financialExposure = buildFinancialExposure({
      transactions: sourceTransactions.map((row) => ({
        entity_type: row.entity_type as "Bill" | "Invoice",
        company_label: String(row.company_label),
        source_record_id: String(row.source_record_id),
        source_version_id: typeof row.source_version_id === "string" ? row.source_version_id : null,
        currency: typeof row.currency === "string" ? row.currency : null,
        due_date: typeof row.due_date === "string" ? row.due_date : null,
        outstanding_balance: typeof row.outstanding_balance === "number" || typeof row.outstanding_balance === "string" ? row.outstanding_balance : null,
      })),
      accounts: accountBalances as Array<{ source_record_id: string; source_version_id: string | null; account_type: string | null; currency: string | null; current_balance: number | string | null }>,
      asOf: generatedAt,
      truncated: (sourceResult.data || []).length > 10000 || allBillRows.length > billRows.length || allInvoiceRows.length > invoiceRows.length || vendorSourceRows.filter((row) => row.entity_type === "Account").length > accountRows.length,
    });
    const accountingWarnings = buildEarlyWarnings({
      bills: sourceTransactions.filter((row) => row.entity_type === "Bill").map((row) => ({
        id: String(row.id),
        connection_id: String(row.connection_id),
        company_label: String(row.company_label),
        source_record_id: String(row.source_record_id),
        source_version_id: typeof row.source_version_id === "string" ? row.source_version_id : null,
        vendor_reference: typeof row.vendor_reference === "string" ? row.vendor_reference : null,
        vendor_name: String(row.vendor_name),
        currency: typeof row.currency === "string" ? row.currency : null,
        due_date: typeof row.due_date === "string" ? row.due_date : null,
        outstanding_balance: typeof row.outstanding_balance === "number" || typeof row.outstanding_balance === "string" ? row.outstanding_balance : null,
        observed_at: typeof row.observed_at === "string" ? row.observed_at : null,
      })),
      vendorConcentration,
      invoices: sourceTransactions.filter((row) => row.entity_type === "Invoice").map((row) => ({
        id: String(row.id),
        connection_id: String(row.connection_id),
        company_label: String(row.company_label),
        source_record_id: String(row.source_record_id),
        source_version_id: typeof row.source_version_id === "string" ? row.source_version_id : null,
        customer_reference: typeof row.customer_reference === "string" ? row.customer_reference : null,
        currency: typeof row.currency === "string" ? row.currency : null,
        due_date: typeof row.due_date === "string" ? row.due_date : null,
        outstanding_balance: typeof row.outstanding_balance === "number" || typeof row.outstanding_balance === "string" ? row.outstanding_balance : null,
        observed_at: typeof row.observed_at === "string" ? row.observed_at : null,
      })),
      connections: (connectionResult.data || []).map((connection) => ({
        id: connection.id,
        display_name: connection.display_name,
        status: connection.status,
        last_synced_at: connection.last_synced_at,
      })),
      asOf: generatedAt,
    });
    const operationalWarnings = buildOperationalCsvWarnings({ records: operationalCsvRecords, asOf: generatedAt });
    const severityRank = { critical: 0, high: 1, medium: 2, low: 3 };
    const earlyWarnings = [...accountingWarnings, ...operationalWarnings].sort((a, b) =>
      severityRank[a.severity] - severityRank[b.severity] || a.category.localeCompare(b.category) || a.id.localeCompare(b.id)
    );
    const digitalTwin = buildOperationalDigitalTwin({
      entities: (entities.data || []).map((row) => ({ entity_type: row.entity_type, observed_at: row.observed_at, source_version_id: row.source_version_id })),
      relationships: (relationships.data || []).map((row) => ({ observed_at: row.observed_at, source_version_id: row.source_version_id })),
      sourceTransactions: sourceTransactions.map((row) => ({
        observed_at: typeof row.observed_at === "string" ? row.observed_at : null,
        source_version_id: typeof row.source_version_id === "string" ? row.source_version_id : null,
      })),
      generatedAt,
    });

    return NextResponse.json({
      generated_at: generatedAt,
      evidence_scope: "tenant-scoped source-backed records",
      coverage: {
        graph_entities_truncated: (entities.data || []).length >= 100,
        graph_relationships_truncated: (relationships.data || []).length >= 150,
        graph_observations_truncated: (observations.data || []).length > 250,
        objectives_truncated: (objectives.data || []).length >= 50,
        recommendation_events_truncated: (events.data || []).length >= 100,
        interventions_truncated: (interventions.data || []).length >= 75,
        financial_evidence_truncated: (ledger.data || []).length >= 100,
        improvement_measurements_truncated: (measurements.data || []).length >= 100,
        automation_readiness_truncated: (readiness.data || []).length >= 50,
        financial_evidence_source_links_truncated: ledgerSourcesTruncated,
        recommendation_event_source_links_truncated: eventSourcesTruncated,
      },
      graph: {
        entities: entities.data || [],
        relationships: relationships.data || [],
        observations: graphObservations,
        observations_truncated: (observations.data || []).length > 250,
      },
      objectives: objectives.data || [],
      recommendation_events: recommendationEvents,
      interventions: interventions.data || [],
      financial_evidence: financialEvidence,
      improvement_measurements: improvementMeasurements,
      automation_readiness: automationReadiness,
      vendor_concentration: vendorConcentration,
      financial_exposure: financialExposure,
      account_concentration: accountConcentration,
      early_warnings: earlyWarnings,
      digital_twin: digitalTwin,
      source_transactions: sourceTransactions,
      vendor_analytics_coverage: {
        source_records_reviewed: vendorSourceRows.length,
        bill_records_reviewed: allBillRows.length,
        invoice_records_reviewed: allInvoiceRows.length,
        truncated: (sourceResult.data || []).length > 10000,
        interpretation: "Supplier concentration uses recorded QuickBooks Bill amounts; it is not proof of cash disbursement. Receivables/payables exposure and reported bank balances are shown separately by currency."
      },
      operational_csv_coverage: {
        source_records_reviewed: operationalCsvRecords.length,
        source_versions_linked: operationalCsvRecords.filter((row) => Boolean(row.source_version_id)).length,
        unassigned_records: operationalCsvRecords.filter((row) => !row.owner).length,
        exception_records: operationalCsvRecords.filter((row) => ["failed", "error", "blocked", "overdue", "rejected", "exception"].includes(row.status.toLowerCase())).length,
        truncated: csvSourceRows.length >= 1000,
        interpretation: "Operational status and freshness indicators are deterministic review prompts from uploaded CSV fields, not root-cause diagnoses or financial exposure."
      }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("runaudit.workspace.intelligence_failed");
    return NextResponse.json({ error: "Operational intelligence could not be loaded." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
