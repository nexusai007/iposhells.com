import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeQuickBooksAuditAndReport } from "../lib/integrations/quickbooks/audit.ts";

type Options = {
  existingRun?: { id: string } | null;
  syncRunError?: Error | null;
  records?: unknown[];
  findingInsertError?: Error | null;
  uploadError?: Error | null;
};

function fakeAdmin(options: Options = {}) {
  const calls: Array<{ table: string; action: string; payload?: unknown; bucket?: string; path?: string }> = [];
  const syncRun = {
    source_counts: { Bill: 0, Purchase: 0, Invoice: 0 },
    normalized_counts: { Bill: 0, Purchase: 0, Invoice: 0 },
    quarantined_counts: {},
    reconciliation: { balanced: true },
    started_at: "2026-12-08T00:00:00.000Z",
    completed_at: "2026-12-08T00:01:00.000Z",
  };

  const admin = {
    from(table: string) {
      let action = "select";
      let payload: unknown;
      const builder: Record<string, unknown> & { then?: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown> } = {
        select() { return builder; },
        eq() { return builder; },
        in() { return builder; },
        range: async () => ({ data: options.records ?? [], error: null }),
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          if (table === "operational_entities" && action === "upsert") {
            const rows = Array.isArray(payload) ? payload as Array<Record<string, unknown>> : [];
            const data = rows.map((row, index) => ({
              id: `graph-entity-${index}`,
              entity_type: row.entity_type,
              canonical_key: row.canonical_key,
            }));
            return Promise.resolve({ data, error: null }).then(resolve, reject);
          }
          if (table === "integration_source_record_versions") {
            const rows = options.records ?? [];
            const data = rows.map((rowValue) => {
              const row = rowValue as Record<string, unknown>;
              return {
                id: `version-${row.id}`,
                entity_type: row.entity_type,
                source_record_id: row.source_record_id,
                source_fingerprint: row.source_fingerprint,
                created_at: "2026-12-01T00:00:00.000Z",
              };
            });
            return Promise.resolve({ data, error: null }).then(resolve, reject);
          }
          const error = table === "audit_findings" && action === "insert"
            ? options.findingInsertError ?? null
            : null;
          return Promise.resolve({ data: null, error }).then(resolve, reject);
        },
        maybeSingle: async () => {
          if (table === "audit_runs") return { data: options.existingRun ?? null, error: null };
          if (table === "executive_reports") return { data: null, error: null };
          return { data: null, error: null };
        },
        single: async () => {
          if (table === "integration_sync_runs") {
            return { data: syncRun, error: options.syncRunError ?? null };
          }
          if (table === "audit_runs" && action === "insert") {
            calls.push({ table, action, payload });
            return { data: { id: "audit-run-created" }, error: null };
          }
          return { data: null, error: null };
        },
        insert(value: unknown) { action = "insert"; payload = value; calls.push({ table, action, payload }); return builder; },
        update(value: unknown) { action = "update"; payload = value; calls.push({ table, action, payload }); return builder; },
        delete() { action = "delete"; calls.push({ table, action }); return builder; },
        upsert(value: unknown) { action = "upsert"; payload = value; calls.push({ table, action, payload }); return builder; },
      };
      return builder;
    },
    storage: {
      from(bucket: string) {
        return {
          upload: async (path: string) => {
            calls.push({ table: "storage", action: "upload", bucket, path });
            return { error: options.uploadError ?? null };
          },
        };
      },
    },
  } as unknown as SupabaseClient;
  return { admin, calls };
}

