-- Durable, concurrency-safe Stripe webhook claims.
alter table public.stripe_webhook_events
  add column if not exists status text not null default 'processed'
    check (status in ('processing','processed','failed')),
  add column if not exists processing_started_at timestamptz,
  add column if not exists last_error text;

create index if not exists stripe_webhook_events_status_idx
  on public.stripe_webhook_events(status, processing_started_at);

create or replace function public.claim_stripe_webhook_event(
  p_event_id text,
  p_event_type text
)
returns text
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_status text;
begin
  insert into public.stripe_webhook_events(event_id,event_type,status,processing_started_at,last_error)
  values(p_event_id,p_event_type,'processing',now(),null)
  on conflict(event_id) do update
    set status='processing', processing_started_at=now(), last_error=null
    where public.stripe_webhook_events.status='failed'
       or (public.stripe_webhook_events.status='processing'
           and public.stripe_webhook_events.processing_started_at < now()-interval '5 minutes')
  returning status into v_status;

  if found then return 'claimed'; end if;

  select status into v_status
  from public.stripe_webhook_events
  where event_id=p_event_id;

  if v_status='processed' then return 'processed'; end if;
  return 'busy';
end;
$function$;

revoke all on function public.claim_stripe_webhook_event(text,text) from public, anon, authenticated;
grant execute on function public.claim_stripe_webhook_event(text,text) to service_role;
