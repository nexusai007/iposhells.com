import { createHash } from "node:crypto";
import { parse } from "csv-parse/sync";
import type { SupabaseClient } from "@supabase/supabase-js";

const SOURCE_ENTITY_TYPE = "OperationalRecord";
const CSV_PROVIDER = "csv";
const CSV_EXTERNAL_ACCOUNT_ID = "customer-operations-feed";
const MAX_OPERATIONAL_RECORDS = 10000;
const BATCH_SIZE = 250;

export type OperationalCsvRecord = {
  recordId: string;
  status: string;
  statusLabel: string;
  owner: string | null;
  sourceUpdatedAt: string;
  sourceFingerprint: string;
  rowNumber: number;
};

export type OperationalCsvParseResult =
  | {
      status: "imported";
      records: OperationalCsvRecord[];
      rowCount: number;
      duplicateRowsDeduplicated: number;
      ownerColumn: string | null;
      statusColumn: string;
      updatedAtColumn: string;
    }
  | {
      status: "unsupported_schema";
      rowCount: number;
      requiredColumns: string[];
    }
  | {
      status: "quarantined";
      rowCount: number;
      reason: string;
      conflictingRecordIds?: string[];
      invalidRows?: number[];
    };

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function fingerprint(value: Record<string, unknown>): string {
  const stable = Object.keys(value).sort().map((key) => [key, value[key]]);
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

function firstHeader(headers: Map<string, string>, aliases: string[]): string | null {
  for (const alias of aliases) {
    const found = headers.get(alias);
    if (found) return found;
  }
  return null;
}

export function operationalLifecycleStatus(status: string): "active" | "inactive" | "unknown" {
  const value = status.trim().toLowerCase();
  if (["complete", "completed", "closed", "resolved", "done"].includes(value)) return "inactive";
  if (["open", "in_progress", "pending", "overdue", "failed", "rejected", "blocked", "exception", "error"].includes(value)) return "active";
  return "unknown";
}

/**
 * Recognizes a deliberately narrow, documented operational-feed schema.
 * It does not guess at financial values or silently map arbitrary CSV columns.
 */
export function parseOperationalCsv(csvText: string): OperationalCsvParseResult {
  const rows = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
    relax_column_count: false,
    max_record_size: 100000,
  }) as Array<Record<string, string>>;

  if (!rows.length) {
    return { status: "quarantined", rowCount: 0, reason: "The operational CSV contains no data rows." };
  }
  if (rows.length > 50000) {
    return { status: "quarantined", rowCount: rows.length, reason: "The CSV exceeds the 50,000-row upload limit." };
  }

  const originalHeaders = Object.keys(rows[0] || {});
  if (!originalHeaders.length || originalHeaders.length > 250) {
    return { status: "quarantined", rowCount: rows.length, reason: "The CSV header is empty or exceeds the 250-column limit." };
  }
  const headers = new Map(originalHeaders.map((header) => [normalizeHeader(header), header]));
  const recordIdColumn = firstHeader(headers, ["record_id", "id", "reference_id", "case_id", "task_id"]);
  const statusColumn = firstHeader(headers, ["status", "state", "outcome", "result"]);
  const ownerColumn = firstHeader(headers, ["owner", "assigned_to", "department", "team"]);
  const updatedAtColumn = firstHeader(headers, ["updated_at", "last_updated", "modified_at", "updated", "timestamp", "last_modified"]);

  if (!recordIdColumn || !statusColumn || !updatedAtColumn) {
    return {
      status: "unsupported_schema",
      rowCount: rows.length,
      requiredColumns: ["record_id (or id)", "status (or state)", "updated_at (or last_updated)"],
    };
  }

  const byId = new Map<string, OperationalCsvRecord>();
  const conflicts = new Set<string>();
  const invalidRows: number[] = [];
  let duplicateRowsDeduplicated = 0;

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const recordId = String(row[recordIdColumn] ?? "").trim();
    const statusLabel = String(row[statusColumn] ?? "").trim();
    const ownerValue = ownerColumn ? String(row[ownerColumn] ?? "").trim() : "";
    const rawUpdatedAt = String(row[updatedAtColumn] ?? "").trim();
    const parsedUpdatedAt = Date.parse(rawUpdatedAt);

    if (!recordId || recordId.length > 200 || !rawUpdatedAt || !Number.isFinite(parsedUpdatedAt) || ownerValue.length > 300 || statusLabel.length > 80) {
      invalidRows.push(rowNumber);
      return;
    }

    const normalizedData = {
      record_id: recordId,
      status: statusLabel.toLowerCase() || "unknown",
      status_label: statusLabel || "Unknown",
      owner: ownerValue || null,
      updated_at: new Date(parsedUpdatedAt).toISOString(),
    };
    const sourceFingerprint = fingerprint(normalizedData);
    const existing = byId.get(recordId);
    if (existing) {
      if (existing.sourceFingerprint === sourceFingerprint) duplicateRowsDeduplicated += 1;
      else conflicts.add(recordId);
      return;
    }
    byId.set(recordId, {
      recordId,
      status: normalizedData.status,
      statusLabel: normalizedData.status_label,
      owner: normalizedData.owner,
      sourceUpdatedAt: normalizedData.updated_at,
      sourceFingerprint,
      rowNumber,
    });
  });

  if (invalidRows.length || conflicts.size) {
    return {
      status: "quarantined",
      rowCount: rows.length,
      reason: "The operational feed contains missing identifiers, invalid timestamps, oversized fields, or conflicting rows for the same record ID. No 5.0 records were imported.",
      conflictingRecordIds: [...conflicts].slice(0, 100),
      invalidRows: invalidRows.slice(0, 100),
    };
  }

  if (byId.size > MAX_OPERATIONAL_RECORDS) {
    return {
      status: "quarantined",
      rowCount: rows.length,
      reason: "The 5.0 operational feed supports up to 10,000 unique records per import. Split this file and retry.",
    };
  }

  return {
    status: "imported",
    records: [...byId.values()],
    rowCount: rows.length,
    duplicateRowsDeduplicated,
    ownerColumn,
    statusColumn,
    updatedAtColumn,
  };
}

