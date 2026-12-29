-- RunAudit Operational Intelligence Graph, Financial Evidence Ledger,
-- Recommendation Accountability, and Improvement Effectiveness foundation.
-- All tables are tenant-scoped, RLS-enabled, and customer read-only.
-- Writes are performed only by trusted server-side service_role code.

CREATE TABLE public.operational_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (length(trim(entity_type)) BETWEEN 1 AND 80),
  provider text NOT NULL CHECK (length(trim(provider)) BETWEEN 1 AND 80),
  external_key text,
  canonical_key text NOT NULL CHECK (length(trim(canonical_key)) BETWEEN 1 AND 300),
  display_label text NOT NULL CHECK (length(trim(display_label)) BETWEEN 1 AND 300),
  lifecycle_status text NOT NULL DEFAULT 'active'
    CHECK (lifecycle_status IN ('active','inactive','superseded','unknown')),
  source_version_id uuid,
  valid_from timestamptz,
  valid_to timestamptz,
  observed_at timestamptz NOT NULL DEFAULT now(),
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT operational_entities_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT operational_entities_canonical_key_unique UNIQUE (user_id, provider, entity_type, canonical_key),
  CONSTRAINT operational_entities_valid_period_check CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from),
  CONSTRAINT operational_entities_source_version_fk FOREIGN KEY (source_version_id, user_id)
    REFERENCES public.integration_source_record_versions (id, user_id)
    ON DELETE SET NULL (source_version_id)
);

CREATE TABLE public.operational_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_entity_id uuid NOT NULL,
  to_entity_id uuid NOT NULL,
  relationship_type text NOT NULL CHECK (length(trim(relationship_type)) BETWEEN 1 AND 100),
  source_version_id uuid,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_to timestamptz,
  observed_at timestamptz NOT NULL DEFAULT now(),
  confidence numeric(5,4) CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT operational_relationships_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT operational_relationships_unique UNIQUE (user_id, from_entity_id, to_entity_id, relationship_type, valid_from),
  CONSTRAINT operational_relationships_not_self CHECK (from_entity_id <> to_entity_id),
  CONSTRAINT operational_relationships_valid_period_check CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT operational_relationships_from_entity_fk FOREIGN KEY (from_entity_id, user_id)
    REFERENCES public.operational_entities (id, user_id) ON DELETE CASCADE,
  CONSTRAINT operational_relationships_to_entity_fk FOREIGN KEY (to_entity_id, user_id)
    REFERENCES public.operational_entities (id, user_id) ON DELETE CASCADE,
  CONSTRAINT operational_relationships_source_version_fk FOREIGN KEY (source_version_id, user_id)
    REFERENCES public.integration_source_record_versions (id, user_id)
    ON DELETE SET NULL (source_version_id)
);

CREATE TABLE public.customer_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  objective_key text NOT NULL CHECK (length(trim(objective_key)) BETWEEN 1 AND 100),
  objective_version integer NOT NULL DEFAULT 1 CHECK (objective_version > 0),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
  description text,
  metric_key text,
  target_value numeric,
  unit text,
  priority smallint NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  hard_constraints jsonb NOT NULL DEFAULT '{}'::jsonb,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','retired')),
  origin text NOT NULL DEFAULT 'customer_stated'
    CHECK (origin IN ('customer_stated','contractual','approved_internal')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_objectives_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT customer_objectives_version_unique UNIQUE (user_id, objective_key, objective_version),
  CONSTRAINT customer_objectives_valid_period_check CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE public.recommendation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'identified','evaluated','presented','accepted','rejected','deferred',
    'not_attempted','implemented','failed','partial','measured','verified',
    'monitored','reopened'
  )),
  actor_type text NOT NULL DEFAULT 'system' CHECK (actor_type IN ('customer','system','analyst','reviewer')),
  actor_ref text,
  event_at timestamptz NOT NULL DEFAULT now(),
  event_version integer NOT NULL DEFAULT 1 CHECK (event_version > 0),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 200),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recommendation_events_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT recommendation_events_idempotency_unique UNIQUE (user_id, recommendation_id, idempotency_key),
  CONSTRAINT recommendation_events_recommendation_tenant_fk FOREIGN KEY (recommendation_id, user_id)
    REFERENCES public.audit_recommendations (id, user_id) ON DELETE CASCADE
);

