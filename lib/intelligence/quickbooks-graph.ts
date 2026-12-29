import type { SupabaseClient } from "@supabase/supabase-js";
import type { QuickBooksAuditRecord } from "../integrations/quickbooks/analytics.ts";

export type QuickBooksGraphSourceRecord = QuickBooksAuditRecord & { record_status: string };
export type QuickBooksGraphSourceVersion = {
  id: string;
  connection_id: string;
  entity_type: string;
  source_record_id: string;
  source_fingerprint: string;
  created_at: string;
};

/** Attach immutable version IDs to the current normalized source rows before graph ingestion. */
export function attachQuickBooksSourceVersions(
  records: QuickBooksGraphSourceRecord[],
  versions: QuickBooksGraphSourceVersion[],
): QuickBooksAuditRecord[] {
  const byKey = new Map(versions.map((version) => [
    [version.connection_id, version.entity_type, version.source_record_id, version.source_fingerprint].join("|"),
    version,
  ]));
  return records.filter((record) =>
    record.record_status === "normalized" ||
    (record.record_status === "archived" && ["Account","Vendor","Department","Class"].includes(record.entity_type))
  ).map((record) => {
    const version = byKey.get([
      record.connection_id, record.entity_type, record.source_record_id, record.source_fingerprint,
    ].join("|"));
    if (!version) {
      throw new Error("A normalized QuickBooks graph source record is missing immutable source-version provenance.");
    }
    return {
      ...record,
      source_version_id: version.id,
      source_version_created_at: version.created_at,
    };
  });
}

type GraphEntityRow = {
  user_id: string;
  entity_type: string;
  provider: string;
  external_key: string;
  canonical_key: string;
  display_label: string;
  lifecycle_status: "active" | "inactive" | "superseded" | "unknown";
  source_version_id: string | null;
  observed_at: string;
  attributes: Record<string, unknown>;
};
type GraphObservationRow = {
  entity_key: string;
  source_version_id: string;
  observation_type: string;
  lifecycle_status: "active" | "inactive" | "superseded" | "unknown";
  observed_at: string;
  attributes: Record<string, unknown>;
};
type GraphRelationshipRow = {
  from_key: string;
  to_key: string;
  source_version_id: string;
  relationship_type: string;
  valid_from: string;
  observed_at: string;
  confidence: number;
  evidence: Record<string, unknown>;
};

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < values.length; i += size) result.push(values.slice(i, i + size));
  return result;
}

/**
 * Build a conservative graph from normalized QuickBooks source records.
 * Vendor, Account, Department and Class masters are versioned and company-scoped.
 * Unmatched transaction references remain explicitly reference-only.
 * Purchase entities are not interpreted as purchase orders.
 */
