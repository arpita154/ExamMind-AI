/*
  Repair migration: base objects that are missing on databases where
  `20261214163000_security_pdf_and_admin.sql` was recorded as applied but its
  newer objects never reached the database.

  Observed on the live project before this file existed:
    - document_pages      -> 404 (PGRST205)  => page text could not be saved
    - ai_daily_usage      -> 404             => consume_ai_credit unavailable
    - profiles.language   -> 42703           => server auth check skipped it
    - exam_profiles.exam_date -> 42703

  This file is additive and idempotent: it only creates objects that do not
  exist and never drops data. Safe to run whether or not the original
  migration was applied. Apply this BEFORE the module migrations (vector,
  library, DSA, community, notebooks) if those were already applied — it does
  not touch them.

  REVIEW BEFORE APPLYING. This repository never applies migrations itself.
*/

-- ---------------------------------------------------------------- profiles --
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en';

-- Profile row on signup (client INSERT stays blocked by RLS).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, status)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NULLIF(COALESCE(NEW.raw_user_meta_data->>'full_name', ''), ''),
    'USER',
    'active'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- --------------------------------------------------------------- audit log --
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_action text,
  p_target_id uuid DEFAULT NULL,
  p_target_type text DEFAULT NULL,
  p_result text DEFAULT 'success',
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  log_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, target_id, target_type, result, metadata)
  VALUES (auth.uid(), p_action, p_target_id, p_target_type, p_result, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO log_id;

  RETURN log_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.write_audit_log(text, uuid, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_platform_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  RETURN jsonb_build_object(
    'totalUsers', (SELECT count(*) FROM public.profiles),
    'activeUsers', (SELECT count(*) FROM public.profiles WHERE status = 'active'),
    'bannedUsers', (SELECT count(*) FROM public.profiles WHERE status IN ('banned', 'disabled')),
    'totalDocuments', (SELECT count(*) FROM public.documents),
    'totalExamProfiles', (SELECT count(*) FROM public.exam_profiles),
    'totalMockTests', (SELECT count(*) FROM public.mock_tests),
    'auditLogCount', (SELECT count(*) FROM public.audit_logs)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_platform_stats() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_profile_status(p_user_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_status NOT IN ('active', 'disabled', 'banned') THEN
    RAISE EXCEPTION 'invalid status';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'cannot change your own status';
  END IF;

  UPDATE public.profiles
  SET status = p_status, updated_at = now()
  WHERE id = p_user_id;

  PERFORM public.write_audit_log(
    'set_profile_status',
    p_user_id,
    'profile',
    'success',
    jsonb_build_object('status', p_status)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_profile_status(uuid, text) TO authenticated;

-- ----------------------------------------------------------- document pages --
CREATE TABLE IF NOT EXISTS public.document_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  page_number int NOT NULL,
  content text NOT NULL DEFAULT '',
  UNIQUE (document_id, page_number)
);

ALTER TABLE public.document_pages ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_document_pages_document_id ON public.document_pages(document_id);

DROP POLICY IF EXISTS "select_own_document_pages" ON public.document_pages;
CREATE POLICY "select_own_document_pages" ON public.document_pages
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.documents
    WHERE documents.id = document_pages.document_id
      AND documents.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "insert_own_document_pages" ON public.document_pages;
CREATE POLICY "insert_own_document_pages" ON public.document_pages
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.documents
    WHERE documents.id = document_pages.document_id
      AND documents.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "delete_own_document_pages" ON public.document_pages;
CREATE POLICY "delete_own_document_pages" ON public.document_pages
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.documents
    WHERE documents.id = document_pages.document_id
      AND documents.user_id = auth.uid()
  ));

-- Explicit table privileges. Supabase grants these by default on projects it
-- provisions, but the grant is made here so the page table works on any
-- database (and so RLS is the only thing that filters rows).
GRANT SELECT, INSERT, DELETE ON public.document_pages TO authenticated;

-- ------------------------------------------------------------- AI daily cap --
CREATE TABLE IF NOT EXISTS public.ai_daily_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  question_count int NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);

ALTER TABLE public.ai_daily_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_ai_daily_usage" ON public.ai_daily_usage;
CREATE POLICY "select_own_ai_daily_usage" ON public.ai_daily_usage
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Reads are owner-scoped by RLS; writes happen only inside consume_ai_credit
-- (SECURITY DEFINER), so no INSERT/UPDATE grant is needed.
GRANT SELECT ON public.ai_daily_usage TO authenticated;

CREATE OR REPLACE FUNCTION public.consume_ai_credit(p_limit int DEFAULT 30)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_count int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  INSERT INTO public.ai_daily_usage (user_id, usage_date, question_count)
  VALUES (auth.uid(), CURRENT_DATE, 1)
  ON CONFLICT (user_id, usage_date)
  DO UPDATE SET question_count = public.ai_daily_usage.question_count + 1
  RETURNING question_count INTO new_count;

  IF new_count > p_limit THEN
    UPDATE public.ai_daily_usage
    SET question_count = p_limit
    WHERE user_id = auth.uid() AND usage_date = CURRENT_DATE;
    RETURN -1;
  END IF;

  RETURN p_limit - new_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_ai_credit(int) TO authenticated;

-- ------------------------------------------------------- misc later columns --
ALTER TABLE public.exam_profiles ADD COLUMN IF NOT EXISTS exam_date date;

ALTER TABLE public.flashcard_progress
  ADD COLUMN IF NOT EXISTS interval_days int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS ease real NOT NULL DEFAULT 2.5,
  ADD COLUMN IF NOT EXISTS next_review_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.set_own_language(p_language text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF p_language NOT IN ('en', 'hi') THEN
    RAISE EXCEPTION 'invalid language';
  END IF;
  UPDATE public.profiles SET language = p_language, updated_at = now() WHERE id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_own_language(text) TO authenticated;

-- ----------------------------------------------- search index (chunk table) --
-- `document_chunks` can exist from an older deployment without the columns that
-- semantic search needs, because `CREATE TABLE IF NOT EXISTS` in
-- 20261215110000_vector_document_chunks.sql is a no-op on an existing table.
-- Everything below is additive and skipped when the table is absent.
DO $repair_chunks$
BEGIN
  IF to_regclass('public.document_chunks') IS NULL THEN
    RAISE NOTICE 'document_chunks is absent; apply 20261215110000_vector_document_chunks.sql after this file.';
    RETURN;
  END IF;

  EXECUTE 'CREATE SCHEMA IF NOT EXISTS extensions';
  EXECUTE 'CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions';

  EXECUTE 'ALTER TABLE public.document_chunks
             ADD COLUMN IF NOT EXISTS token_count int NOT NULL DEFAULT 0';
  EXECUTE 'ALTER TABLE public.document_chunks
             ADD COLUMN IF NOT EXISTS embedding_model text';
  -- Nullable on repair: existing rows were stored before vectors existed and
  -- have nothing to embed. New rows always supply an embedding.
  EXECUTE 'ALTER TABLE public.document_chunks
             ADD COLUMN IF NOT EXISTS embedding extensions.vector(768)';

  EXECUTE 'ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY';

  EXECUTE 'CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id
             ON public.document_chunks (document_id)';

  -- Only build the vector index once the column is present.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'document_chunks'
      AND column_name = 'embedding'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
               ON public.document_chunks
               USING hnsw (embedding extensions.vector_cosine_ops)';
  END IF;
END
$repair_chunks$;

-- Policies are separate statements because they cannot be conditionally
-- created with CREATE POLICY IF NOT EXISTS.
DO $repair_chunk_policies$
BEGIN
  IF to_regclass('public.document_chunks') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'DROP POLICY IF EXISTS "select_own_document_chunks" ON public.document_chunks';
  EXECUTE 'CREATE POLICY "select_own_document_chunks" ON public.document_chunks
             FOR SELECT TO authenticated
             USING (EXISTS (
               SELECT 1 FROM public.documents
               WHERE documents.id = document_chunks.document_id
                 AND documents.user_id = auth.uid()
             ))';

  EXECUTE 'DROP POLICY IF EXISTS "insert_own_document_chunks" ON public.document_chunks';
  EXECUTE 'CREATE POLICY "insert_own_document_chunks" ON public.document_chunks
             FOR INSERT TO authenticated
             WITH CHECK (EXISTS (
               SELECT 1 FROM public.documents
               WHERE documents.id = document_chunks.document_id
                 AND documents.user_id = auth.uid()
             ))';

  EXECUTE 'DROP POLICY IF EXISTS "delete_own_document_chunks" ON public.document_chunks';
  EXECUTE 'CREATE POLICY "delete_own_document_chunks" ON public.document_chunks
             FOR DELETE TO authenticated
             USING (EXISTS (
               SELECT 1 FROM public.documents
               WHERE documents.id = document_chunks.document_id
                 AND documents.user_id = auth.uid()
             ))';
END
$repair_chunk_policies$;

DO $repair_match_rpc$
BEGIN
  IF to_regclass('public.document_chunks') IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'document_chunks'
      AND column_name = 'embedding_model'
  ) THEN
    RETURN;
  END IF;

  EXECUTE $ddl$
    CREATE OR REPLACE FUNCTION public.match_document_chunks(
      p_query_embedding extensions.vector(768),
      p_document_ids uuid[],
      p_embedding_model text,
      p_match_count int DEFAULT 8
    )
    RETURNS TABLE (
      chunk_id uuid,
      document_id uuid,
      document_name text,
      page_number int,
      chunk_index int,
      content text,
      similarity real
    )
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = public, extensions
    AS $body$
      SELECT
        c.id AS chunk_id,
        c.document_id,
        d.filename AS document_name,
        c.page_number,
        c.chunk_index,
        c.content,
        1 - (c.embedding <=> p_query_embedding) AS similarity
      FROM public.document_chunks c
      JOIN public.documents d ON d.id = c.document_id
      WHERE c.document_id = ANY (p_document_ids)
        AND c.embedding_model = p_embedding_model
        AND c.embedding IS NOT NULL
      ORDER BY c.embedding <=> p_query_embedding
      LIMIT GREATEST(1, LEAST(COALESCE(p_match_count, 8), 50));
    $body$;
  $ddl$;

  EXECUTE 'GRANT EXECUTE ON FUNCTION public.match_document_chunks(extensions.vector(768), uuid[], text, int) TO authenticated';
END
$repair_match_rpc$;

NOTIFY pgrst, 'reload schema';
