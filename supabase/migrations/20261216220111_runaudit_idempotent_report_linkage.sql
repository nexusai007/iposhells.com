-- Idempotent sync-run, audit-run and executive-report linkage.
alter table public.integration_sync_runs
  add constraint integration_sync_runs_job_id_unique unique(job_id);

alter table public.audit_runs
  add column if not exists integration_sync_run_id uuid
  references public.integration_sync_runs(id) on delete set null;
alter table public.audit_runs
  add constraint audit_runs_integration_sync_run_unique unique(integration_sync_run_id);

alter table public.executive_reports
  add constraint executive_reports_sync_run_unique unique(sync_run_id);
