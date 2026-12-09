-- Track Intuit's rolling refresh-token expiry and separate hard expiry.
alter table public.integration_connections
  add column if not exists refresh_token_hard_expires_at timestamptz;
