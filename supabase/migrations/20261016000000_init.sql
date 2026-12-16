-- iposhells initial schema.
-- All tables are private: RLS is on with NO policies, so the browser (publishable/anon key)
-- can read and write nothing. Only server code using the secret key (which bypasses RLS) touches them.

create extension if not exists pgcrypto;
-- Audit wizard submissions -------------------------------------------------
create table public.audit_submissions (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  crm           text not null check (crm in ('Salesforce', 'HubSpot', 'Other')),
  slack         boolean not null default false,
  workspace     boolean not null default false,
  apis          boolean not null default false,
  api_notes     text not null default '' check (char_length(api_notes) <= 2000),
  workflow_ids  text[] not null check (cardinality(workflow_ids) between 1 and 50),
  volumes       jsonb not null default '{}'::jsonb,
  priorities    jsonb not null default '{}'::jsonb,
  sensitivity   text not null check (sensitivity in ('Low', 'Medium', 'High')),
  compliance    text[] not null default '{}',
  governance    text not null check (governance in ('Standard', 'Advanced')),
  integrations  text[] not null default '{}',
  plan          text not null check (plan in ('Starter', 'Growth', 'Enterprise')),
  timeline      text not null,
  monthly_usd   integer not null check (monthly_usd >= 0),
  annual_usd    integer not null check (annual_usd >= 0),
  email         text check (email is null or char_length(email) <= 320)
);
-- Orders (one per Stripe Checkout Session) -----------------------------------
create table public.orders (
  id                   uuid primary key default gen_random_uuid(),
  created_at           timestamptz not null default now(),
  audit_submission_id  uuid references public.audit_submissions (id) on delete set null,
  email                text check (email is null or char_length(email) <= 320),
  workflow_ids         text[] not null check (cardinality(workflow_ids) between 1 and 50),
  volumes              jsonb not null default '{}'::jsonb,
  governance           text not null check (governance in ('Standard', 'Advanced')),
  integrations         text[] not null default '{}',
  billing              text not null check (billing in ('monthly', 'annual')),
  amount_cents         integer not null check (amount_cents > 0),
  currency             text not null default 'usd',
  stripe_session_id    text not null unique,
  stripe_customer_id   text,
  status               text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'failed')),
  paid_at              timestamptz
);
create index orders_email_idx on public.orders (email);
-- Stripe webhook idempotency: one row per processed event id ----------------
create table public.stripe_events (
  id            text primary key,
  type          text not null,
  received_at   timestamptz not null default now()
);
-- OAuth connections (Salesforce / HubSpot / Slack) ---------------------------
-- The site has no user accounts yet, so a connection belongs to an anonymous browser session
-- (httpOnly cookie holding session_id). Tokens are stored AES-GCM encrypted by the app.
create table public.oauth_connections (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  session_id            uuid not null,
  provider              text not null check (provider in ('salesforce', 'hubspot', 'slack')),
  external_account_id   text,
  external_account_name text,
  instance_url          text,
  scopes                text[] not null default '{}',
  access_token_enc      text not null,
  refresh_token_enc     text,
  webhook_url_enc       text, -- Slack incoming-webhook URL (a secret), encrypted like the tokens
  expires_at            timestamptz,
  unique (session_id, provider)
);
-- Lock everything down -------------------------------------------------------
alter table public.audit_submissions enable row level security;
alter table public.orders            enable row level security;
alter table public.stripe_events     enable row level security;
alter table public.oauth_connections enable row level security;
revoke all on public.audit_submissions, public.orders, public.stripe_events, public.oauth_connections
  from anon, authenticated;
