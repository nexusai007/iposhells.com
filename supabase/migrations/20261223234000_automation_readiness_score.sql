ALTER TABLE public.automation_readiness_assessments
  ADD COLUMN overall_score smallint NOT NULL DEFAULT 0
  CHECK (overall_score BETWEEN 0 AND 100);

CREATE INDEX automation_readiness_user_score_time_idx
  ON public.automation_readiness_assessments (user_id, overall_score DESC, assessed_at DESC);
