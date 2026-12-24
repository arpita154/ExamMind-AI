-- ============================================================================
-- Supabase compatibility shim — LOCAL MIGRATION VALIDATION ONLY
-- ============================================================================
-- This file is NOT a production migration. It is never applied to the remote
-- Supabase project. It recreates just enough of the Supabase platform
-- surface (roles, auth schema, auth.uid()) so that the real migration files
-- in supabase/migrations can be executed and verified against a plain
-- PostgreSQL database (here: the pgvector Postgres container described in
-- run.ps1).
--
-- Why this exists: the Supabase CLI and psql are not installed on this
-- machine, and the remote project has no credentials available in this
-- workspace. This gives us a real execution path instead of eyeballing SQL.
--
-- Keep additions minimal. Anything that changes application behaviour belongs
-- in supabase/migrations, not here.
-- ============================================================================

SET search_path = public;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Roles that Supabase provisions by default.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END
$$;

-- Supabase keeps the vector extension in a dedicated "extensions" schema.
CREATE SCHEMA IF NOT EXISTS extensions;

-- auth schema: the columns the GoTrue schema actually exposes that our
-- migrations rely on (id, email, audit metadata) plus auth.identities.
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aud text,
  role text,
  email text UNIQUE,
  encrypted_password text,
  email_confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS auth.identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  identity_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  provider_id text,
  provider text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- auth.uid() reads the sub claim of the request JWT. In Supabase this is
-- backed by request.jwt.claim.sub, set by PostgREST per request. Locally we
-- set the same GUC so RLS policies evaluate exactly as they do in production.
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claim.role', true), '');
$$;

GRANT USAGE ON SCHEMA auth TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION auth.role() TO authenticated, anon, service_role;

-- PostgREST exposes the public + extensions schemas to API clients.
GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT USAGE ON SCHEMA extensions TO authenticated, anon, service_role;

-- Supabase also grants table privileges to the API roles by default in schema
-- public; RLS is what restricts rows. Model that default so migrations that
-- rely on it (documents, document_pages) behave locally the same way they do
-- on a hosted project.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;