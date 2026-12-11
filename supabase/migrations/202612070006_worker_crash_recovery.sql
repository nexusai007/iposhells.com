-- Correct durable queue claiming: expired processing leases must be reclaimable.
-- Also add bounded retries and token-guarded completion/failure transitions.

alter table public.automation_outbox
  add column if not exists max_attempts integer not null default 8
    check (max_attempts between 1 and 20);

create or replace function public.claim_integration_sync_jobs(p_limit integer default 5)
returns setof public.integration_sync_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.integration_sync_jobs
     set status='dead_letter', locked_at=null, lock_token=null,
         last_error=coalesce(last_error,'Lease expired after maximum attempts'),
         updated_at=now()
   where status='processing'
     and locked_at < now() - interval '10 minutes'
     and attempts >= max_attempts;

  return query
  with candidates as (
    select id
      from public.integration_sync_jobs
     where (
       status in ('queued','retrying') and run_after <= now()
     ) or (
       status='processing' and locked_at < now() - interval '10 minutes'
       and attempts < max_attempts
     )
     order by run_after,created_at
     for update skip locked
     limit greatest(1,least(coalesce(p_limit,5),20))
  )
  update public.integration_sync_jobs j
     set status='processing', attempts=j.attempts+1,
         locked_at=now(), lock_token=gen_random_uuid(), updated_at=now()
    from candidates c
   where j.id=c.id
  returning j.*;
end;
$$;

create or replace function public.claim_automation_outbox(p_limit integer default 20)
returns setof public.automation_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.automation_outbox
     set status='dead_letter', locked_at=null, lock_token=null,
         last_error=coalesce(last_error,'Lease expired after maximum attempts'),
         updated_at=now()
   where status='processing'
     and locked_at < now() - interval '10 minutes'
     and attempts >= max_attempts;

  return query
  with candidates as (
    select id
      from public.automation_outbox
     where (
       status in ('queued','retrying') and run_after <= now()
     ) or (
       status='processing' and locked_at < now() - interval '10 minutes'
       and attempts < max_attempts
     )
     order by run_after,created_at
     for update skip locked
     limit greatest(1,least(coalesce(p_limit,20),50))
  )
  update public.automation_outbox o
     set status='processing', attempts=o.attempts+1,
         locked_at=now(), lock_token=gen_random_uuid(), updated_at=now()
    from candidates c
   where o.id=c.id
  returning o.*;
end;
$$;

create or replace function public.complete_integration_sync_job(p_job_id uuid,p_lock_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.integration_sync_jobs
     set status='succeeded', locked_at=null, lock_token=null,
         last_error=null, updated_at=now()
   where id=p_job_id and status='processing' and lock_token=p_lock_token;
  return found;
end;
$$;

create or replace function public.fail_integration_sync_job(
  p_job_id uuid,p_lock_token uuid,p_error text,
  p_retry_seconds integer default 60,p_permanent boolean default false
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
  update public.integration_sync_jobs
     set status=case when p_permanent or attempts >= max_attempts then 'dead_letter' else 'retrying' end,
         run_after=case when p_permanent or attempts >= max_attempts then run_after
                        else now() + make_interval(secs => greatest(30,least(coalesce(p_retry_seconds,60),3600))) end,
         locked_at=null, lock_token=null,
         last_error=left(coalesce(p_error,'Job failed'),500), updated_at=now()
   where id=p_job_id and status='processing' and lock_token=p_lock_token
  returning status into v_status;
  return v_status;
end;
$$;

create or replace function public.complete_automation_outbox(p_outbox_id uuid,p_lock_token uuid,p_message_id text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.automation_outbox
     set status='sent', provider_message_id=p_message_id,
         locked_at=null, lock_token=null, last_error=null, updated_at=now()
   where id=p_outbox_id and status='processing' and lock_token=p_lock_token;
  return found;
end;
$$;

create or replace function public.fail_automation_outbox(
  p_outbox_id uuid,p_lock_token uuid,p_error text,
  p_retry_seconds integer default 60,p_permanent boolean default false
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
  update public.automation_outbox
     set status=case when p_permanent or attempts >= max_attempts then 'dead_letter' else 'retrying' end,
         run_after=case when p_permanent or attempts >= max_attempts then run_after
                        else now() + make_interval(secs => greatest(30,least(coalesce(p_retry_seconds,60),3600))) end,
         locked_at=null, lock_token=null,
         last_error=left(coalesce(p_error,'Delivery failed'),500), updated_at=now()
   where id=p_outbox_id and status='processing' and lock_token=p_lock_token
  returning status into v_status;
  return v_status;
end;
$$;

revoke all on function public.claim_integration_sync_jobs(integer) from public,anon,authenticated;
revoke all on function public.claim_automation_outbox(integer) from public,anon,authenticated;
revoke all on function public.complete_integration_sync_job(uuid,uuid) from public,anon,authenticated;
revoke all on function public.fail_integration_sync_job(uuid,uuid,text,integer,boolean) from public,anon,authenticated;
revoke all on function public.complete_automation_outbox(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.fail_automation_outbox(uuid,uuid,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.claim_integration_sync_jobs(integer) to service_role;
grant execute on function public.claim_automation_outbox(integer) to service_role;
grant execute on function public.complete_integration_sync_job(uuid,uuid) to service_role;
grant execute on function public.fail_integration_sync_job(uuid,uuid,text,integer,boolean) to service_role;
grant execute on function public.complete_automation_outbox(uuid,uuid,text) to service_role;
grant execute on function public.fail_automation_outbox(uuid,uuid,text,integer,boolean) to service_role;
