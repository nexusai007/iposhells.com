-- RunAudit 7.0 visitor-first purchase and atomic verified account claim.
create table if not exists public.pending_purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_reference uuid not null unique default gen_random_uuid(),
  checkout_email text not null,
  package_id text not null check (package_id in ('core-ops-controls','finance-data-governance','enterprise-suite')),
  billing_interval text not null check (billing_interval in ('month','year')),
  payment_link_id text not null,
  price_id text not null,
  stripe_mode text not null check (stripe_mode in ('test','live')),
  amount_total integer not null check (amount_total > 0),
  currency text not null default 'usd' check (currency = 'usd'),
  stripe_checkout_session_id text unique,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  status text not null default 'created' check (status in ('created','checkout_open','paid','claimed','expired','payment_failed','refunded','disputed')),
  expires_at timestamptz not null,
  paid_at timestamptz,
  claimed_at timestamptz,
  claimed_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pending_purchases_email_created_idx
  on public.pending_purchases (lower(checkout_email), created_at desc);
create index if not exists pending_purchases_status_expiry_idx
  on public.pending_purchases (status, expires_at);
alter table public.pending_purchases enable row level security;
revoke all on public.pending_purchases from anon, authenticated;
grant all on public.pending_purchases to service_role;

create or replace function public.claim_run_audit_guest_purchase(
  p_purchase_reference uuid,
  p_user_id uuid,
  p_stripe_customer_id text,
  p_stripe_subscription_id text,
  p_status text,
  p_current_period_end timestamptz,
  p_currency text,
  p_amount_total integer,
  p_workflow_ids text[]
) returns boolean
language plpgsql
security invoker
set search_path = public, auth
as $$
declare
  purchase public.pending_purchases%rowtype;
  verified_email text;
  confirmed_at timestamptz;
  existing_subscription public.subscriptions%rowtype;
begin
  select lower(trim(email)), email_confirmed_at
    into verified_email, confirmed_at
    from auth.users where id = p_user_id;
  if verified_email is null or confirmed_at is null then
    return false;
  end if;

  select * into purchase
    from public.pending_purchases
    where purchase_reference = p_purchase_reference
    for update;
  if not found or purchase.status <> 'paid' or purchase.claimed_at is not null then
    return false;
  end if;
  if verified_email <> lower(trim(purchase.checkout_email)) then
    return false;
  end if;
  if purchase.expires_at < now() or purchase.stripe_subscription_id is distinct from p_stripe_subscription_id then
    return false;
  end if;
  if p_status <> 'active' or p_currency <> purchase.currency or p_amount_total <> purchase.amount_total then
    return false;
  end if;

  select * into existing_subscription
    from public.subscriptions where user_id = p_user_id for update;
  if found and existing_subscription.stripe_subscription_id is distinct from p_stripe_subscription_id
     and existing_subscription.status in ('active','trialing','past_due','unpaid','paused') then
    return false;
  end if;

  update public.pending_purchases
    set status = 'claimed',
        claimed_at = now(),
        claimed_by_user_id = p_user_id,
        updated_at = now()
    where id = purchase.id and status = 'paid' and claimed_at is null;
  if not found then return false; end if;

  insert into public.subscriptions (
    user_id, stripe_customer_id, stripe_subscription_id, status,
    package_id, plan_name, billing_interval, workflow_ids, currency,
    amount_total, trial_start, trial_end, current_period_end,
    cancel_at_period_end, updated_at
  ) values (
    p_user_id, p_stripe_customer_id, p_stripe_subscription_id, p_status,
    purchase.package_id,
    case purchase.package_id
      when 'core-ops-controls' then 'Core Ops & Controls'
      when 'finance-data-governance' then 'Finance, Data & Governance'
      when 'enterprise-suite' then 'Enterprise Suite'
    end,
    purchase.billing_interval, coalesce(p_workflow_ids, '{}'::text[]),
    purchase.currency, purchase.amount_total, null, null,
    p_current_period_end, false, now()
  )
  on conflict (user_id) do update set
    stripe_customer_id = excluded.stripe_customer_id,
    stripe_subscription_id = excluded.stripe_subscription_id,
    status = excluded.status,
    package_id = excluded.package_id,
    plan_name = excluded.plan_name,
    billing_interval = excluded.billing_interval,
    workflow_ids = excluded.workflow_ids,
    currency = excluded.currency,
    amount_total = excluded.amount_total,
    trial_start = null,
    trial_end = null,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = false,
    updated_at = now();

  return true;
end;
$$;
revoke all on function public.claim_run_audit_guest_purchase(uuid,uuid,text,text,text,timestamptz,text,integer,text[]) from public, anon, authenticated;
grant execute on function public.claim_run_audit_guest_purchase(uuid,uuid,text,text,text,timestamptz,text,integer,text[]) to service_role;
