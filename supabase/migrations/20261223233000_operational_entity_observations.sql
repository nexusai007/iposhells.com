-- Preserve immutable, tenant-scoped observations for canonical operational entities.
CREATE TABLE public.operational_entity_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_id uuid NOT NULL,
  source_version_id uuid NOT NULL,
  observation_type text NOT NULL CHECK (length(trim(observation_type)) BETWEEN 1 AND 100),
  lifecycle_status text NOT NULL DEFAULT 'active'
    CHECK (lifecycle_status IN ('active','inactive','superseded','unknown')),
  observed_at timestamptz NOT NULL,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT operational_entity_observations_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT operational_entity_observations_unique UNIQUE (user_id, entity_id, source_version_id),
  CONSTRAINT operational_entity_observations_entity_tenant_fk FOREIGN KEY (entity_id, user_id)
    REFERENCES public.operational_entities (id, user_id) ON DELETE CASCADE,
  CONSTRAINT operational_entity_observations_version_tenant_fk FOREIGN KEY (source_version_id, user_id)
    REFERENCES public.integration_source_record_versions (id, user_id) ON DELETE CASCADE
);

CREATE INDEX operational_entity_observations_entity_tenant_fk_idx
  ON public.operational_entity_observations (entity_id, user_id);
CREATE INDEX operational_entity_observations_version_tenant_fk_idx
  ON public.operational_entity_observations (source_version_id, user_id);
CREATE INDEX operational_entity_observations_user_observed_idx
  ON public.operational_entity_observations (user_id, observed_at DESC);

ALTER TABLE public.operational_entity_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_select_own ON public.operational_entity_observations
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
REVOKE ALL ON TABLE public.operational_entity_observations FROM anon, authenticated;
GRANT SELECT ON TABLE public.operational_entity_observations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operational_entity_observations TO service_role;
REVOKE UPDATE, DELETE ON TABLE public.operational_entity_observations FROM service_role;
