begin;
drop policy if exists "Users can read their own subscription" on public.subscriptions;
create policy "Users can read their own subscription" on public.subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create index if not exists audit_submissions_credit_order_id_idx on public.audit_submissions(credit_order_id);
create index if not exists orders_audit_submission_id_idx on public.orders(audit_submission_id);
commit;;
