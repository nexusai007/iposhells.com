-- The application uses the Supabase service-role client for subscription
-- reconciliation during checkout and Stripe webhook processing.
-- RLS bypass does not replace SQL table privileges; grant the required access.
grant all on table public.subscriptions to service_role;
