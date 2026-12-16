-- Recover CSV uploads interrupted by a serverless request timeout.
-- A 15-minute stale threshold is safely longer than the 60-second upload route limit.
alter table public.customer_data_assets
  add column if not exists processing_started_at timestamptz;

create index if not exists customer_data_assets_stale_processing_idx
  on public.customer_data_assets(status, processing_started_at)
  where status = 'processing';

comment on column public.customer_data_assets.processing_started_at is
  'Timestamp for the current synchronous CSV processing attempt; stale processing assets may be returned to ready by the recovery worker.';