describe("QuickBooks audit and executive report orchestration", () => {
  it("creates a completed audit and private PDF report for an empty reconciled sync", async () => {
    const { admin, calls } = fakeAdmin();
    const result = await executeQuickBooksAuditAndReport({
      admin,
      userId: "tenant-1",
      connectionId: "connection-1",
      syncRunId: "sync-run-1",
      realmId: "realm-1",
    });

    assert.deepEqual(result, {
      auditRunId: "audit-run-created",
      reportId: "sync-run-1",
      findingsCount: 0,
      sourceRecordsReviewed: 0,
    });
    assert.ok(calls.some((call) => call.table === "audit_runs" && call.action === "insert"));
    assert.ok(calls.some((call) => call.table === "audit_runs" && call.action === "update"));
    assert.ok(calls.some((call) => call.table === "storage" && call.action === "upload" && call.bucket === "executive-reports"));
    assert.ok(calls.some((call) => call.table === "executive_reports" && call.action === "upsert"));
    assert.ok(calls.some((call) => call.table === "automation_events" && call.action === "insert"));
  });

  it("resumes an existing audit run and clears old findings before replacement", async () => {
    const { admin, calls } = fakeAdmin({ existingRun: { id: "audit-run-existing" } });
    const result = await executeQuickBooksAuditAndReport({
      admin,
      userId: "tenant-1",
      connectionId: "connection-1",
      syncRunId: "sync-run-2",
      realmId: "realm-2",
    });

    assert.equal(result.auditRunId, "audit-run-existing");
    assert.ok(calls.some((call) => call.table === "audit_runs" && call.action === "update"));
    assert.ok(calls.some((call) => call.table === "audit_findings" && call.action === "delete"));
    assert.ok(calls.some((call) => call.table === "audit_recommendations" && call.action === "delete"));
  });


  it("persists duplicate-document and overdue-invoice findings with recommendations", async () => {
    const base = {
      connection_id: "connection-1",
      sync_run_id: "sync-run-3",
      source_metadata: {},
    };
    const records = [
      { ...base, id: "bill-1", entity_type: "Bill", source_record_id: "bill-1", source_fingerprint: "fp-1",
        normalized_data: { vendor_ref: "vendor-1", document_number: "INV-44", total_amount: 250, currency: "USD",
          transaction_date: "2026-10-01T00:00:00.000Z", due_date: "2000-01-01T00:00:00.000Z", balance: 100 } },
      { ...base, id: "bill-2", entity_type: "Bill", source_record_id: "bill-2", source_fingerprint: "fp-2",
        normalized_data: { vendor_ref: "vendor-1", document_number: "inv-44", total_amount: 250, currency: "USD",
          transaction_date: "2026-10-02T00:00:00.000Z", due_date: "2000-01-01T00:00:00.000Z", balance: 0 } },
      { ...base, id: "invoice-1", entity_type: "Invoice", source_record_id: "invoice-1", source_fingerprint: "fp-3",
        normalized_data: { due_date: "2000-01-01", balance: 100, currency: "USD" } },
    ];
    const { admin, calls } = fakeAdmin({ records });
    const result = await executeQuickBooksAuditAndReport({
      admin, userId: "tenant-1", connectionId: "connection-1", syncRunId: "sync-run-3", realmId: "realm-3",
    });
    assert.equal(result.findingsCount, 3);
    const findings = calls.find((call) => call.table === "audit_findings" && call.action === "insert");
    const recommendations = calls.find((call) => call.table === "audit_recommendations" && call.action === "insert");
    assert.equal((findings?.payload as unknown[]).length, 3);
    assert.equal((recommendations?.payload as unknown[]).length, 3);
    const persistedFindings = findings?.payload as Array<Record<string, unknown>>;
    const apFinding = persistedFindings.find((finding) => finding.category === "accounts_payable_overdue_payment");
    assert.ok(apFinding, "the normalized QuickBooks Bill balance should feed the AP overdue control");
    const evidence = apFinding.evidence as { source_refs?: Array<{ source_version_id?: string }> };
    assert.equal(evidence.source_refs?.[0]?.source_version_id, "version-bill-1");
  });

  it("marks the audit failed when the executive PDF cannot be stored", async () => {
    const { admin, calls } = fakeAdmin({ uploadError: new Error("storage unavailable") });
    await assert.rejects(
      executeQuickBooksAuditAndReport({
        admin, userId: "tenant-1", connectionId: "connection-1", syncRunId: "sync-run-4", realmId: "realm-4",
      }),
      /Unable to store the executive PDF report/,
    );
    assert.ok(calls.some((call) =>
      call.table === "audit_runs" &&
      call.action === "update" &&
      (call.payload as { status?: string }).status === "failed"
    ));
  });

  it("fails closed when the sync reconciliation record is unavailable", async () => {
    const { admin } = fakeAdmin({ syncRunError: new Error("missing sync run") });
    await assert.rejects(
      executeQuickBooksAuditAndReport({
        admin,
        userId: "tenant-1",
        connectionId: "connection-1",
        syncRunId: "missing-sync",
        realmId: "realm-3",
      }),
      /Unable to load the reconciliation record/,
    );
  });
});
