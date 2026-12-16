begin;
revoke all privileges on table public.customer_data_assets, public.audit_runs, public.audit_findings, public.audit_recommendations, public.optimization_programs, public.automation_events from anon, authenticated;
grant select on table public.customer_data_assets, public.audit_runs, public.audit_findings, public.audit_recommendations, public.optimization_programs, public.automation_events to authenticated;
grant update(status,cadence_days,next_run_at,updated_at) on table public.optimization_programs to authenticated;
grant all privileges on table public.customer_data_assets, public.audit_runs, public.audit_findings, public.audit_recommendations, public.optimization_programs, public.automation_events to service_role;
commit;;