function ownerKey(connectionId: string, owner: string): string {
  return "csv:" + connectionId + ":responsible-party:" + hash(owner.trim().toLowerCase());
}

function recordKey(connectionId: string, recordId: string): string {
  return "csv:" + connectionId + ":operational-record:" + hash(recordId);
}

export function buildOperationalCsvEntityRows(args: {
  userId: string;
  connectionId: string;
  assetId: string;
  fileName: string;
  observedAt: string;
  records: OperationalCsvRecord[];
  versionByKey: Map<string, { id: string; createdAt: string }>;
}) {
  const { userId, connectionId, assetId, fileName, observedAt, records, versionByKey } = args;
  const entities: Array<Record<string, unknown>> = [];
  const recordCanonicalKeyById = new Map<string, string>();
  const ownerCanonicalKeyByValue = new Map<string, string>();
  const latestOwnerRecord = new Map<string, OperationalCsvRecord>();

  for (const record of records) {
    const version = versionByKey.get(record.recordId + "|" + record.sourceFingerprint);
    if (!version?.id) throw new Error("An operational CSV record is missing its immutable source version.");
    const canonicalKey = recordKey(connectionId, record.recordId);
    recordCanonicalKeyById.set(record.recordId, canonicalKey);
    entities.push({
      user_id: userId,
      entity_type: "operational_record",
      provider: CSV_PROVIDER,
      external_key: record.recordId,
      canonical_key: canonicalKey,
      display_label: record.recordId,
      lifecycle_status: operationalLifecycleStatus(record.status),
      source_version_id: version.id,
      observed_at: observedAt,
      attributes: {
        status: record.status,
        status_label: record.statusLabel,
        owner: record.owner,
        source_updated_at: record.sourceUpdatedAt,
        source_asset_id: assetId,
        source_file_name: fileName,
        source_fingerprint: record.sourceFingerprint,
      },
      updated_at: observedAt,
    });

    if (record.owner) {
      const normalizedOwner = record.owner.trim().toLowerCase();
      const key = ownerKey(connectionId, record.owner);
      ownerCanonicalKeyByValue.set(normalizedOwner, key);
      const current = latestOwnerRecord.get(normalizedOwner);
      if (!current || record.sourceUpdatedAt >= current.sourceUpdatedAt) latestOwnerRecord.set(normalizedOwner, record);
    }
  }

  for (const [normalizedOwner, record] of latestOwnerRecord) {
    const version = versionByKey.get(record.recordId + "|" + record.sourceFingerprint);
    if (!version?.id) throw new Error("An operational CSV owner is missing source-version provenance.");
    const owner = record.owner!;
    entities.push({
      user_id: userId,
      entity_type: "responsible_party",
      provider: CSV_PROVIDER,
      external_key: owner,
      canonical_key: ownerCanonicalKeyByValue.get(normalizedOwner),
      display_label: owner,
      lifecycle_status: "active",
      source_version_id: version.id,
      observed_at: observedAt,
      attributes: {
        label: owner,
        source_asset_id: assetId,
        source_file_name: fileName,
      },
      updated_at: observedAt,
    });
  }

  return { entities, recordCanonicalKeyById, ownerCanonicalKeyByValue };
}

