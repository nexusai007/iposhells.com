import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadQuickBooksAuditRecords } from "../lib/integrations/quickbooks/audit.ts";

function fakeAdmin(pages: Map<number, unknown[]>) {
  const offsets: number[] = [];
  const admin = {
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        range: async (start: number) => {
          offsets.push(start);
          return { data: pages.get(start) || [], error: null };
        },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          const rows = [...pages.values()].flat() as Array<Record<string, unknown>>;
          const data = table === "integration_source_record_versions"
            ? rows.map((row) => ({
                id: `version-${row.id}`,
                entity_type: row.entity_type,
                source_record_id: row.source_record_id,
                source_fingerprint: row.source_fingerprint,
                created_at: "2026-12-01T00:00:00.000Z",
              }))
            : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  return { admin, offsets };
}

describe("QuickBooks analysis record pagination", () => {
  it("reads every page instead of silently stopping at a database row limit", async () => {
    const makeRecord = (index: number) => ({
      id: `record-${index}`,
      entity_type: "Bill",
      source_record_id: `QB-${index}`,
      source_fingerprint: `fingerprint-${index}`,
    });
    const firstPage = Array.from({ length: 1000 }, (_, index) => makeRecord(index));
    const secondPage = [makeRecord(1000), makeRecord(1001)];
    const { admin, offsets } = fakeAdmin(new Map([[0, firstPage], [1000, secondPage]]));
    const records = await loadQuickBooksAuditRecords(admin, "tenant-1", "connection-1");
    assert.equal(records.length, 1002);
    assert.equal(records[0].source_version_id, "version-record-0");
    assert.deepEqual(offsets, [0, 1000]);
  });

  it("fails closed when the source-record query fails", async () => {
    const admin = {
      from: () => {
        const builder = {
          select: () => builder,
          eq: () => builder,
          in: () => builder,
          range: async () => ({ data: null, error: new Error("database unavailable") }),
        };
        return builder;
      },
    } as unknown as SupabaseClient;
    await assert.rejects(
      loadQuickBooksAuditRecords(admin, "tenant-1", "connection-1"),
      /Unable to load normalized QuickBooks records/,
    );
  });
});
