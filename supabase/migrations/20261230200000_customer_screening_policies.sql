-- Tenant-owned screening thresholds. Writes are server-mediated after auth and entitlement checks.
CREATE TABLE IF NOT EXISTS public.customer_screening_policies (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_values jsonb NOT NULL DEFAULT '{"missingValuePercent":5,"duplicatePercent":0,"statusExceptionPercent":5,"staleRecordPercent":20,"staleDays":90}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_screening_policies_values_object CHECK (jsonb_typeof(policy_values) = 'object')
);
ALTER TABLE public.customer_screening_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_screening_policies FROM anon, authenticated;
GRANT ALL ON public.customer_screening_policies TO service_role;
