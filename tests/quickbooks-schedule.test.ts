import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dailyQuickBooksRecoveryJob } from "../lib/integrations/quickbooks/sync-schedule.ts";

describe("QuickBooks daily recovery scheduling", () => {
  const date = new Date("2026-12-07T09:00:00.000Z");

  it("recovers a missed initial sync when a connected account has never synced", () => {
    assert.deepEqual(dailyQuickBooksRecoveryJob(null, date), {
      jobType: "quickbooks_initial_sync",
      idempotencyKey: "qbo-initial-recovery-2026-12-07",
      trigger: "daily_initial_sync_recovery",
    });
  });

  it("queues daily CDC reconciliation after the first successful sync", () => {
    assert.deepEqual(dailyQuickBooksRecoveryJob("2026-12-06T09:00:00.000Z", date), {
      jobType: "quickbooks_incremental_sync",
      idempotencyKey: "qbo-daily-cdc-2026-12-07",
      trigger: "daily_cdc_reconciliation",
    });
  });
});