export function buildOperationalCsvEvidenceRows(args: {
  userId: string;
  assetId: string;
  fileName: string;
  observedAt: string;
  records: OperationalCsvRecord[];
  versionByKey: Map<string, { id: string; createdAt: string }>;
  entityIdByCanonicalKey: Map<string, string>;
  activeAssignments: Array<{ id: string; from_entity_id: string; to_entity_id: string; valid_from: string }>;
  recordCanonicalKeyById: Map<string, string>;
  ownerCanonicalKeyByValue: Map<string, string>;
}) {
  const {
    userId, assetId, fileName, observedAt, records, versionByKey,
    entityIdByCanonicalKey, activeAssignments, recordCanonicalKeyById, ownerCanonicalKeyByValue,
  } = args;
  const activeByRecord = new Map<string, typeof activeAssignments>();
  for (const assignment of activeAssignments) {
    const existing = activeByRecord.get(assignment.from_entity_id) || [];
    existing.push(assignment);
    activeByRecord.set(assignment.from_entity_id, existing);
  }
  const observations: Array<Record<string, unknown>> = [];
  const relationships: Array<Record<string, unknown>> = [];
  const closeRelationshipIds: string[] = [];

  for (const record of records) {
    const version = versionByKey.get(record.recordId + "|" + record.sourceFingerprint);
    const recordCanonicalKey = recordCanonicalKeyById.get(record.recordId);
    const recordEntityId = recordCanonicalKey ? entityIdByCanonicalKey.get(recordCanonicalKey) : null;
    if (!version?.id || !recordEntityId) throw new Error("An operational CSV graph node could not be resolved.");

    const lifecycleStatus = operationalLifecycleStatus(record.status);
    observations.push({
      user_id: userId,
      entity_id: recordEntityId,
      source_version_id: version.id,
      observation_type: "csv_operational_record_snapshot",
      lifecycle_status: lifecycleStatus,
      observed_at: observedAt,
      attributes: {
        status: record.status,
        status_label: record.statusLabel,
        owner: record.owner,
        source_updated_at: record.sourceUpdatedAt,
        source_asset_id: assetId,
        source_file_name: fileName,
      },
    });

    const existingAssignmentsForRecord = activeByRecord.get(recordEntityId) || [];
    const ownerCanonicalKey = record.owner ? ownerCanonicalKeyByValue.get(record.owner.trim().toLowerCase()) : null;
    const ownerEntityId = ownerCanonicalKey ? entityIdByCanonicalKey.get(ownerCanonicalKey) : null;
    const existing = ownerEntityId
      ? existingAssignmentsForRecord.find((assignment) => assignment.to_entity_id === ownerEntityId)
      : undefined;

    if (record.owner && ownerEntityId) {
      observations.push({
        user_id: userId,
        entity_id: ownerEntityId,
        source_version_id: version.id,
        observation_type: "csv_responsible_party_observed",
        lifecycle_status: "active",
        observed_at: observedAt,
        attributes: {
          owner: record.owner,
          record_id: record.recordId,
          source_asset_id: assetId,
          source_file_name: fileName,
        },
      });
    }

    for (const assignment of existingAssignmentsForRecord) {
      if (!ownerEntityId || assignment.to_entity_id !== ownerEntityId || (existing && assignment.id !== existing.id)) {
        closeRelationshipIds.push(assignment.id);
      }
    }
    if (ownerEntityId) {
      relationships.push({
        ...(existing ? { id: existing.id, valid_from: existing.valid_from } : { valid_from: observedAt }),
        user_id: userId,
        from_entity_id: recordEntityId,
        to_entity_id: ownerEntityId,
        relationship_type: "assigned_to",
        source_version_id: version.id,
        observed_at: observedAt,
        confidence: 1,
        evidence: {
          provider: CSV_PROVIDER,
          source_asset_id: assetId,
          source_file_name: fileName,
          source_record_id: record.recordId,
          source_fingerprint: record.sourceFingerprint,
          status: record.status,
          source_updated_at: record.sourceUpdatedAt,
        },
      });
    }
  }

  return { observations, relationships, closeRelationshipIds };
}

