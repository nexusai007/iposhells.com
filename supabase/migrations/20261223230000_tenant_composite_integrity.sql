-- RunAudit additive tenant-integrity hardening.
-- Adds composite tenant keys and tenant-aware foreign keys. Existing rows were
-- audited for cross-tenant mismatches before this migration; all checks returned zero.

ALTER TABLE public.audit_runs
  ADD CONSTRAINT audit_runs_id_user_unique UNIQUE (id, user_id);
ALTER TABLE public.audit_findings
  ADD CONSTRAINT audit_findings_id_user_unique UNIQUE (id, user_id),
  ADD CONSTRAINT audit_findings_id_run_user_unique UNIQUE (id, audit_run_id, user_id);
ALTER TABLE public.audit_recommendations
  ADD CONSTRAINT audit_recommendations_id_user_unique UNIQUE (id, user_id);
ALTER TABLE public.customer_data_assets
  ADD CONSTRAINT customer_data_assets_id_user_unique UNIQUE (id, user_id);
ALTER TABLE public.integration_sync_jobs
  ADD CONSTRAINT integration_sync_jobs_id_user_unique UNIQUE (id, user_id);
ALTER TABLE public.integration_sync_runs
  ADD CONSTRAINT integration_sync_runs_id_user_unique UNIQUE (id, user_id),
  ADD CONSTRAINT integration_sync_runs_id_connection_user_unique UNIQUE (id, connection_id, user_id);
ALTER TABLE public.integration_source_record_versions
  ADD CONSTRAINT integration_source_versions_id_user_unique UNIQUE (id, user_id);
ALTER TABLE public.executive_reports
  ADD CONSTRAINT executive_reports_id_user_unique UNIQUE (id, user_id);

ALTER TABLE public.audit_findings
  ADD CONSTRAINT audit_findings_run_tenant_fk
  FOREIGN KEY (audit_run_id, user_id)
  REFERENCES public.audit_runs (id, user_id) ON DELETE CASCADE NOT VALID;
ALTER TABLE public.audit_recommendations
  ADD CONSTRAINT audit_recommendations_run_tenant_fk
  FOREIGN KEY (audit_run_id, user_id)
  REFERENCES public.audit_runs (id, user_id) ON DELETE CASCADE NOT VALID;
ALTER TABLE public.operational_tickets
  ADD CONSTRAINT operational_tickets_run_tenant_fk
  FOREIGN KEY (audit_run_id, user_id)
  REFERENCES public.audit_runs (id, user_id) ON DELETE CASCADE NOT VALID,
  ADD CONSTRAINT operational_tickets_finding_run_tenant_fk
  FOREIGN KEY (finding_id, audit_run_id, user_id)
  REFERENCES public.audit_findings (id, audit_run_id, user_id) ON DELETE CASCADE NOT VALID;
ALTER TABLE public.audit_runs
  ADD CONSTRAINT audit_runs_asset_tenant_fk
  FOREIGN KEY (data_asset_id, user_id)
  REFERENCES public.customer_data_assets (id, user_id)
  ON DELETE SET NULL (data_asset_id) NOT VALID,
  ADD CONSTRAINT audit_runs_sync_tenant_fk
  FOREIGN KEY (integration_sync_run_id, user_id)
  REFERENCES public.integration_sync_runs (id, user_id)
  ON DELETE SET NULL (integration_sync_run_id) NOT VALID;
ALTER TABLE public.integration_sync_runs
  ADD CONSTRAINT integration_sync_runs_job_tenant_fk
  FOREIGN KEY (job_id, user_id)
  REFERENCES public.integration_sync_jobs (id, user_id)
  ON DELETE SET NULL (job_id) NOT VALID;
ALTER TABLE public.integration_source_records
  ADD CONSTRAINT integration_source_records_sync_connection_tenant_fk
  FOREIGN KEY (sync_run_id, connection_id, user_id)
  REFERENCES public.integration_sync_runs (id, connection_id, user_id)
  ON DELETE CASCADE NOT VALID;
ALTER TABLE public.integration_source_record_versions
  ADD CONSTRAINT integration_source_versions_sync_connection_tenant_fk
  FOREIGN KEY (sync_run_id, connection_id, user_id)
  REFERENCES public.integration_sync_runs (id, connection_id, user_id)
  ON DELETE CASCADE NOT VALID;
ALTER TABLE public.executive_reports
  ADD CONSTRAINT executive_reports_audit_tenant_fk
  FOREIGN KEY (audit_run_id, user_id)
  REFERENCES public.audit_runs (id, user_id) ON DELETE CASCADE NOT VALID,
  ADD CONSTRAINT executive_reports_connection_tenant_fk
  FOREIGN KEY (connection_id, user_id)
  REFERENCES public.integration_connections (id, user_id) ON DELETE CASCADE NOT VALID,
  ADD CONSTRAINT executive_reports_sync_connection_tenant_fk
  FOREIGN KEY (sync_run_id, connection_id, user_id)
  REFERENCES public.integration_sync_runs (id, connection_id, user_id)
  ON DELETE CASCADE NOT VALID;

ALTER TABLE public.audit_findings VALIDATE CONSTRAINT audit_findings_run_tenant_fk;
ALTER TABLE public.audit_recommendations VALIDATE CONSTRAINT audit_recommendations_run_tenant_fk;
ALTER TABLE public.operational_tickets VALIDATE CONSTRAINT operational_tickets_run_tenant_fk;
ALTER TABLE public.operational_tickets VALIDATE CONSTRAINT operational_tickets_finding_run_tenant_fk;
ALTER TABLE public.audit_runs VALIDATE CONSTRAINT audit_runs_asset_tenant_fk;
ALTER TABLE public.audit_runs VALIDATE CONSTRAINT audit_runs_sync_tenant_fk;
ALTER TABLE public.integration_sync_runs VALIDATE CONSTRAINT integration_sync_runs_job_tenant_fk;
ALTER TABLE public.integration_source_records VALIDATE CONSTRAINT integration_source_records_sync_connection_tenant_fk;
ALTER TABLE public.integration_source_record_versions VALIDATE CONSTRAINT integration_source_versions_sync_connection_tenant_fk;
ALTER TABLE public.executive_reports VALIDATE CONSTRAINT executive_reports_audit_tenant_fk;
ALTER TABLE public.executive_reports VALIDATE CONSTRAINT executive_reports_connection_tenant_fk;
ALTER TABLE public.executive_reports VALIDATE CONSTRAINT executive_reports_sync_connection_tenant_fk;
