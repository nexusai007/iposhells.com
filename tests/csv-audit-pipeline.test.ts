import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeCsvAudit } from "../lib/execute-csv-audit.ts";

type Options = {
  reportInsertError?: Error | null;
  reportUploadError?: Error | null;
  laborBaseline?: Record<string, unknown> | null;
};

function extractPdfText(pdf: Buffer) {
  const source = pdf.toString("ascii");
  return [...source.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
    .map((match) => match[1].replace(/\\([\\()])/g, "$1"))
    .join(" ")
    .replace(/\s+/g, " ");
}

function fakeAdmin(options: Options = {}) {
  const calls: Array<{ table: string; action: string; payload?: unknown; bucket?: string; path?: string; body?: Buffer }> = [];
  const admin = {
    from(table: string) {
      let action = "select";
      let payload: unknown;
      const builder: Record<string, any> = {
        select() { return builder; },
        eq() { return builder; },
        neq() { return builder; },
        in() { return builder; },
        order() { return builder; },
        limit() { return builder; },
        maybeSingle: async () => ({ data: table === "customer_labor_baselines" ? options.laborBaseline ?? null : null, error: null }),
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

const sampleCsv = [
  "id,status,owner",
  "1,open,A",
  "2,failed,",
  "2,failed,",
].join("\n");

describe("CSV audit persistence and private PDF delivery pipeline", () => {
  it("persists findings, creates a ready PDF report, and completes the audit run", async () => {
    const { admin, calls } = fakeAdmin({ laborBaseline: { id: "baseline-1", version: 1, loaded_hourly_rate: "45.0000", average_review_minutes: "15.00", eligible_review_percent: "100.00", potential_avoidable_percent: "50.00", currency: "CAD", baseline_source: "Approved time study", measurement_period_start: "2026-01-01", measurement_period_end: "2026-01-31", approval_status: "approved", approved_at: "2026-02-01T00:00:00Z" } });
    const result = await executeCsvAudit({
      admin,
      userId: "tenant-1",
      assetId: "asset-1",
      csvText: sampleCsv,
      policies: { missingValuePercent: 5, duplicatePercent: 0, statusExceptionPercent: 5, staleRecordPercent: 20, staleDays: 90, laborCostPerHour: 45, minutesPerException: 15, laborCostCurrency: "CAD" },
    });

    assert.equal(result.auditRunId, "audit-run-1");
    assert.equal(result.rowCount, 3);
    assert.equal(result.summary.manualReviewRows, 2);
    assert.equal(result.summary.manualReviewPercent, 66.7);
    assert.ok(result.findingsCount >= 2);

    const upload = calls.find((call) => call.table === "storage" && call.action === "upload");
    assert.equal(upload?.bucket, "executive-reports");
    assert.ok(upload?.path?.startsWith("tenant-1/"));
    assert.ok(upload?.body?.toString("ascii").startsWith("%PDF-1.4"));
    const pdfSource = upload?.body?.toString("ascii") || "";
    const pdfText = upload?.body ? extractPdfText(upload.body) : "";
    assert.match(pdfText, /EXECUTIVE DECISION BRIEF/i);
    assert.match(pdfText, /Unique Records Flagged for Review/);
    assert.match(pdfText, /2/);
    assert.match(pdfText, /66\.7%/);
    assert.match(pdfText, /OPERATIONAL FINDINGS BY CATEGORY/);
    assert.match(pdfText, /operational exceptions/i);
    assert.match(pdfText, /EXECUTIVE ACTION PLAN/);
    assert.match(pdfText, /METRIC EVIDENCE REGISTER/);
    assert.match(pdfText, /Estimated review workload: 2 eligible records.*0\.50 hours/);
    assert.match(pdfText, /22.50/);
    assert.match(pdfText, /Potential avoidable effort: 0.25 hours/);
    assert.match(pdfText, /11.25/);
    assert.match(pdfText, /Baseline version 1 approved/);
    assert.match(pdfText, /POTENTIAL LABOR OPPORTUNITY/);
    assert.match(pdfText, /PRIORITIZ(?:E|ED) - approval not recorded/);
    assert.match(pdfText, /Open the authenticated customer workspace/);
    assert.doesNotMatch(pdfText, /Profile summary:|[{}]|PASS\?|REVIEW\?|\.\.\.|\?/);
    assert.ok((pdfSource.match(/\/Type \/Page\b/g) || []).length >= 3);

    const report = calls.find((call) => call.table === "executive_reports" && call.action === "insert");
    assert.equal((report?.payload as { status?: string }).status, "ready");
    assert.equal((report?.payload as { user_id?: string }).user_id, "tenant-1");

    const completedRun = calls.find((call) =>
      call.table === "audit_runs" &&
      call.action === "update" &&
      (call.payload as { status?: string }).status === "completed"
    );
    assert.ok(completedRun);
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
  it("can roll back to the legacy PDF renderer using the release feature flag", async () => {
    const previous = process.env.ENABLE_RUNAUDIT_6_REPORT;
    process.env.ENABLE_RUNAUDIT_6_REPORT = "false";
    try {
      const { admin, calls } = fakeAdmin();
      await executeCsvAudit({
        admin,
        userId: "tenant-rollback",
        assetId: "asset-rollback",
        csvText: sampleCsv,
      });
      const upload = calls.find((call) => call.table === "storage" && call.action === "upload");
      const pdfText = upload?.body ? extractPdfText(upload.body) : "";
      assert.match(pdfText, /Rollback Mode/);
      assert.doesNotMatch(pdfText, /Executive Decision Brief/);
      const report = calls.find((call) => call.table === "executive_reports" && call.action === "insert");
      const payload = report?.payload as { metadata?: { report_version?: string; pdf_renderer?: string } };
      assert.equal(payload.metadata?.report_version, "5.0-rollback");
      assert.equal(payload.metadata?.pdf_renderer, "legacy-rollback");
    } finally {
      if (previous === undefined) delete process.env.ENABLE_RUNAUDIT_6_REPORT;
      else process.env.ENABLE_RUNAUDIT_6_REPORT = previous;
    }
  });

});
