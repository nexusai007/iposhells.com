-- Core Ops workflow execution: ticket triage, SLA tracking, in-app status broadcasts and audit activity.
-- Additive only. Existing billing, customer files, reports and Stripe records are untouched.

create table if not exists public.operational_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  audit_run_id uuid not null references public.audit_runs(id) on delete cascade,
  finding_id uuid not null unique references public.audit_findings(id) on delete cascade,
  severity text not null check (severity in ('critical','high','medium','low','info')),
  category text not null,
  title text not null,
  description text not null,
  queue text not null check (queue in ('operations','data_quality','compliance','general')),
  status text not null default 'open'
    check (status in ('open','acknowledged','in_progress','resolved','dismissed')),
  sla_due_at timestamptz not null,
  sla_breached_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,user_id)
);

create index if not exists operational_tickets_user_status_idx
  on public.operational_tickets(user_id,status,created_at desc);
create index if not exists operational_tickets_sla_due_idx
  on public.operational_tickets(status,sla_due_at)
  where sla_breached_at is null and status in ('open','acknowledged','in_progress');

alter table public.operational_tickets enable row level security;
drop policy if exists "Customers read their own operational tickets" on public.operational_tickets;
create policy "Customers read their own operational tickets"
  on public.operational_tickets for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Customers update their own operational ticket status" on public.operational_tickets;
create policy "Customers update their own operational ticket status"
  on public.operational_tickets for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.operational_tickets from anon,authenticated;
grant select on public.operational_tickets to authenticated;
grant update(status) on public.operational_tickets to authenticated;
grant all on public.operational_tickets to service_role;

create or replace function public.create_operational_ticket_from_finding()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_queue text;
  v_sla interval;
  v_ticket_id uuid;
begin
  v_queue := case
    when new.category in ('data_quality','duplicate_records') then 'data_quality'
    when new.category in ('status_exception','operational_status','operational_exceptions') then 'operations'
    when new.category in ('stale_records','compliance','process_freshness') then 'compliance'
    else 'general'
  end;

  v_sla := case new.severity
    when 'critical' then interval '4 hours'
    when 'high' then interval '24 hours'
    when 'medium' then interval '72 hours'
    when 'low' then interval '7 days'
    else interval '14 days'
  end;

  insert into public.operational_tickets(
    user_id,audit_run_id,finding_id,severity,category,title,description,queue,sla_due_at
  ) values (
    new.user_id,new.audit_run_id,new.id,new.severity,new.category,new.title,new.description,
    v_queue,now()+v_sla
  )
  on conflict (finding_id) do nothing
  returning id into v_ticket_id;

  if v_ticket_id is not null then
    insert into public.automation_events(user_id,event_type,payload)
    values
      (new.user_id,'ticket.created',jsonb_build_object(
        'ticket_id',v_ticket_id,'finding_id',new.id,'audit_run_id',new.audit_run_id,
        'severity',new.severity,'queue',v_queue,'sla_due_at',now()+v_sla
      )),
      (new.user_id,'operational.status_broadcast',jsonb_build_object(
        'message','A new operational item requires review.',
        'ticket_id',v_ticket_id,'severity',new.severity,'queue',v_queue
      ));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_finding_create_operational_ticket on public.audit_findings;
create trigger audit_finding_create_operational_ticket
after insert on public.audit_findings
for each row execute function public.create_operational_ticket_from_finding();

create or replace function public.claim_overdue_operational_tickets(p_limit integer default 100)
returns setof public.operational_tickets
language sql
security definer
set search_path = public
as $$
  with breached as (
    update public.operational_tickets
       set sla_breached_at=now(),updated_at=now()
     where id in (
       select id from public.operational_tickets
        where status in ('open','acknowledged','in_progress')
          and sla_due_at <= now()
          and sla_breached_at is null
        order by sla_due_at
        for update skip locked
        limit greatest(1,least(coalesce(p_limit,100),500))
     )
    returning *
  ), logged as (
    insert into public.automation_events(user_id,event_type,payload)
    select user_id,'sla.breached',jsonb_build_object(
      'ticket_id',id,'severity',severity,'queue',queue,'sla_due_at',sla_due_at
    )
    from breached
    returning id
  )
  select * from breached;
$$;
revoke all on function public.claim_overdue_operational_tickets(integer) from public,anon,authenticated;
revoke all on function public.create_operational_ticket_from_finding() from public,anon,authenticated;
revoke all on function public.touch_operational_ticket_updated_at() from public,anon,authenticated;
grant execute on function public.claim_overdue_operational_tickets(integer) to service_role;

create or replace function public.touch_operational_ticket_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  if new.status in ('resolved','dismissed') then
    new.resolved_at := coalesce(new.resolved_at,now());
  else
    new.resolved_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists operational_ticket_touch_updated_at on public.operational_tickets;
create trigger operational_ticket_touch_updated_at
before update of status on public.operational_tickets
for each row execute function public.touch_operational_ticket_updated_at();
