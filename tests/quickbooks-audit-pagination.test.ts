import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadQuickBooksAuditRecords } from "../lib/integrations/quickbooks/audit.ts";

function fakeAdmin(pages: Map<number, unknown[]>) {
  const offsets: number[] = [];
  const admin = {
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        range: async (start: number) => {
          offsets.push(start);
          return { data: pages.get(start) || [], error: null };
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  return { admin, offsets };
}

describe("QuickBooks analysis record pagination", () => {
  it("reads every page instead of silently stopping at a database row limit", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({ id: `record-${index}` }));
    const secondPage = [{ id: "record-1000" }, { id: "record-1001" }];
    const { admin, offsets } = fakeAdmin(new Map([[0, firstPage], [1000, secondPage]]));
    const records = await loadQuickBooksAuditRecords(admin, "tenant-1", "connection-1");
    assert.equal(records.length, 1002);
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
