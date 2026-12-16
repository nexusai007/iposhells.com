-- Tiered subscriptions (Growth / Scale / Enterprise) and the paid $1,500 Discovery Audit.
-- Backward compatible: only widens constraints and adds columns, so the previous app version keeps working.

-- Audit submissions ---------------------------------------------------------
alter table public.audit_submissions drop constraint if exists audit_submissions_plan_check;
alter table public.audit_submissions
  add constraint audit_submissions_plan_check check (plan in ('Starter', 'Growth', 'Scale', 'Enterprise'));
alter table public.audit_submissions add column if not exists paid_at timestamptz;
-- Discovery Audit fee paid
alter table public.audit_submissions add column if not exists credit_order_id uuid;
-- subscription order that used the audit credit

-- Orders: one row per Stripe Checkout Session, now either the audit fee or a subscription ------
alter table public.orders add column if not exists kind text not null default 'subscription'
  check (kind in ('audit', 'subscription'));
alter table public.orders add column if not exists tier text;
alter table public.orders alter column workflow_ids drop not null;
alter table public.orders drop constraint if exists orders_workflow_ids_check;
alter table public.orders alter column governance drop not null;
alter table public.orders drop constraint if exists orders_governance_check;
alter table public.orders drop constraint if exists orders_billing_check;
alter table public.orders
  add constraint orders_billing_check check (billing in ('monthly', 'annual', 'one_time'));
alter table public.audit_submissions
  add constraint audit_submissions_credit_order_fk foreign key (credit_order_id) references public.orders (id) on delete set null;
