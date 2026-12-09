-- Run Audit durable worker schedule using Supabase Cron + pg_net.
-- Provision these two secrets in Supabase Vault before applying this migration:
--   runaudit_worker_url    = https://runaudit.io/api/cron/integrations
--   runaudit_worker_secret = the same high-entropy value configured as Vercel CRON_SECRET
--
-- Do not apply until the Supabase project identity is confirmed as Run Audit production.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

do $$
begin
  if not exists (
    select 1 from vault.decrypted_secrets where name = 'runaudit_worker_url'
  ) then
    raise exception 'Missing Vault secret runaudit_worker_url. Store the canonical worker endpoint before enabling the schedule.';
  end if;

  if not exists (
    select 1 from vault.decrypted_secrets where name = 'runaudit_worker_secret'
  ) then
    raise exception 'Missing Vault secret runaudit_worker_secret. Store the worker bearer secret before enabling the schedule.';
  end if;
end;
$$;

select cron.schedule(
  'runaudit-integration-worker',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'runaudit_worker_url'
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'runaudit_worker_secret'
        )
      ),
      body := jsonb_build_object(
        'source', 'supabase-cron',
        'requested_at', now()
      ),
      timeout_milliseconds := 10000
    );
  $job$
);
