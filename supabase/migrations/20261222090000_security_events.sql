-- Security event log for the honeypot / honeytoken layer.
--
-- Written only by the server (SUPABASE_SERVICE_ROLE_KEY) through
-- lib/security/events.ts. RLS is enabled with NO policies for anon or
-- authenticated, so browser clients can never read or write these rows even if
-- they obtain a valid user JWT. Reviewable migration — apply intentionally.

create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (
    kind in ('form_honeypot', 'canary_login', 'honeytoken_hit', 'decoy_probe')
  ),
  severity text not null check (
    severity in ('info', 'warning', 'high', 'critical')
  ),
  source text not null,
  path text,
  method text,
  ip_hash text,
  user_agent text,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists security_events_created_at_idx
  on public.security_events (created_at desc);

create index if not exists security_events_kind_created_at_idx
  on public.security_events (kind, created_at desc);

alter table public.security_events enable row level security;

-- Supabase's anon/authenticated roles must never touch this table directly.
revoke all on table public.security_events from anon, authenticated;
grant select, insert on table public.security_events to service_role;

comment on table public.security_events is
  'Server-side bot-trap log (honeypot forms, canary sign-ins, honeytoken hits, decoy probes). Service-role access only; no anon/authenticated RLS policies.';
