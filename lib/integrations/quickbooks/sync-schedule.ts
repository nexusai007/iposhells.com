export type QuickBooksRecoveryJobType = "quickbooks_initial_sync" | "quickbooks_incremental_sync";

export function dailyQuickBooksRecoveryJob(
  lastSyncedAt: string | null,
  now: Date = new Date(),
): { jobType: QuickBooksRecoveryJobType; idempotencyKey: string; trigger: string } {
  const day = now.toISOString().slice(0, 10);
  if (!lastSyncedAt) {
    return {
      jobType: "quickbooks_initial_sync",
      idempotencyKey: `qbo-initial-recovery-${day}`,
      trigger: "daily_initial_sync_recovery",
    };
  }
  return {
    jobType: "quickbooks_incremental_sync",
    idempotencyKey: `qbo-daily-cdc-${day}`,
    trigger: "daily_cdc_reconciliation",
  };
}
