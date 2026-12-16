-- Atomic leases for scheduled optimization work.
-- Prevent overlapping cron invocations from auditing the same tenant concurrently.

alter table public.optimization_programs
  add column if not exists lease_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists last_error text;

create index if not exists optimization_programs_lease_idx
  on public.optimization_programs(status, next_run_at, lease_expires_at);

create or replace function public.claim_due_optimization_programs(
  p_limit integer default 3,
  p_lease_seconds integer default 900
)
returns table (
  id uuid,
  user_id uuid,
  cadence_days integer,
  last_run_at timestamptz,
  next_run_at timestamptz,
  lease_token uuid
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with candidates as (
    select op.id
      from public.optimization_programs op
     where op.status = 'active'
       and op.next_run_at <= now()
       and (op.lease_expires_at is null or op.lease_expires_at <= now())
     order by op.next_run_at, op.created_at
     for update skip locked
     limit greatest(1, least(coalesce(p_limit, 3), 20))
  )
  update public.optimization_programs op
     set lease_token = gen_random_uuid(),
         lease_expires_at = now() + make_interval(secs => greatest(60, least(coalesce(p_lease_seconds, 900), 3600))),
         updated_at = now()
    from candidates c
   where op.id = c.id
  returning op.id, op.user_id, op.cadence_days, op.last_run_at, op.next_run_at, op.lease_token;
end;
$$;

create or replace function public.release_optimization_program_claim(
  p_program_id uuid,
  p_lease_token uuid,
  p_status text,
  p_next_run_at timestamptz,
  p_last_run_at timestamptz default null,
  p_last_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('active', 'paused', 'cancelled') then
    raise exception 'Invalid optimization program status';
  end if;

  update public.optimization_programs
     set status = p_status,
         next_run_at = coalesce(p_next_run_at, next_run_at),
         last_run_at = coalesce(p_last_run_at, last_run_at),
         last_error = case when p_status = 'active' then left(p_last_error, 500) else null end,
         lease_token = null,
         lease_expires_at = null,
         updated_at = now()
   where id = p_program_id
     and lease_token = p_lease_token
     and lease_expires_at > now();

  return found;
end;
$$;

revoke all on function public.claim_due_optimization_programs(integer, integer) from public, anon, authenticated;
revoke all on function public.release_optimization_program_claim(uuid, uuid, text, timestamptz, timestamptz, text) from public, anon, authenticated;
grant execute on function public.claim_due_optimization_programs(integer, integer) to service_role;
grant execute on function public.release_optimization_program_claim(uuid, uuid, text, timestamptz, timestamptz, text) to service_role;