export function buildQuickBooksBillGraphRows(userId: string, records: QuickBooksAuditRecord[]) {
  const entities = new Map<string, GraphEntityRow>();
  const observations: GraphObservationRow[] = [];
  const relationships: GraphRelationshipRow[] = [];
  const vendorNodeByExternalId = new Map<string, string>();
  const dimensionNodeByExternalId = new Map<string, string>();

  // Versioned QuickBooks Vendor master records are authoritative for the
  // vendor's display label and active/inactive lifecycle. No PII is copied.
  for (const record of records.filter((item) => item.entity_type === "Vendor")) {
    if (!record.source_version_id || !record.source_version_created_at) {
      throw new Error("QuickBooks Vendor graph ingestion requires an immutable source version and its observation timestamp.");
    }
    const data = record.normalized_data;
    const displayName = str(data.display_name);
    if (!displayName) continue;
    const active = data.active;
    const lifecycleStatus = active === true ? "active" : active === false ? "inactive" : "unknown";
    const canonicalKey = `${record.connection_id}:vendor:${record.source_record_id}`;
    const entityKey = `vendor|${canonicalKey}`;
    const attributes = {
      company_name: str(data.company_name) || null,
      active: typeof active === "boolean" ? active : null,
      vendor_1099: typeof data.vendor_1099 === "boolean" ? data.vendor_1099 : null,
      currency: str(data.currency).toUpperCase() || null,
      source_fingerprint: record.source_fingerprint,
    };
    entities.set(entityKey, {
      user_id: userId,
      entity_type: "vendor",
      provider: "quickbooks",
      external_key: record.source_record_id,
      canonical_key: canonicalKey,
      display_label: displayName,
      lifecycle_status: lifecycleStatus,
      source_version_id: record.source_version_id,
      observed_at: record.source_version_created_at,
      attributes,
    });
    observations.push({
      entity_key: entityKey,
      source_version_id: record.source_version_id,
      observation_type: "quickbooks_vendor_master_snapshot",
      lifecycle_status: lifecycleStatus,
      observed_at: record.source_version_created_at,
      attributes,
    });
    vendorNodeByExternalId.set(`${record.connection_id}|${record.source_record_id}`, entityKey);
  }

  // Chart-of-accounts masters make expense-category links source-backed.
  for (const record of records.filter((item) => item.entity_type === "Account")) {
    if (!record.source_version_id || !record.source_version_created_at) throw new Error("QuickBooks Account graph ingestion requires immutable source-version provenance.");
    const data = record.normalized_data;
    const name = str(data.name);
    if (!name) continue;
    const canonicalKey = record.connection_id + ":account:" + record.source_record_id;
    const entityKey = "account|" + canonicalKey;
    const active = data.active;
    const lifecycleStatus = active === true ? "active" : active === false ? "inactive" : "unknown";
    const attributes = { account_type: str(data.account_type) || null, account_sub_type: str(data.account_sub_type) || null, account_number: str(data.account_number) || null, current_balance: data.current_balance ?? null, currency: str(data.currency).toUpperCase() || null, source_fingerprint: record.source_fingerprint };
    entities.set(entityKey, { user_id: userId, entity_type: "account", provider: "quickbooks", external_key: record.source_record_id, canonical_key: canonicalKey, display_label: name, lifecycle_status: lifecycleStatus, source_version_id: record.source_version_id, observed_at: record.source_version_created_at, attributes });
    observations.push({ entity_key: entityKey, source_version_id: record.source_version_id, observation_type: "quickbooks_account_master_snapshot", lifecycle_status: lifecycleStatus, observed_at: record.source_version_created_at, attributes });
    dimensionNodeByExternalId.set(record.connection_id + "|Account|" + record.source_record_id, entityKey);
  }
  // Department and Class master lists provide real organizational dimensions.
  for (const record of records.filter((item) => item.entity_type === "Department" || item.entity_type === "Class")) {
    if (!record.source_version_id || !record.source_version_created_at) {
      throw new Error("QuickBooks " + record.entity_type + " graph ingestion requires immutable source-version provenance.");
    }
    const data = record.normalized_data;
    const name = str(data.name) || str(data.fully_qualified_name);
    if (!name) continue;
    const kind = record.entity_type === "Department" ? "department" : "class";
    const canonicalKey = record.connection_id + ":" + kind + ":" + record.source_record_id;
    const entityKey = kind + "|" + canonicalKey;
    const active = data.active;
    const lifecycleStatus = active === true ? "active" : active === false ? "inactive" : "unknown";
    const attributes = {
      fully_qualified_name: str(data.fully_qualified_name) || name,
      parent_reference: str(data.parent_ref) || null,
      is_sub_entity: data.is_sub_entity === true,
      source_fingerprint: record.source_fingerprint,
    };
    entities.set(entityKey, {
      user_id: userId, entity_type: kind, provider: "quickbooks",
      external_key: record.source_record_id, canonical_key: canonicalKey,
      display_label: name, lifecycle_status: lifecycleStatus,
      source_version_id: record.source_version_id,
      observed_at: record.source_version_created_at, attributes,
    });
    observations.push({
      entity_key: entityKey, source_version_id: record.source_version_id,
      observation_type: "quickbooks_" + kind + "_master_snapshot",
      lifecycle_status: lifecycleStatus, observed_at: record.source_version_created_at, attributes,
    });
    dimensionNodeByExternalId.set(record.connection_id + "|" + record.entity_type + "|" + record.source_record_id, entityKey);
  }

  for (const record of records.filter((item) => item.entity_type === "Bill")) {
    if (!record.source_version_id || !record.source_version_created_at) {
      throw new Error("QuickBooks Bill graph ingestion requires an immutable source version and its observation timestamp.");
    }
    const data = record.normalized_data;
    const documentNumber = str(data.document_number);
    const transactionDate = str(data.transaction_date);
    const dueDate = str(data.due_date);
    const vendorRef = str(data.vendor_ref);
    const currency = str(data.currency).toUpperCase();
    const observedAt = record.source_version_created_at;
    const billKey = `${record.connection_id}:bill:${record.source_record_id}`;
    const billEntityKey = `bill|${billKey}`;
    const billAttributes = {
      document_number: documentNumber || null,
      transaction_date: transactionDate || null,
      due_date: dueDate || null,
      total_amount: data.total_amount ?? null,
      currency: currency || null,
      outstanding_balance: data.balance ?? null,
      vendor_reference: vendorRef || null,
      source_fingerprint: record.source_fingerprint,
    };

    entities.set(billEntityKey, {
      user_id: userId,
      entity_type: "bill",
      provider: "quickbooks",
      external_key: record.source_record_id,
      canonical_key: billKey,
      display_label: documentNumber ? `Bill ${documentNumber}` : `Bill ${record.source_record_id}`,
      lifecycle_status: "active",
      source_version_id: record.source_version_id,
      observed_at: observedAt,
      attributes: billAttributes,
    });
    observations.push({
      entity_key: billEntityKey,
      source_version_id: record.source_version_id,
      observation_type: "quickbooks_bill_snapshot",
      lifecycle_status: "active",
      observed_at: observedAt,
      attributes: billAttributes,
    });

    if (vendorRef) {
    const vendorLookupKey = `${record.connection_id}|${vendorRef}`;
    let vendorEntityKey = vendorNodeByExternalId.get(vendorLookupKey);
    if (!vendorEntityKey) {
      const vendorKey = `${record.connection_id}:vendor-reference:${vendorRef}`;
      vendorEntityKey = `vendor_reference|${vendorKey}`;
      entities.set(vendorEntityKey, {
        user_id: userId,
        entity_type: "vendor_reference",
        provider: "quickbooks",
        external_key: vendorRef,
        canonical_key: vendorKey,
        display_label: `QuickBooks vendor reference ${vendorRef}`,
        lifecycle_status: "unknown",
        source_version_id: record.source_version_id,
        observed_at: observedAt,
        attributes: { reference_only: true, source_field: "Bill.vendor_ref" },
      });
      observations.push({
        entity_key: vendorEntityKey,
        source_version_id: record.source_version_id,
        observation_type: "quickbooks_vendor_reference_observed",
        lifecycle_status: "unknown",
        observed_at: observedAt,
        attributes: { reference_only: true, source_field: "Bill.vendor_ref", vendor_reference: vendorRef },
      });
    }
    relationships.push({
      from_key: billEntityKey,
      to_key: vendorEntityKey,
      source_version_id: record.source_version_id,
      relationship_type: vendorNodeByExternalId.has(vendorLookupKey) ? "bill_vendor_master_link" : "bill_vendor_reference_observed",
      valid_from: observedAt, observed_at: observedAt, confidence: 1,
      evidence: {
        provider: "quickbooks", entity_type: "Bill",
        source_record_id: record.source_record_id, source_fingerprint: record.source_fingerprint,
        document_number: documentNumber || null, vendor_reference: vendorRef,
        transaction_date: transactionDate || null, due_date: dueDate || null,
        total_amount: data.total_amount ?? null, currency: currency || null,
        outstanding_balance: data.balance ?? null,
      },
    });
    }

    const classRefs = Array.isArray(data.class_refs)
      ? data.class_refs.map((item) => item && typeof item === "object" ? item as Record<string, unknown> : {})
      : [];
    if (!classRefs.length && str(data.class_ref)) {
      classRefs.push({ id: str(data.class_ref), name: str(data.class_name) });
    }
    const accountRefs = Array.isArray(data.account_refs)
      ? data.account_refs.map((item) => item && typeof item === "object" ? item as Record<string, unknown> : {})
      : [];
    const dimensions = [
      { entity: "Department", kind: "department", ref: str(data.department_ref), label: str(data.department_name), sourceField: "Bill.DepartmentRef", lineIds: [] as string[], amounts: [] as number[] },
      ...classRefs.map((item) => ({ entity: "Class", kind: "class", ref: str(item.id), label: str(item.name), sourceField: "Bill.Line.*.ClassRef", lineIds: [] as string[], amounts: [] as number[] })),
      ...accountRefs.map((item) => ({
        entity: "Account", kind: "account", ref: str(item.id), label: str(item.name),
        sourceField: "Bill.Line.*.AccountRef",
        lineIds: Array.isArray(item.line_ids) ? item.line_ids.map(str).filter(Boolean) : [],
        amounts: Array.isArray(item.amounts) ? item.amounts.filter((value): value is number => typeof value === "number" && Number.isFinite(value)) : [],
      })),
    ].filter((item, index, all) => item.ref && all.findIndex((candidate) => candidate.entity === item.entity && candidate.ref === item.ref) === index);
    for (const dimension of dimensions) {
      if (!dimension.ref) continue;
      let targetKey = dimensionNodeByExternalId.get(record.connection_id + "|" + dimension.entity + "|" + dimension.ref);
      if (!targetKey) {
        const canonicalKey = record.connection_id + ":" + dimension.kind + "-reference:" + dimension.ref;
        targetKey = dimension.kind + "_reference|" + canonicalKey;
        entities.set(targetKey, {
          user_id: userId, entity_type: dimension.kind + "_reference", provider: "quickbooks",
          external_key: dimension.ref, canonical_key: canonicalKey,
          display_label: dimension.label || ("QuickBooks " + dimension.kind + " reference " + dimension.ref),
          lifecycle_status: "unknown", source_version_id: record.source_version_id, observed_at: observedAt,
          attributes: { reference_only: true, source_field: dimension.sourceField },
        });
        observations.push({
          entity_key: targetKey, source_version_id: record.source_version_id,
          observation_type: "quickbooks_" + dimension.kind + "_reference_observed",
          lifecycle_status: "unknown", observed_at: observedAt,
          attributes: { reference_only: true, source_field: dimension.sourceField, source_reference: dimension.ref },
        });
      }
      relationships.push({
        from_key: billEntityKey, to_key: targetKey, source_version_id: record.source_version_id,
        relationship_type: "bill_" + dimension.kind + "_assignment",
        valid_from: observedAt, observed_at: observedAt, confidence: 1,
        evidence: {
          provider: "quickbooks", entity_type: "Bill", source_record_id: record.source_record_id,
          source_fingerprint: record.source_fingerprint, source_reference: dimension.ref,
          source_master_linked: dimensionNodeByExternalId.has(record.connection_id + "|" + dimension.entity + "|" + dimension.ref),
          source_field: dimension.sourceField,
          source_line_ids: dimension.lineIds,
          source_line_amounts: dimension.amounts,
        },
      });
    }
  }


  for (const record of records.filter((item) => item.entity_type === "Invoice")) {
    if (!record.source_version_id || !record.source_version_created_at) {
      throw new Error("QuickBooks Invoice graph ingestion requires an immutable source version and its observation timestamp.");
    }
    const data = record.normalized_data;
    const documentNumber = str(data.document_number);
    const transactionDate = str(data.transaction_date);
    const dueDate = str(data.due_date);
    const customerRef = str(data.customer_ref);
    const currency = str(data.currency).toUpperCase();
    const observedAt = record.source_version_created_at;
    const invoiceKey = record.connection_id + ":invoice:" + record.source_record_id;
    const invoiceEntityKey = "invoice|" + invoiceKey;
    const invoiceAttributes = {
      document_number: documentNumber || null,
      transaction_date: transactionDate || null,
      due_date: dueDate || null,
      total_amount: data.total_amount ?? null,
      currency: currency || null,
      outstanding_balance: data.balance ?? null,
      customer_reference: customerRef || null,
      source_fingerprint: record.source_fingerprint,
    };
    entities.set(invoiceEntityKey, {
      user_id: userId, entity_type: "invoice", provider: "quickbooks",
      external_key: record.source_record_id, canonical_key: invoiceKey,
      display_label: documentNumber ? "Invoice " + documentNumber : "Invoice " + record.source_record_id,
      lifecycle_status: "active", source_version_id: record.source_version_id,
      observed_at: observedAt, attributes: invoiceAttributes,
    });
    observations.push({
      entity_key: invoiceEntityKey, source_version_id: record.source_version_id,
      observation_type: "quickbooks_invoice_snapshot", lifecycle_status: "active",
      observed_at: observedAt, attributes: invoiceAttributes,
    });
    if (customerRef) {
      const customerKey = record.connection_id + ":customer-reference:" + customerRef;
      const customerEntityKey = "customer_reference|" + customerKey;
      entities.set(customerEntityKey, {
        user_id: userId, entity_type: "customer_reference", provider: "quickbooks",
        external_key: customerRef, canonical_key: customerKey,
        display_label: "QuickBooks customer reference " + customerRef,
        lifecycle_status: "unknown", source_version_id: record.source_version_id,
        observed_at: observedAt,
        attributes: { reference_only: true, source_field: "Invoice.customer_ref" },
      });
      observations.push({
        entity_key: customerEntityKey, source_version_id: record.source_version_id,
        observation_type: "quickbooks_customer_reference_observed", lifecycle_status: "unknown",
        observed_at: observedAt,
        attributes: { reference_only: true, source_field: "Invoice.customer_ref", customer_reference: customerRef },
      });
      relationships.push({
        from_key: invoiceEntityKey, to_key: customerEntityKey,
        source_version_id: record.source_version_id,
        relationship_type: "invoice_customer_reference",
        valid_from: observedAt, observed_at: observedAt, confidence: 1,
        evidence: {
          provider: "quickbooks", entity_type: "Invoice",
          source_record_id: record.source_record_id, source_fingerprint: record.source_fingerprint,
          document_number: documentNumber || null, customer_reference: customerRef,
          transaction_date: transactionDate || null, due_date: dueDate || null,
          total_amount: data.total_amount ?? null, currency: currency || null,
          outstanding_balance: data.balance ?? null, reference_only: true,
        },
      });
    }
  }

  return {
    entities: [...entities.values()],
    observations,
    relationships,
  };
}

