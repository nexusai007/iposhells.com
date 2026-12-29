import { PermanentJobError, type ClaimedIntegrationJob } from "@/lib/integrations/worker";
import {
  QUICKBOOKS_TOKEN_ENDPOINT,
  parseQuickBooksTokenResponse,
  quickBooksApiBaseUrl,
  quickBooksEnvironment,
} from "@/lib/integrations/quickbooks/oauth";
import {
  normalizeQuickBooksRecord,
  parseQuickBooksNumericValue,
  type QuickBooksEntity,
} from "@/lib/integrations/quickbooks/normalize";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeQuickBooksAuditAndReport } from "@/lib/integrations/quickbooks/audit";
import type { QuickBooksAuditRecord } from "@/lib/integrations/quickbooks/analytics";
import {
  attachQuickBooksSourceVersions,
  persistQuickBooksBillGraph,
} from "@/lib/intelligence/quickbooks-graph";

type Connection = {
  id: string;
  user_id: string;
  provider: string;
  external_account_id: string;
  status: string;
  credential_secret_ref: string | null;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  last_synced_at: string | null;
  cursor: Record<string, unknown>;
  credential_refresh_lock_token?: string | null;
};

type StoredTokens = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  access_token_expires_at: string;
  refresh_token_expires_at: string | null;
  refresh_token_hard_expires_at: string | null;
  realm_id: string;
  environment: "sandbox" | "production";
};

const ENTITIES: QuickBooksEntity[] = ["Account", "Invoice", "Bill", "Purchase", "Vendor", "Department", "Class"];
const PAGE_SIZE = 200;

function parseStoredTokens(value: string): StoredTokens {
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw new PermanentJobError("Stored QuickBooks credential is unreadable."); }
  if (!parsed || typeof parsed !== "object") throw new PermanentJobError("Stored QuickBooks credential is invalid.");
  const token = parsed as Partial<StoredTokens>;
  if (
    typeof token.access_token !== "string" ||
    typeof token.refresh_token !== "string" ||
    typeof token.realm_id !== "string" ||
    typeof token.access_token_expires_at !== "string"
  ) throw new PermanentJobError("Stored QuickBooks credential is incomplete.");
  return token as StoredTokens;
}

async function readStoredTokens(admin: SupabaseClient, secretRef: string): Promise<StoredTokens> {
  const { data, error } = await admin.rpc("read_integration_credential", { p_secret_id: secretRef });
  if (error || typeof data !== "string" || !data) {
    throw new PermanentJobError("QuickBooks credentials are unavailable in the secure vault.");
  }
  return parseStoredTokens(data);
}

async function markReauthorizationRequired(admin: SupabaseClient, connectionId: string, reason: string) {
  await admin.from("integration_connections").update({
    status: "reauthorization_required",
    last_error: reason,
    credential_refresh_locked_at: null,
    credential_refresh_lock_token: null,
    updated_at: new Date().toISOString(),
  }).eq("id", connectionId);
}

