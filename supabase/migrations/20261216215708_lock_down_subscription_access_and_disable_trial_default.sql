begin;
revoke all privileges on table public.subscriptions from anon;
revoke insert, update, delete, truncate, references, trigger on table public.subscriptions from authenticated;
grant select on table public.subscriptions to authenticated;
grant all privileges on table public.subscriptions to service_role;
alter table public.subscriptions alter column status set default 'incomplete';
commit;;
