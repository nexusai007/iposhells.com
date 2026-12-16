-- Result of pushing each audit submission to the internal CRMs, so failures are visible and retryable.
-- Shape: { "hubspot": {"id": "..."} | {"error": "..."} | {"skipped": "..."}, "salesforce": { ... } }
alter table public.audit_submissions add column crm_sync jsonb;
