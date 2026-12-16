-- Secure QuickBooks OAuth state and provider credentials with Supabase Vault.
-- The browser/customer role cannot read OAuth state or decrypted secrets.

create extension if not exists supabase_vault with schema vault;

create table if not exists public.integration_oauth_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('quickbooks')),
  state_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists integration_oauth_states_expiry_idx
  on public.integration_oauth_states(expires_at);
alter table public.integration_oauth_states enable row level security;
revoke all on public.integration_oauth_states from public,anon,authenticated;
grant all on public.integration_oauth_states to service_role;

alter table public.integration_connections
  add column if not exists access_token_expires_at timestamptz,
  add column if not exists refresh_token_expires_at timestamptz;

create or replace function public.consume_integration_oauth_state(p_state_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid; v_provider text;
begin
  update public.integration_oauth_states s
     set consumed_at=now()
   where s.state_hash=p_state_hash
     and s.consumed_at is null
     and s.expires_at > now()
  returning s.user_id,s.provider into v_user_id,v_provider;
  if v_user_id is null then return null; end if;
  return jsonb_build_object('user_id',v_user_id,'provider',v_provider);
end;
$$;

create or replace function public.store_integration_credential(
  p_secret text,p_name text,p_description text
)
returns uuid
language plpgsql
security definer
set search_path = public, vault
as $$
declare v_id uuid;
begin
  if p_secret is null or length(p_secret)=0 or length(p_secret)>20000 then
    raise exception 'Invalid integration credential payload';
  end if;
  select vault.create_secret(p_secret,p_name,p_description) into v_id;
  return v_id;
end;
$$;

create or replace function public.read_integration_credential(p_secret_id uuid)
returns text
language sql
security definer
set search_path = public, vault
as $$
  select decrypted_secret
    from vault.decrypted_secrets
   where id=p_secret_id
   limit 1;
$$;

create or replace function public.delete_integration_credential(p_secret_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, vault
as $$
begin
  delete from vault.secrets where id=p_secret_id;
  return found;
end;
$$;

revoke all on function public.consume_integration_oauth_state(text) from public,anon,authenticated;
revoke all on function public.store_integration_credential(text,text,text) from public,anon,authenticated;
revoke all on function public.read_integration_credential(uuid) from public,anon,authenticated;
revoke all on function public.delete_integration_credential(uuid) from public,anon,authenticated;
grant execute on function public.consume_integration_oauth_state(text) to service_role;
grant execute on function public.store_integration_credential(text,text,text) to service_role;
grant execute on function public.read_integration_credential(uuid) to service_role;
grant execute on function public.delete_integration_credential(uuid) to service_role;