CREATE TABLE public.recommendation_event_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_event_id uuid NOT NULL,
  source_version_id uuid NOT NULL,
  source_role text NOT NULL CHECK (length(trim(source_role)) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recommendation_event_sources_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT recommendation_event_sources_unique UNIQUE (user_id, recommendation_event_id, source_version_id, source_role),
  CONSTRAINT recommendation_event_sources_event_tenant_fk FOREIGN KEY (recommendation_event_id, user_id)
    REFERENCES public.recommendation_events (id, user_id) ON DELETE CASCADE,
  CONSTRAINT recommendation_event_sources_version_tenant_fk FOREIGN KEY (source_version_id, user_id)
    REFERENCES public.integration_source_record_versions (id, user_id) ON DELETE CASCADE
);

CREATE TABLE public.automation_readiness_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_id uuid NOT NULL,
  objective_id uuid,
  repetition_score smallint NOT NULL CHECK (repetition_score BETWEEN 0 AND 100),
  standardization_score smallint NOT NULL CHECK (standardization_score BETWEEN 0 AND 100),
  data_quality_score smallint NOT NULL CHECK (data_quality_score BETWEEN 0 AND 100),
  risk_score smallint NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  reversibility_score smallint NOT NULL CHECK (reversibility_score BETWEEN 0 AND 100),
  authorization_score smallint NOT NULL CHECK (authorization_score BETWEEN 0 AND 100),
  expected_benefit_score smallint NOT NULL CHECK (expected_benefit_score BETWEEN 0 AND 100),
  authorization_gate_passed boolean NOT NULL DEFAULT false,
  readiness_decision text NOT NULL CHECK (readiness_decision IN (
    'not_ready','human_review','eligible_for_supervised_automation','eligible_for_automation'
  )),
  blockers jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  rubric_version text NOT NULL,
  idempotency_key text NOT NULL,
  assessed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT automation_readiness_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT automation_readiness_idempotency_unique UNIQUE (user_id, idempotency_key),
  CONSTRAINT automation_readiness_authorization_gate_check CHECK (
    readiness_decision NOT IN ('eligible_for_supervised_automation','eligible_for_automation')
    OR authorization_gate_passed
  ),
  CONSTRAINT automation_readiness_entity_tenant_fk FOREIGN KEY (entity_id, user_id)
    REFERENCES public.operational_entities (id, user_id) ON DELETE CASCADE,
  CONSTRAINT automation_readiness_objective_tenant_fk FOREIGN KEY (objective_id, user_id)
    REFERENCES public.customer_objectives (id, user_id) ON DELETE SET NULL (objective_id)
);

CREATE TABLE public.improvement_interventions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_id uuid NOT NULL,
  ticket_id uuid,
  objective_id uuid,
  intervention_type text NOT NULL DEFAULT 'manual'
    CHECK (intervention_type IN ('manual','assisted','automated')),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','in_progress','completed','cancelled')),
  disposition text CHECK (disposition IN (
    'accepted','rejected','deferred','not_attempted','failed','partial','implemented','verified'
  )),
  planned_action text NOT NULL,
  actual_action text,
  approval_required boolean NOT NULL DEFAULT true,
  approved_by_ref text,
  approved_at timestamptz,
  started_at timestamptz,
  implemented_at timestamptz,
  completed_at timestamptz,
  verified_at timestamptz,
  actual_resolution_minutes integer CHECK (actual_resolution_minutes IS NULL OR actual_resolution_minutes >= 0),
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT improvement_interventions_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT improvement_interventions_idempotency_unique UNIQUE (user_id, idempotency_key),
  CONSTRAINT improvement_interventions_recommendation_tenant_fk FOREIGN KEY (recommendation_id, user_id)
    REFERENCES public.audit_recommendations (id, user_id) ON DELETE CASCADE,
  CONSTRAINT improvement_interventions_ticket_tenant_fk FOREIGN KEY (ticket_id, user_id)
    REFERENCES public.operational_tickets (id, user_id) ON DELETE SET NULL (ticket_id),
  CONSTRAINT improvement_interventions_objective_tenant_fk FOREIGN KEY (objective_id, user_id)
    REFERENCES public.customer_objectives (id, user_id) ON DELETE SET NULL (objective_id)
);

