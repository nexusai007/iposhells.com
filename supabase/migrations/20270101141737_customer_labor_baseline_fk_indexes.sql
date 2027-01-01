-- Cover the two remaining customer labor-baseline foreign keys flagged by the
-- Supabase performance advisor. These indexes are safe for existing rows.
CREATE INDEX IF NOT EXISTS customer_labor_baselines_approved_by_idx
  ON public.customer_labor_baselines (approved_by)
  WHERE approved_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS customer_labor_baselines_supersedes_tenant_idx
  ON public.customer_labor_baselines (supersedes_baseline_id, user_id)
  WHERE supersedes_baseline_id IS NOT NULL;