export async function persistQuickBooksBillGraph(
  admin: SupabaseClient,
  userId: string,
  records: QuickBooksAuditRecord[],
) {
  const rows = buildQuickBooksBillGraphRows(userId, records);
  if (!rows.entities.length) return { entitiesUpserted: 0, observationsRecorded: 0, relationshipsRecorded: 0 };

  const entityIds = new Map<string, string>();
  for (const batch of chunks(rows.entities, 500)) {
    const { data, error } = await admin.from("operational_entities")
      .upsert(batch, { onConflict: "user_id,provider,entity_type,canonical_key" })
      .select("id,entity_type,canonical_key");
    if (error || !data) throw new Error("Unable to persist QuickBooks operational graph entities.");
    for (const entity of data) entityIds.set(`${entity.entity_type}|${entity.canonical_key}`, entity.id);
  }

  const observationRows = rows.observations.map((observation) => {
    const entityId = entityIds.get(observation.entity_key);
    if (!entityId) throw new Error("Operational graph observation references an entity that was not persisted.");
    return {
      user_id: userId,
      entity_id: entityId,
      source_version_id: observation.source_version_id,
      observation_type: observation.observation_type,
      lifecycle_status: observation.lifecycle_status,
      observed_at: observation.observed_at,
      attributes: observation.attributes,
    };
  });
  for (const batch of chunks(observationRows, 500)) {
    const { error } = await admin.from("operational_entity_observations").upsert(batch, {
      onConflict: "user_id,entity_id,source_version_id",
      ignoreDuplicates: true,
    });
    if (error) throw new Error("Unable to persist immutable QuickBooks entity observations.");
  }

  const relationshipRows = rows.relationships.map((relationship) => {
    const fromId = entityIds.get(relationship.from_key);
    const toId = entityIds.get(relationship.to_key);
    if (!fromId || !toId) throw new Error("Operational graph relationship references an entity that was not persisted.");
    return {
      user_id: userId,
      from_entity_id: fromId,
      to_entity_id: toId,
      relationship_type: relationship.relationship_type,
      source_version_id: relationship.source_version_id,
      valid_from: relationship.valid_from,
      observed_at: relationship.observed_at,
      confidence: relationship.confidence,
      evidence: relationship.evidence,
    };
  });
  for (const batch of chunks(relationshipRows, 500)) {
    const { error } = await admin.from("operational_relationships").upsert(batch, {
      onConflict: "user_id,from_entity_id,to_entity_id,relationship_type,valid_from",
      ignoreDuplicates: true,
    });
    if (error) throw new Error("Unable to persist versioned QuickBooks operational relationships.");
  }

  return {
    entitiesUpserted: rows.entities.length,
    observationsRecorded: rows.observations.length,
    relationshipsRecorded: rows.relationships.length,
  };
}