CREATE TABLE public.financial_evidence_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  audit_run_id uuid,
  finding_id uuid,
  recommendation_id uuid,
  intervention_id uuid,
  objective_id uuid,
  evidence_kind text NOT NULL CHECK (evidence_kind IN (
    'observed_cost','duplicate_exposure','realized_savings','cost_avoidance',
    'capacity_released','cash_flow_impact','risk_exposure','other'
  )),
  amount_minor_units bigint NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  period_start date NOT NULL,
  period_end date NOT NULL,
  verification_status text NOT NULL CHECK (verification_status IN (
    'observed','calculated','estimated','verified','disputed','reversed'
  )),
  calculation_version text NOT NULL,
  confidence numeric(5,4) CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  methodology jsonb NOT NULL DEFAULT '{}'::jsonb,
  supersedes_entry_id uuid,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT financial_evidence_entries_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT financial_evidence_entries_idempotency_unique UNIQUE (user_id, idempotency_key),
  CONSTRAINT financial_evidence_entries_period_check CHECK (period_end >= period_start),
  CONSTRAINT financial_evidence_entries_audit_tenant_fk FOREIGN KEY (audit_run_id, user_id)
    REFERENCES public.audit_runs (id, user_id) ON DELETE SET NULL (audit_run_id),
  CONSTRAINT financial_evidence_entries_finding_tenant_fk FOREIGN KEY (finding_id, user_id)
    REFERENCES public.audit_findings (id, user_id) ON DELETE SET NULL (finding_id),
  CONSTRAINT financial_evidence_entries_recommendation_tenant_fk FOREIGN KEY (recommendation_id, user_id)
    REFERENCES public.audit_recommendations (id, user_id) ON DELETE SET NULL (recommendation_id),
  CONSTRAINT financial_evidence_entries_intervention_tenant_fk FOREIGN KEY (intervention_id, user_id)
    REFERENCES public.improvement_interventions (id, user_id) ON DELETE SET NULL (intervention_id),
  CONSTRAINT financial_evidence_entries_objective_tenant_fk FOREIGN KEY (objective_id, user_id)
    REFERENCES public.customer_objectives (id, user_id) ON DELETE SET NULL (objective_id),
  CONSTRAINT financial_evidence_entries_supersedes_tenant_fk FOREIGN KEY (supersedes_entry_id, user_id)
    REFERENCES public.financial_evidence_entries (id, user_id) ON DELETE SET NULL (supersedes_entry_id)
);

CREATE TABLE public.improvement_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  intervention_id uuid NOT NULL,
  financial_evidence_entry_id uuid,
  measurement_type text NOT NULL CHECK (measurement_type IN (
    'baseline','implementation','follow_up','recurrence','side_effect'
  )),
  metric_key text NOT NULL CHECK (length(trim(metric_key)) BETWEEN 1 AND 120),
  period_start date NOT NULL,
  period_end date NOT NULL,
  numeric_value numeric NOT NULL,
  unit text NOT NULL CHECK (length(trim(unit)) BETWEEN 1 AND 40),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  sample_size integer CHECK (sample_size IS NULL OR sample_size >= 0),
  confidence_low numeric,
  confidence_high numeric,
  outcome_state text NOT NULL DEFAULT 'inconclusive'
    CHECK (outcome_state IN ('sustained','partially_sustained','reversed','inconclusive','not_applicable')),
  method text NOT NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key text NOT NULL,
  measured_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT improvement_measurements_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT improvement_measurements_idempotency_unique UNIQUE (user_id, idempotency_key),
  CONSTRAINT improvement_measurements_period_check CHECK (period_end >= period_start),
  CONSTRAINT improvement_measurements_confidence_check CHECK (
    confidence_low IS NULL OR confidence_high IS NULL OR confidence_low <= confidence_high
  ),
  CONSTRAINT improvement_measurements_intervention_tenant_fk FOREIGN KEY (intervention_id, user_id)
    REFERENCES public.improvement_interventions (id, user_id) ON DELETE CASCADE,
  CONSTRAINT improvement_measurements_financial_evidence_tenant_fk FOREIGN KEY (financial_evidence_entry_id, user_id)
    REFERENCES public.financial_evidence_entries (id, user_id) ON DELETE SET NULL (financial_evidence_entry_id)
);

