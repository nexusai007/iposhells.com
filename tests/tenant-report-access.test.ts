import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPrivateReportForUser, getOperationalTicketForUser, getFindingForUserAndRun } from "../lib/reports/tenant-access.ts";

function fakeClient(tables: Record<string, Record<string, unknown>[]>) {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const builder = {
        select() { return builder; },
        eq(column: string, value: unknown) { filters.push([column, value]); return builder; },
        async maybeSingle() {
          return { data: (tables[table] || []).find((row) => filters.every(([key, value]) => row[key] === value)) || null, error: null };
        }
      };
      return builder;
    }
  } as unknown as SupabaseClient;
}

test("private report lookup requires the matching user and ready state", async () => {
  const client = fakeClient({ executive_reports: [
    { id: "report-a", user_id: "tenant-a", status: "ready", storage_path: "tenant-a/report-a.pdf" },
    { id: "report-b", user_id: "tenant-b", status: "ready", storage_path: "tenant-b/report-b.pdf" },
    { id: "report-draft", user_id: "tenant-a", status: "pending", storage_path: "tenant-a/draft.pdf" }
  ] });
  assert.equal((await getPrivateReportForUser(client, "report-a", "tenant-a")).data?.storage_path, "tenant-a/report-a.pdf");
  assert.equal((await getPrivateReportForUser(client, "report-a", "tenant-b")).data, null);
  assert.equal((await getPrivateReportForUser(client, "report-draft", "tenant-a")).data, null);
});

test("operational ticket and finding must belong to the same user and audit run", async () => {
  const client = fakeClient({
    operational_tickets: [
      { id: "ticket-a", user_id: "tenant-a", audit_run_id: "run-a", finding_id: "finding-a" },
      { id: "ticket-b", user_id: "tenant-b", audit_run_id: "run-b", finding_id: "finding-b" }
    ],
    audit_findings: [
      { id: "finding-a", user_id: "tenant-a", audit_run_id: "run-a", title: "Finding A" },
      { id: "finding-a", user_id: "tenant-a", audit_run_id: "run-other", title: "Wrong run" },
      { id: "finding-b", user_id: "tenant-b", audit_run_id: "run-b", title: "Finding B" }
    ]
  });
  const ticket = await getOperationalTicketForUser(client, "ticket-a", "tenant-a");
  assert.equal(ticket.data?.finding_id, "finding-a");
  assert.equal((await getOperationalTicketForUser(client, "ticket-a", "tenant-b")).data, null);
  assert.equal((await getFindingForUserAndRun(client, "finding-a", "run-a", "tenant-b")).data, null);
  assert.equal((await getFindingForUserAndRun(client, "finding-a", "run-other", "tenant-a")).data?.title, "Wrong run");
});
