-- Reconcile production-only security and foreign-key tuning into the versioned migration history.
-- All statements are idempotent; this migration does not modify customer rows.

ALTER TABLE public.subscriptions
  ALTER COLUMN status SET DEFAULT 'incomplete';

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.subscriptions FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.subscriptions FROM authenticated;
GRANT SELECT ON TABLE public.subscriptions TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.subscriptions TO service_role;

DROP POLICY IF EXISTS "Users can read their own subscription" ON public.subscriptions;
CREATE POLICY "Users can read their own subscription"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

ALTER TABLE public.stripe_risk_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Customers read their own billing risk notices" ON public.stripe_risk_events;
CREATE POLICY "Customers read their own billing risk notices"
  ON public.stripe_risk_events
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE INDEX IF NOT EXISTS audit_findings_user_id_fk_idx
  ON public.audit_findings(user_id);
CREATE INDEX IF NOT EXISTS audit_recommendations_audit_run_id_fk_idx
  ON public.audit_recommendations(audit_run_id);
CREATE INDEX IF NOT EXISTS audit_runs_data_asset_id_fk_idx
  ON public.audit_runs(data_asset_id);
CREATE INDEX IF NOT EXISTS automation_outbox_user_id_fk_idx
  ON public.automation_outbox(user_id);
CREATE INDEX IF NOT EXISTS executive_reports_audit_run_id_fk_idx
  ON public.executive_reports(audit_run_id);
CREATE INDEX IF NOT EXISTS executive_reports_connection_id_fk_idx
  ON public.executive_reports(connection_id);
CREATE INDEX IF NOT EXISTS integration_oauth_states_user_id_fk_idx
  ON public.integration_oauth_states(user_id);
CREATE INDEX IF NOT EXISTS integration_source_record_versions_user_id_fk_idx
  ON public.integration_source_record_versions(user_id);
CREATE INDEX IF NOT EXISTS integration_source_record_versions_connection_user_fk_idx
  ON public.integration_source_record_versions(connection_id, user_id);
CREATE INDEX IF NOT EXISTS integration_source_records_connection_user_fk_idx
  ON public.integration_source_records(connection_id, user_id);
CREATE INDEX IF NOT EXISTS integration_sync_jobs_connection_user_fk_idx
  ON public.integration_sync_jobs(connection_id, user_id);
CREATE INDEX IF NOT EXISTS integration_sync_jobs_user_id_fk_idx
  ON public.integration_sync_jobs(user_id);
CREATE INDEX IF NOT EXISTS integration_sync_runs_connection_user_fk_idx
  ON public.integration_sync_runs(connection_id, user_id);
CREATE INDEX IF NOT EXISTS integration_sync_runs_user_id_fk_idx
  ON public.integration_sync_runs(user_id);
