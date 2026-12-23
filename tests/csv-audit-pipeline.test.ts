import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeCsvAudit } from "../lib/execute-csv-audit.ts";

type Options = {
  reportInsertError?: Error | null;
  reportUploadError?: Error | null;
};

function fakeAdmin(options: Options = {}) {
  const calls: Array<{ table: string; action: string; payload?: unknown; bucket?: string; path?: string; body?: Buffer }> = [];
  const admin = {
    from(table: string) {
      let action = "select";
      let payload: unknown;
      const builder: Record<string, any> = {
        select() { return builder; },
        eq() { return builder; },
        insert(value: unknown) {
          action = "insert";
          payload = value;
          calls.push({ table, action, payload });
          return builder;
        },
        update(value: unknown) {
          action = "update";
          payload = value;
          calls.push({ table, action, payload });
          return builder;
        },
        delete() {
          action = "delete";
          calls.push({ table, action });
          return builder;
        },
        single: async () => {
          if (table === "audit_runs" && action === "insert") {
            return { data: { id: "audit-run-1" }, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          const error = table === "executive_reports" && action === "insert"
            ? options.reportInsertError ?? null
            : null;
          return Promise.resolve({ data: null, error }).then(resolve, reject);
        },
      };
      return builder;
    },
    storage: {
      from(bucket: string) {
        return {
          upload: async (path: string, body: Buffer, fileOptions: { contentType: string; upsert: boolean }) => {
            calls.push({ table: "storage", action: "upload", bucket, path, body });
            assert.equal(fileOptions.contentType, "application/pdf");
            assert.equal(fileOptions.upsert, false);
            return { error: options.reportUploadError ?? null };
          },
          remove: async (paths: string[]) => {
            calls.push({ table: "storage", action: "remove", bucket, path: paths[0] });
            return { error: null };
          },
        };
      },
    },
  } as unknown as SupabaseClient;
  return { admin, calls };
}

const syntheticCsv = await readFile(new URL("./fixtures/runaudit-synthetic-operations.csv", import.meta.url), "utf8");

const sampleCsv = [
  "id,status,owner",
  "1,open,A",
  "2,failed,",
  "2,failed,",
].join("\n");

describe("CSV audit persistence and private PDF delivery pipeline", () => {
  it("persists findings, creates a ready PDF report, and completes the audit run", async () => {
    const { admin, calls } = fakeAdmin();
    const result = await executeCsvAudit({
      admin,
      userId: "tenant-1",
      assetId: "asset-1",
      csvText: sampleCsv,
    });

    assert.equal(result.auditRunId, "audit-run-1");
    assert.equal(result.rowCount, 3);
    assert.ok(result.findingsCount >= 2);

    const upload = calls.find((call) => call.table === "storage" && call.action === "upload");
    assert.equal(upload?.bucket, "executive-reports");
    assert.ok(upload?.path?.startsWith("tenant-1/"));
    assert.ok(upload?.body?.toString("ascii").startsWith("%PDF-1.4"));

    const report = calls.find((call) => call.table === "executive_reports" && call.action === "insert");
    assert.equal((report?.payload as { status?: string }).status, "ready");
    assert.equal((report?.payload as { user_id?: string }).user_id, "tenant-1");

    const completedRun = calls.find((call) =>
      call.table === "audit_runs" &&
      call.action === "update" &&
      (call.payload as { status?: string }).status === "completed"
    );
    assert.ok(completedRun);

    const activity = calls.find((call) => call.table === "automation_events" && call.action === "insert");
    assert.equal((activity?.payload as { event_type?: string }).event_type, "executive_report.ready");
    assert.equal((activity?.payload as { user_id?: string }).user_id, "tenant-1");
    assert.equal(calls.some((call) => call.table === "automation_outbox" && call.action === "insert"), false);
  });

  it("runs the checked-in synthetic CSV through persistence and private PDF storage", async () => {
    const { admin, calls } = fakeAdmin();
    const result = await executeCsvAudit({
      admin,
      userId: "synthetic-tenant",
      assetId: "synthetic-asset",
      csvText: syntheticCsv,
    });

    assert.equal(result.rowCount, 6);
    assert.ok(result.findingsCount >= 3);
    assert.ok(calls.some((call) => call.table === "storage" && call.action === "upload" &&
      call.bucket === "executive-reports" && call.body?.toString("ascii").startsWith("%PDF-1.4")));
    assert.ok(calls.some((call) => call.table === "executive_reports" && call.action === "insert"));
    assert.ok(calls.some((call) => call.table === "automation_events" && call.action === "insert" &&
      (call.payload as { event_type?: string }).event_type === "executive_report.ready"));
    assert.equal(calls.some((call) => call.table === "automation_outbox" && call.action === "insert"), false);
  });

  it("marks the audit failed and rolls back findings when private PDF storage fails", async () => {
    const { admin, calls } = fakeAdmin({ reportUploadError: new Error("storage unavailable") });
    await assert.rejects(
      executeCsvAudit({
        admin,
        userId: "tenant-1",
        assetId: "asset-2",
        csvText: sampleCsv,
      }),
      /Unable to store the executive PDF report/,
    );

    assert.ok(calls.some((call) => call.table === "audit_findings" && call.action === "delete"));
    assert.ok(calls.some((call) => call.table === "audit_recommendations" && call.action === "delete"));
    assert.ok(calls.some((call) =>
      call.table === "audit_runs" &&
      call.action === "update" &&
      (call.payload as { status?: string }).status === "failed"
    ));
  });

  it("removes an uploaded PDF if report registration fails", async () => {
    const { admin, calls } = fakeAdmin({ reportInsertError: new Error("report insert failed") });
    await assert.rejects(
      executeCsvAudit({
        admin,
        userId: "tenant-1",
        assetId: "asset-3",
        csvText: sampleCsv,
      }),
      /Unable to register the executive PDF report/,
    );

    assert.ok(calls.some((call) => call.table === "storage" && call.action === "upload"));
    assert.ok(calls.some((call) => call.table === "storage" && call.action === "remove"));
    assert.ok(calls.some((call) => call.table === "audit_runs" && call.action === "update" &&
      (call.payload as { status?: string }).status === "failed"));
  });
});
