-- Enforce one active or paid-but-unclaimed guest purchase per normalized email.
create unique index if not exists pending_purchases_one_open_per_email_idx
  on public.pending_purchases (lower(checkout_email))
  where status in ('created','checkout_open','paid');