CREATE TABLE public.financial_evidence_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  evidence_entry_id uuid NOT NULL,
  source_version_id uuid NOT NULL,
  source_role text NOT NULL CHECK (length(trim(source_role)) BETWEEN 1 AND 80),
  contribution_minor_units bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT financial_evidence_sources_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT financial_evidence_sources_unique UNIQUE (user_id, evidence_entry_id, source_version_id, source_role),
  CONSTRAINT financial_evidence_sources_entry_tenant_fk FOREIGN KEY (evidence_entry_id, user_id)
    REFERENCES public.financial_evidence_entries (id, user_id) ON DELETE CASCADE,
  CONSTRAINT financial_evidence_sources_version_tenant_fk FOREIGN KEY (source_version_id, user_id)
    REFERENCES public.integration_source_record_versions (id, user_id) ON DELETE CASCADE
);

CREATE INDEX operational_entities_user_type_status_idx
  ON public.operational_entities (user_id, entity_type, lifecycle_status);
CREATE INDEX operational_relationships_user_from_idx
  ON public.operational_relationships (user_id, from_entity_id, valid_from DESC);
CREATE INDEX recommendation_events_user_recommendation_time_idx
  ON public.recommendation_events (user_id, recommendation_id, event_at DESC);
CREATE INDEX customer_objectives_user_status_priority_idx
  ON public.customer_objectives (user_id, status, priority);
CREATE INDEX automation_readiness_user_entity_time_idx
  ON public.automation_readiness_assessments (user_id, entity_id, assessed_at DESC);
CREATE INDEX improvement_interventions_user_status_idx
  ON public.improvement_interventions (user_id, status, created_at DESC);
CREATE INDEX improvement_measurements_user_metric_period_idx
  ON public.improvement_measurements (user_id, metric_key, period_start, period_end);
CREATE INDEX financial_evidence_entries_user_period_kind_idx
  ON public.financial_evidence_entries (user_id, period_start, period_end, evidence_kind);
CREATE INDEX financial_evidence_sources_user_entry_idx
  ON public.financial_evidence_sources (user_id, evidence_entry_id);

DO $$
DECLARE
  table_name text;
  new_tables text[] := ARRAY[
    'operational_entities',
    'operational_relationships',
    'customer_objectives',
    'recommendation_events',
    'recommendation_event_sources',
    'automation_readiness_assessments',
    'improvement_interventions',
    'financial_evidence_entries',
    'improvement_measurements',
    'financial_evidence_sources'
  ];
BEGIN
  FOREACH table_name IN ARRAY new_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_select_own ON public.%I FOR SELECT TO authenticated USING (user_id = (select auth.uid()))',
      table_name
    );
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', table_name);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', table_name);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', table_name);
  END LOOP;
END $$;

-- Append-only evidence and history: corrections are represented by new versions/events.
REVOKE UPDATE, DELETE ON TABLE
  public.operational_relationships,
  public.recommendation_events,
  public.recommendation_event_sources,
  public.automation_readiness_assessments,
  public.improvement_measurements,
  public.financial_evidence_entries,
  public.financial_evidence_sources
FROM service_role;