export async function ingestOperationalCsv(args: {
  admin: SupabaseClient;
  userId: string;
  assetId: string;
  fileName: string;
  csvText: string;
}) {
  const { admin, userId, assetId, fileName, csvText } = args;
  const parsed = parseOperationalCsv(csvText);
  if (parsed.status !== "imported") return parsed;

  const importedAt = new Date().toISOString();
  const { data: connection, error: connectionError } = await admin.from("integration_connections").upsert({
    user_id: userId,
    provider: CSV_PROVIDER,
    external_account_id: CSV_EXTERNAL_ACCOUNT_ID,
    display_name: "Uploaded operational CSV",
    status: "connected",
    granted_scopes: ["file_import:operations"],
    last_error: null,
    updated_at: importedAt,
  }, { onConflict: "user_id,provider,external_account_id" })
    .select("id,last_synced_at,cursor")
    .single();
  if (connectionError || !connection) throw new Error("Unable to register the operational CSV source.");

  const syncMode = connection.last_synced_at ? "incremental" : "initial";
  const { data: syncRun, error: syncRunError } = await admin.from("integration_sync_runs").insert({
    user_id: userId,
    connection_id: connection.id,
    sync_mode: syncMode,
    status: "running",
    source_counts: { [SOURCE_ENTITY_TYPE]: parsed.rowCount },
    normalized_counts: {},
    quarantined_counts: {},
    reconciliation: {
      import_format: "runaudit_operations_csv_v1",
      source_asset_id: assetId,
      source_file_name: fileName,
      duplicate_rows_deduplicated: parsed.duplicateRowsDeduplicated,
    },
    cursor_before: connection.cursor || {},
    cursor_after: {},
    started_at: importedAt,
  }).select("id").single();
  if (syncRunError || !syncRun) throw new Error("Unable to create the operational CSV import run.");

  try {
    const versionByKey = new Map<string, { id: string; createdAt: string }>();
    for (const batch of chunks(parsed.records, BATCH_SIZE)) {
      const versionRows = batch.map((record) => ({
        user_id: userId,
        connection_id: connection.id,
        sync_run_id: syncRun.id,
        entity_type: SOURCE_ENTITY_TYPE,
        source_record_id: record.recordId,
        source_updated_at: record.sourceUpdatedAt,
        record_status: "normalized",
        normalized_data: {
          record_id: record.recordId,
          status: record.status,
          status_label: record.statusLabel,
          owner: record.owner,
          updated_at: record.sourceUpdatedAt,
        },
        source_metadata: {
          provider: CSV_PROVIDER,
          import_format: "runaudit_operations_csv_v1",
          source_asset_id: assetId,
          source_file_name: fileName,
          source_row_number: record.rowNumber,
        },
        source_fingerprint: record.sourceFingerprint,
        quarantine_reason: null,
      }));
      const { error: versionUpsertError } = await admin.from("integration_source_record_versions").upsert(versionRows, {
        onConflict: "connection_id,entity_type,source_record_id,source_fingerprint",
        ignoreDuplicates: true,
      });
      if (versionUpsertError) throw new Error("Unable to persist immutable operational CSV source versions.");

      const sourceRecordRows = batch.map((record) => ({
        user_id: userId,
        connection_id: connection.id,
        sync_run_id: syncRun.id,
        entity_type: SOURCE_ENTITY_TYPE,
        source_record_id: record.recordId,
        source_updated_at: record.sourceUpdatedAt,
        record_status: "normalized",
        normalized_data: {
          record_id: record.recordId,
          status: record.status,
          status_label: record.statusLabel,
          owner: record.owner,
          updated_at: record.sourceUpdatedAt,
        },
        source_metadata: {
          provider: CSV_PROVIDER,
          import_format: "runaudit_operations_csv_v1",
          source_asset_id: assetId,
          source_file_name: fileName,
          source_row_number: record.rowNumber,
        },
        source_fingerprint: record.sourceFingerprint,
        quarantine_reason: null,
        last_seen_at: importedAt,
        updated_at: importedAt,
      }));
      const { error: sourceUpsertError } = await admin.from("integration_source_records").upsert(sourceRecordRows, {
        onConflict: "connection_id,entity_type,source_record_id",
      });
      if (sourceUpsertError) throw new Error("Unable to update the current operational CSV source records.");

      const ids = batch.map((record) => record.recordId);
      const fingerprints = batch.map((record) => record.sourceFingerprint);
      const { data: versions, error: versionReadError } = await admin.from("integration_source_record_versions")
        .select("id,source_record_id,source_fingerprint,created_at")
        .eq("user_id", userId)
        .eq("connection_id", connection.id)
        .eq("entity_type", SOURCE_ENTITY_TYPE)
        .in("source_record_id", ids)
        .in("source_fingerprint", fingerprints);
      if (versionReadError) throw new Error("Unable to verify immutable operational CSV source versions.");
      for (const version of versions || []) {
        versionByKey.set(version.source_record_id + "|" + version.source_fingerprint, {
          id: version.id,
          createdAt: version.created_at,
        });
      }
    }
    if (versionByKey.size !== parsed.records.length) {
      throw new Error("The operational CSV import could not resolve every immutable source version.");
    }

    const graph = buildOperationalCsvEntityRows({
      userId,
      connectionId: connection.id,
      assetId,
      fileName,
      observedAt: importedAt,
      records: parsed.records,
      versionByKey,
    });
    const entityIdByCanonicalKey = new Map<string, string>();
    for (const batch of chunks(graph.entities, BATCH_SIZE)) {
      const { data, error } = await admin.from("operational_entities").upsert(batch, {
        onConflict: "user_id,provider,entity_type,canonical_key",
      }).select("id,canonical_key");
      if (error) throw new Error("Unable to persist operational CSV graph entities.");
      for (const entity of data || []) entityIdByCanonicalKey.set(entity.canonical_key, entity.id);
    }

    const recordEntityIds = parsed.records
      .map((record) => entityIdByCanonicalKey.get(graph.recordCanonicalKeyById.get(record.recordId) || ""))
      .filter((id): id is string => Boolean(id));
    const activeAssignments: Array<{ id: string; from_entity_id: string; to_entity_id: string; valid_from: string }> = [];
    for (const batch of chunks(recordEntityIds, BATCH_SIZE)) {
      const { data, error } = await admin.from("operational_relationships")
        .select("id,from_entity_id,to_entity_id,valid_from")
        .eq("user_id", userId)
        .eq("relationship_type", "assigned_to")
        .is("valid_to", null)
        .in("from_entity_id", batch);
      if (error) throw new Error("Unable to load current operational CSV assignments.");
      activeAssignments.push(...(data || []));
    }

    const evidence = buildOperationalCsvEvidenceRows({
      userId,
      assetId,
      fileName,
      observedAt: importedAt,
      records: parsed.records,
      versionByKey,
      entityIdByCanonicalKey,
      activeAssignments,
      recordCanonicalKeyById: graph.recordCanonicalKeyById,
      ownerCanonicalKeyByValue: graph.ownerCanonicalKeyByValue,
    });

    for (const batch of chunks(evidence.closeRelationshipIds, BATCH_SIZE)) {
      const { error } = await admin.from("operational_relationships")
        .update({ valid_to: importedAt })
        .eq("user_id", userId)
        .in("id", batch);
      if (error) throw new Error("Unable to close superseded operational CSV assignments.");
    }
    for (const batch of chunks(evidence.observations, BATCH_SIZE)) {
      const { error } = await admin.from("operational_entity_observations").upsert(batch, {
        onConflict: "user_id,entity_id,source_version_id",
        ignoreDuplicates: true,
      });
      if (error) throw new Error("Unable to persist operational CSV observations.");
    }
    for (const batch of chunks(evidence.relationships, BATCH_SIZE)) {
      const { error } = await admin.from("operational_relationships").upsert(batch, {
        onConflict: "user_id,from_entity_id,to_entity_id,relationship_type,valid_from",
      });
      if (error) throw new Error("Unable to persist operational CSV assignments.");
    }

    const reconciliation = {
      import_format: "runaudit_operations_csv_v1",
      source_asset_id: assetId,
      source_file_name: fileName,
      rows_received: parsed.rowCount,
      unique_records_imported: parsed.records.length,
      duplicate_rows_deduplicated: parsed.duplicateRowsDeduplicated,
      graph_entities_upserted: graph.entities.length,
      relationships_upserted: evidence.relationships.length,
      observations_upserted: evidence.observations.length,
    };
    const { error: finishError } = await admin.from("integration_sync_runs").update({
      status: "completed",
      source_counts: { [SOURCE_ENTITY_TYPE]: parsed.rowCount },
      normalized_counts: { [SOURCE_ENTITY_TYPE]: parsed.records.length },
      quarantined_counts: { [SOURCE_ENTITY_TYPE]: 0 },
      reconciliation,
      cursor_after: { source_asset_id: assetId, source_file_name: fileName, imported_at: importedAt },
      completed_at: importedAt,
    }).eq("id", syncRun.id).eq("user_id", userId);
    if (finishError) throw new Error("Unable to finalize the operational CSV import run.");

    const { error: connectionUpdateError } = await admin.from("integration_connections").update({
      status: "connected",
      last_synced_at: importedAt,
      last_error: null,
      cursor: { source_asset_id: assetId, source_file_name: fileName, imported_at: importedAt },
      updated_at: importedAt,
    }).eq("id", connection.id).eq("user_id", userId);
    if (connectionUpdateError) throw new Error("Unable to finalize the operational CSV source connection.");

    return {
      status: "imported" as const,
      sourceRecordsImported: parsed.records.length,
      graphEntitiesUpserted: graph.entities.length,
      relationshipsUpserted: evidence.relationships.length,
      observationsUpserted: evidence.observations.length,
      duplicateRowsDeduplicated: parsed.duplicateRowsDeduplicated,
      syncRunId: syncRun.id,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Operational CSV import failed.";
    await admin.from("integration_sync_runs").update({
      status: "failed",
      error_message: message,
      completed_at: new Date().toISOString(),
    }).eq("id", syncRun.id).eq("user_id", userId);
    await admin.from("integration_connections").update({
      last_error: message,
      updated_at: new Date().toISOString(),
    }).eq("id", connection.id).eq("user_id", userId);
    throw error;
  }
}