async function getFreshAccessToken(admin: SupabaseClient, connection: Connection): Promise<string> {
  if (!connection.credential_secret_ref) {
    throw new PermanentJobError("QuickBooks secure credential reference is missing.");
  }
  let tokens = await readStoredTokens(admin, connection.credential_secret_ref);
  if (tokens.environment !== quickBooksEnvironment()) {
    throw new PermanentJobError("QuickBooks connection environment does not match the configured API environment.");
  }
  if (Date.parse(tokens.access_token_expires_at) > Date.now() + 5 * 60 * 1000) {
    return tokens.access_token;
  }
  if (tokens.refresh_token_hard_expires_at && Date.parse(tokens.refresh_token_hard_expires_at) <= Date.now()) {
    await markReauthorizationRequired(admin, connection.id, "QuickBooks refresh token reached its hard expiry.");
    throw new PermanentJobError("QuickBooks authorization must be renewed.");
  }
  if (tokens.refresh_token_expires_at && Date.parse(tokens.refresh_token_expires_at) <= Date.now()) {
    await markReauthorizationRequired(admin, connection.id, "QuickBooks refresh token expired.");
    throw new PermanentJobError("QuickBooks authorization must be renewed.");
  }

  const { data: lockToken, error: lockError } = await admin.rpc("claim_integration_credential_refresh", {
    p_connection_id: connection.id,
  });
  if (lockError) throw new Error("Unable to claim QuickBooks token refresh lock.");
  if (typeof lockToken !== "string" || !lockToken) {
    throw new Error("QuickBooks token refresh is already in progress; retry shortly.");
  }

  try {
    const { data: current, error: currentError } = await admin.from("integration_connections")
      .select("credential_secret_ref")
      .eq("id", connection.id)
      .single();
    if (currentError || !current?.credential_secret_ref) throw new Error("Unable to reload QuickBooks credentials.");
    const oldSecretRef = current.credential_secret_ref;
    tokens = await readStoredTokens(admin, oldSecretRef);
    if (tokens.environment !== quickBooksEnvironment()) {
      throw new PermanentJobError("QuickBooks connection environment does not match the configured API environment.");
    }
    if (Date.parse(tokens.access_token_expires_at) > Date.now() + 5 * 60 * 1000) {
      await admin.from("integration_connections").update({
        credential_refresh_locked_at: null,
        credential_refresh_lock_token: null,
      }).eq("id", connection.id).eq("credential_refresh_lock_token", lockToken);
      return tokens.access_token;
    }

    const clientId = process.env.INTUIT_CLIENT_ID;
    const clientSecret = process.env.INTUIT_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new PermanentJobError("QuickBooks OAuth application credentials are not configured.");

    const response = await fetch(QUICKBOOKS_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "x-include-refresh-token-hard-expires-in": "true",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      if (response.status === 400 || response.status === 401) {
        await markReauthorizationRequired(admin, connection.id, "QuickBooks refresh token was rejected or revoked.");
        throw new PermanentJobError("QuickBooks authorization must be renewed.");
      }
      throw new Error(`QuickBooks token refresh failed with HTTP ${response.status}.`);
    }

    const rotated = parseQuickBooksTokenResponse(await response.json());
    const newPayload: StoredTokens = {
      ...rotated,
      refresh_token_expires_at: rotated.refresh_token_expires_at ?? tokens.refresh_token_expires_at,
      refresh_token_hard_expires_at: rotated.refresh_token_hard_expires_at ?? tokens.refresh_token_hard_expires_at,
      realm_id: tokens.realm_id,
      environment: tokens.environment,
    };
    const { data: newSecretRef, error: vaultError } = await admin.rpc("store_integration_credential", {
      p_secret: JSON.stringify(newPayload),
      p_name: `runaudit-qbo-refresh-${connection.id}-${crypto.randomUUID()}`,
      p_description: "Rotated RunAudit QuickBooks OAuth credentials.",
    });
    if (vaultError || typeof newSecretRef !== "string" || !newSecretRef) {
      throw new Error("Unable to store rotated QuickBooks credentials securely.");
    }

    const { data: updated, error: updateError } = await admin.from("integration_connections")
      .update({
        credential_secret_ref: newSecretRef,
        access_token_expires_at: rotated.access_token_expires_at,
        refresh_token_expires_at: newPayload.refresh_token_expires_at,
        refresh_token_hard_expires_at: newPayload.refresh_token_hard_expires_at,
        credential_refresh_locked_at: null,
        credential_refresh_lock_token: null,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", connection.id)
      .eq("credential_refresh_lock_token", lockToken)
      .select("id")
      .maybeSingle();

    if (updateError || !updated) {
      await admin.rpc("delete_integration_credential", { p_secret_id: newSecretRef });
      throw new Error("QuickBooks credential rotation lost its refresh lease.");
    }
    await admin.rpc("delete_integration_credential", { p_secret_id: oldSecretRef });
    return rotated.access_token;
  } catch (error) {
    await admin.from("integration_connections").update({
      credential_refresh_locked_at: null,
      credential_refresh_lock_token: null,
    }).eq("id", connection.id).eq("credential_refresh_lock_token", lockToken);
    throw error;
  }
}

async function fetchHomeCurrency(realmId: string, accessToken: string): Promise<string | null> {
  const url = `${quickBooksApiBaseUrl()}/v3/company/${encodeURIComponent(realmId)}/preferences`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) throw new PermanentJobError("QuickBooks rejected the access token; reauthorization is required.");
  if (response.status === 429 || response.status >= 500) {
    throw new Error(`QuickBooks preferences temporarily unavailable (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new PermanentJobError(`QuickBooks rejected the company preferences request (HTTP ${response.status}).`);
  const body = await response.json() as Record<string, unknown>;
  const preferences = body.Preferences as Record<string, unknown> | undefined;
  const currencyPrefs = preferences?.CurrencyPrefs as Record<string, unknown> | undefined;
  const home = currencyPrefs?.HomeCurrency as Record<string, unknown> | undefined;
  const value = typeof home?.value === "string" ? home.value.toUpperCase() : null;
  return value && /^[A-Z]{3}$/.test(value) ? value : null;
}

async function fetchChangedEntities(realmId: string, accessToken: string, lastSyncedAt: string) {
  const since = Date.parse(lastSyncedAt);
  if (!Number.isFinite(since) || Date.now() - since > 29 * 24 * 60 * 60 * 1000) {
    throw new PermanentJobError("QuickBooks change-capture window exceeded; a controlled full resynchronization is required.");
  }
  // Overlap the prior checkpoint to protect against provider eventual consistency.
  const changedSince = new Date(since - 60 * 1000).toISOString();
  const url = new URL(`${quickBooksApiBaseUrl()}/v3/company/${encodeURIComponent(realmId)}/cdc`);
  url.searchParams.set("entities", ENTITIES.join(","));
  url.searchParams.set("changedSince", changedSince);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 401) throw new PermanentJobError("QuickBooks rejected the access token; reauthorization is required.");
  if (response.status === 429 || response.status >= 500) {
    throw new Error(`QuickBooks change capture temporarily unavailable (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new PermanentJobError(`QuickBooks change capture failed (HTTP ${response.status}).`);
  const body = await response.json() as Record<string, unknown>;
  const envelopes = body.CDCResponse;
  if (!Array.isArray(envelopes)) throw new Error("QuickBooks returned an invalid change-capture response.");
  const changed: Record<QuickBooksEntity, Record<string, unknown>[]> = {
    Account: [], Invoice: [], Bill: [], Purchase: [], Vendor: [], Department: [], Class: [],
  };
  let totalChanges = 0;
  for (const envelopeValue of envelopes) {
    const envelope = envelopeValue as Record<string, unknown>;
    const queryResponses = envelope.QueryResponse;
    if (!Array.isArray(queryResponses)) throw new Error("QuickBooks change-capture response omitted query results.");
    for (const queryValue of queryResponses) {
      const query = queryValue as Record<string, unknown>;
      for (const entity of ENTITIES) {
        const records = query[entity];
        if (records === undefined) continue;
        if (!Array.isArray(records)) throw new Error(`QuickBooks returned malformed ${entity} change data.`);
        changed[entity].push(...records as Record<string, unknown>[]);
        totalChanges += records.length;
        if (totalChanges >= 1000) {
          throw new PermanentJobError("QuickBooks change capture reached its 1,000-object response ceiling; a narrower catch-up window is required.");
        }
      }
    }
  }
  return changed;
}

async function fetchEntityPage(args: {
  realmId: string;
  entity: QuickBooksEntity;
  accessToken: string;
  startPosition: number;
  lastSyncedAt: string | null;
}) {
  const where = args.lastSyncedAt
    ? ` WHERE MetaData.LastUpdatedTime > '${args.lastSyncedAt.replace(/'/g, "''")}'`
    : "";
  const query = `SELECT * FROM ${args.entity}${where} STARTPOSITION ${args.startPosition} MAXRESULTS ${PAGE_SIZE}`;
  const url = new URL(`${quickBooksApiBaseUrl()}/v3/company/${encodeURIComponent(args.realmId)}/query`);
  url.searchParams.set("query", query);

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${args.accessToken}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 401) throw new PermanentJobError("QuickBooks rejected the access token; reauthorization is required.");
  if (response.status === 429 || response.status >= 500) {
    throw new Error(`QuickBooks API temporarily unavailable (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new PermanentJobError(`QuickBooks rejected the ${args.entity} query (HTTP ${response.status}).`);
  const body = await response.json() as Record<string, unknown>;
  const queryResponse = body.QueryResponse as Record<string, unknown> | undefined;
  if (!queryResponse || body.Fault || queryResponse.Fault) {
    throw new PermanentJobError(`QuickBooks returned an invalid or faulted ${args.entity} query response.`);
  }
  const rows = queryResponse[args.entity];
  if (rows === undefined) return [] as Record<string, unknown>[];
  if (!Array.isArray(rows)) throw new Error("QuickBooks returned an unexpected query response.");
  return rows as Record<string, unknown>[];
}

async function persistCurrentQuickBooksOperationalGraph(
  admin: SupabaseClient,
  userId: string,
  connectionId: string,
) {
  const entityTypes = ["Account", "Vendor", "Department", "Class", "Bill", "Invoice"];
  const graphRecords: QuickBooksAuditRecord[] = [];
  const pageSize = 500;
  let offset = 0;

  while (true) {
    const { data: sourceRows, error: sourceError } = await admin.from("integration_source_records")
      .select("id,connection_id,sync_run_id,entity_type,source_record_id,record_status,normalized_data,source_metadata,source_fingerprint")
      .eq("user_id", userId)
      .eq("connection_id", connectionId)
      .in("record_status", ["normalized", "archived"])
      .in("entity_type", entityTypes)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (sourceError) throw new Error("Unable to load normalized QuickBooks records for the 5.0 operational graph.");
    const page = sourceRows || [];
    if (!page.length) break;

    const recordIds = [...new Set(page.map((row) => row.source_record_id))];
    const fingerprints = [...new Set(page.map((row) => row.source_fingerprint))];
    const { data: versionRows, error: versionError } = await admin.from("integration_source_record_versions")
      .select("id,connection_id,entity_type,source_record_id,source_fingerprint,created_at")
      .eq("user_id", userId)
      .eq("connection_id", connectionId)
      .in("entity_type", entityTypes)
      .in("source_record_id", recordIds)
      .in("source_fingerprint", fingerprints)
      .limit(pageSize);
    if (versionError) throw new Error("Unable to load immutable QuickBooks source versions for the 5.0 operational graph.");

    graphRecords.push(...attachQuickBooksSourceVersions(page as any[], (versionRows || []) as any[]));
    if (page.length < pageSize) break;
    offset += page.length;
  }

  return persistQuickBooksBillGraph(admin, userId, graphRecords);
}

export async function handleQuickBooksSyncJob(
  admin: SupabaseClient,
  job: ClaimedIntegrationJob,
): Promise<void> {
  if (job.job_type !== "quickbooks_initial_sync" && job.job_type !== "quickbooks_incremental_sync") {
    throw new PermanentJobError(`Unsupported QuickBooks job type: ${job.job_type}`);
  }

  const { data: subscription, error: subscriptionError } = await admin.from("subscriptions")
    .select("status,workflow_ids")
    .eq("user_id", job.user_id)
    .maybeSingle();
  if (subscriptionError) throw new Error("Unable to verify the QuickBooks subscription entitlement.");
  if (subscription?.status !== "active" || !subscription.workflow_ids?.includes("multi-system-sync")) {
    throw new PermanentJobError("An active Finance or Enterprise subscription is required for QuickBooks synchronization.");
  }

  const { data: connection, error: connectionError } = await admin.from("integration_connections")
    .select("id,user_id,provider,external_account_id,status,credential_secret_ref,access_token_expires_at,refresh_token_expires_at,last_synced_at,cursor")
    .eq("id", job.connection_id)
    .eq("user_id", job.user_id)
    .single();
  if (connectionError || !connection || connection.provider !== "quickbooks" || connection.status !== "connected") {
    throw new PermanentJobError("QuickBooks connection is unavailable or not authorized.");
  }
  const typedConnection = connection as Connection;
  const realmId = typedConnection.external_account_id;
  if (!realmId || (job.payload.realm_id && job.payload.realm_id !== realmId)) {
    throw new PermanentJobError("QuickBooks company reference does not match the authorized connection.");
  }

  const syncMode = job.job_type === "quickbooks_initial_sync" ? "initial" : "incremental";
  const cursorBefore = typedConnection.cursor || {};
  const lastSyncedAt = syncMode === "incremental" ? typedConnection.last_synced_at : null;
  // A prior worker may have been terminated after partial page writes. Preserve its
  // attempt as failed before replaying the idempotent source pages under this lease.
  await admin.from("integration_sync_runs").update({
    status: "failed",
    error_message: "Previous worker attempt ended before completion; replayed safely.",
    completed_at: new Date().toISOString(),
  }).eq("job_id", job.id).eq("status", "running");

  const { data: syncRun, error: runError } = await admin.from("integration_sync_runs").upsert({
    user_id: job.user_id,
    connection_id: typedConnection.id,
    job_id: job.id,
    sync_mode: syncMode,
    status: "running",
    source_counts: {},
    normalized_counts: {},
    quarantined_counts: {},
    reconciliation: {},
    cursor_before: cursorBefore,
    cursor_after: {},
    error_message: null,
    started_at: new Date().toISOString(),
    completed_at: null,
  }, { onConflict: "job_id" }).select("id").single();
  if (runError || !syncRun) throw new Error("Unable to create QuickBooks sync run.");

  const sourceCounts: Record<string, number> = {};
  const normalizedCounts: Record<string, number> = {};
  const quarantinedCounts: Record<string, number> = {};
  const reconciliation: Record<string, unknown> = {};

  try {
    const accessToken = await getFreshAccessToken(admin, typedConnection);
    let homeCurrency: string | null;
    try {
      homeCurrency = await fetchHomeCurrency(realmId, accessToken);
    } catch (error) {
      if (error instanceof PermanentJobError && error.message.includes("rejected the access token")) {
        await markReauthorizationRequired(admin, typedConnection.id, "QuickBooks access token was rejected.");
      }
      throw error;
    }

    let changedEntities: Record<QuickBooksEntity, Record<string, unknown>[]> | null = null;
    if (syncMode === "incremental" && lastSyncedAt) {
      try {
        changedEntities = await fetchChangedEntities(realmId, accessToken, lastSyncedAt);
      } catch (error) {
        if (error instanceof PermanentJobError && error.message.includes("rejected the access token")) {
          await markReauthorizationRequired(admin, typedConnection.id, "QuickBooks access token was rejected.");
        }
        throw error;
      }
    }

    for (const entity of ENTITIES) {
      let sourceCount = 0;
      let normalizedCount = 0;
      let quarantinedCount = 0;
      let deletedCount = 0;
      let archivedCount = 0;
      const sourceTotals: Record<string, number> = {};
      const normalizedTotals: Record<string, number> = {};
      const quarantinedTotals: Record<string, number> = {};
      const deletedTotals: Record<string, number> = {};
      const archivedTotals: Record<string, number> = {};

      const processRows = async (rows: Record<string, unknown>[]) => {
        if (rows.length === 0) return;
        sourceCount += rows.length;
        const normalized = rows.map((row) => normalizeQuickBooksRecord(entity, row, realmId, homeCurrency));
        const now = new Date().toISOString();
        const currentRows = normalized.map((record) => ({
          user_id: job.user_id,
          connection_id: typedConnection.id,
          sync_run_id: syncRun.id,
          entity_type: entity,
          source_record_id: record.sourceRecordId,
          source_updated_at: record.sourceUpdatedAt,
          record_status: record.recordStatus,
          normalized_data: record.normalizedData,
          source_metadata: record.sourceMetadata,
          source_fingerprint: record.sourceFingerprint,
          quarantine_reason: record.quarantineReason,
          last_seen_at: now,
          updated_at: now,
        }));
        const versionRows = currentRows.map((row) => ({
          user_id: row.user_id,
          connection_id: row.connection_id,
          sync_run_id: row.sync_run_id,
          entity_type: row.entity_type,
          source_record_id: row.source_record_id,
          source_updated_at: row.source_updated_at,
          record_status: row.record_status,
          normalized_data: row.normalized_data,
          source_metadata: row.source_metadata,
          source_fingerprint: row.source_fingerprint,
          quarantine_reason: row.quarantine_reason,
        }));
        const { error: versionError } = await admin.from("integration_source_record_versions")
          .upsert(versionRows, {
            onConflict: "connection_id,entity_type,source_record_id,source_fingerprint",
            ignoreDuplicates: true,
          });
        if (versionError) throw new Error(`Unable to retain QuickBooks ${entity} source versions.`);
        const { error: upsertError } = await admin.from("integration_source_records")
          .upsert(currentRows, { onConflict: "connection_id,entity_type,source_record_id" });
        if (upsertError) throw new Error(`Unable to persist normalized QuickBooks ${entity} records.`);

        for (let index = 0; index < normalized.length; index += 1) {
          const record = normalized[index];
          const raw = rows[index] || {};
          const amount = parseQuickBooksNumericValue(raw.TotalAmt);
          const currency = typeof (raw.CurrencyRef as Record<string, unknown> | undefined)?.value === "string"
            ? String((raw.CurrencyRef as Record<string, unknown>).value).toUpperCase()
            : homeCurrency;
          if (amount !== null && Number.isFinite(amount) && currency) {
            sourceTotals[currency] = (sourceTotals[currency] || 0) + amount;
            if (record.recordStatus === "normalized") normalizedTotals[currency] = (normalizedTotals[currency] || 0) + amount;
            else if (record.recordStatus === "quarantined") quarantinedTotals[currency] = (quarantinedTotals[currency] || 0) + amount;
            else if (record.recordStatus === "deleted") deletedTotals[currency] = (deletedTotals[currency] || 0) + amount;
            else if (record.recordStatus === "archived") archivedTotals[currency] = (archivedTotals[currency] || 0) + amount;
          }
          if (record.recordStatus === "normalized") normalizedCount += 1;
          else if (record.recordStatus === "quarantined") quarantinedCount += 1;
          else if (record.recordStatus === "deleted") deletedCount += 1;
          else if (record.recordStatus === "archived") archivedCount += 1;
        }
      };

      if (changedEntities) {
        await processRows(changedEntities[entity]);
      } else {
        let startPosition = 1;
        while (true) {
          let rows: Record<string, unknown>[];
          try {
            rows = await fetchEntityPage({ realmId, entity, accessToken, startPosition, lastSyncedAt: null });
          } catch (error) {
            if (error instanceof PermanentJobError && error.message.includes("rejected the access token")) {
              await markReauthorizationRequired(admin, typedConnection.id, "QuickBooks access token was rejected.");
            }
            throw error;
          }
          if (rows.length === 0) break;
          await processRows(rows);
          if (rows.length < PAGE_SIZE) break;
          startPosition += rows.length;
        }
      }

      sourceCounts[entity] = sourceCount;
      normalizedCounts[entity] = normalizedCount;
      quarantinedCounts[entity] = quarantinedCount;
      const currencyTotals: Record<string, unknown> = {};
      for (const currency of new Set([
        ...Object.keys(sourceTotals), ...Object.keys(normalizedTotals),
        ...Object.keys(quarantinedTotals), ...Object.keys(deletedTotals),
        ...Object.keys(archivedTotals),
      ])) {
        const sourceTotal = Number((sourceTotals[currency] || 0).toFixed(2));
        const normalizedTotal = Number((normalizedTotals[currency] || 0).toFixed(2));
        const quarantinedTotal = Number((quarantinedTotals[currency] || 0).toFixed(2));
        const deletedTotal = Number((deletedTotals[currency] || 0).toFixed(2));
        const archivedTotal = Number((archivedTotals[currency] || 0).toFixed(2));
        currencyTotals[currency] = {
          source_total: sourceTotal,
          normalized_total: normalizedTotal,
          quarantined_total: quarantinedTotal,
          deleted_total: deletedTotal,
          archived_total: archivedTotal,
          unexplained_difference: Number((sourceTotal - normalizedTotal - quarantinedTotal - deletedTotal - archivedTotal).toFixed(2)),
        };
      }
      reconciliation[entity] = {
        source_count: sourceCount,
        normalized_count: normalizedCount,
        quarantined_count: quarantinedCount,
        deleted_count: deletedCount,
        archived_count: archivedCount,
        population_difference: sourceCount - normalizedCount - quarantinedCount - deletedCount - archivedCount,
        totals_by_currency: currencyTotals,
      };
    }

    // The graph is rebuilt from the current normalized company snapshot after every
    // initial or incremental sync. This keeps unchanged vendor/dimension masters
    // available when a changed Bill references them and preserves immutable versions.
    const graphResult = await persistCurrentQuickBooksOperationalGraph(admin, job.user_id, typedConnection.id);
    reconciliation.operational_graph = {
      entities_upserted: graphResult.entitiesUpserted,
      observations_recorded: graphResult.observationsRecorded,
      relationships_recorded: graphResult.relationshipsRecorded,
      source: "normalized QuickBooks records with immutable source-version provenance",
    };

    const completedAt = new Date().toISOString();
    const cursorAfter = { ...cursorBefore, environment: quickBooksEnvironment(), last_synced_at: completedAt };
    const { error: completeError } = await admin.from("integration_sync_runs").update({
      status: "completed",
      source_counts: sourceCounts,
      normalized_counts: normalizedCounts,
      quarantined_counts: quarantinedCounts,
      reconciliation,
      cursor_after: cursorAfter,
      completed_at: completedAt,
    }).eq("id", syncRun.id).eq("user_id", job.user_id);
    if (completeError) throw new Error("Unable to finalize QuickBooks sync run.");

    const { error: connectionUpdateError } = await admin.from("integration_connections").update({
      last_synced_at: completedAt,
      cursor: cursorAfter,
      last_error: null,
      updated_at: completedAt,
    }).eq("id", typedConnection.id).eq("user_id", job.user_id);
    if (connectionUpdateError) throw new Error("Unable to advance QuickBooks sync cursor.");

    await admin.from("automation_events").insert({
      user_id: job.user_id,
      event_type: "integration.quickbooks.sync_completed",
      payload: { connection_id: typedConnection.id, sync_run_id: syncRun.id, sync_mode: syncMode, source_counts: sourceCounts, quarantined_counts: quarantinedCounts, operational_graph: reconciliation.operational_graph },
    });

    await executeQuickBooksAuditAndReport({
      admin,
      userId: job.user_id,
      connectionId: typedConnection.id,
      syncRunId: syncRun.id,
      realmId,
    });
  } catch (error) {
    await admin.from("integration_sync_runs").update({
      status: "failed",
      error_message: error instanceof Error ? error.message.slice(0, 300) : "QuickBooks sync failed",
      completed_at: new Date().toISOString(),
    }).eq("id", syncRun.id).eq("user_id", job.user_id);
    throw error;
  }
}
