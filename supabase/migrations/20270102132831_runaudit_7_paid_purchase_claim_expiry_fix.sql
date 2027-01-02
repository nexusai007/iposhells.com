-- Paid guest purchases remain claimable after the unpaid Checkout Session expiry window.
-- Stripe payment confirmation is authoritative; the 24-hour expires_at field only
-- limits abandoned/unpaid checkout intents and must not strand a customer after payment.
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
  -- Do not apply checkout-intent expiry to a purchase already verified as paid.
  -- The caller re-verifies the live Stripe Session, active no-trial subscription,
  -- exact price, amount, currency, interval and customer before invoking this RPC.
  if purchase.stripe_subscription_id is distinct from p_stripe_subscription_id then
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
