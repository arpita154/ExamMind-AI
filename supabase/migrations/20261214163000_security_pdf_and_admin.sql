/*
  Security, PDF pages, usage limits, and admin aggregates.

  After applying this migration in Supabase:
  1. Open Authentication > Users and change the super admin password.
     Editing this repo does not change an existing account.
  2. Confirm the handle_new_user trigger exists under Database > Triggers.
*/

-- Profile created on signup (client INSERT is blocked by RLS)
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

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en';

-- Audit logs: only admins, via trusted function
DROP POLICY IF EXISTS "insert_audit_logs_any" ON audit_logs;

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

  INSERT INTO audit_logs (actor_id, action, target_id, target_type, result, metadata)
  VALUES (auth.uid(), p_action, p_target_id, p_target_type, p_result, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO log_id;

  RETURN log_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.write_audit_log(text, uuid, text, text, jsonb) TO authenticated;

-- Platform totals for admins (bypasses owner-only RLS safely)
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
    'totalUsers', (SELECT count(*) FROM profiles),
    'activeUsers', (SELECT count(*) FROM profiles WHERE status = 'active'),
    'bannedUsers', (SELECT count(*) FROM profiles WHERE status IN ('banned', 'disabled')),
    'totalDocuments', (SELECT count(*) FROM documents),
    'totalExamProfiles', (SELECT count(*) FROM exam_profiles),
    'totalMockTests', (SELECT count(*) FROM mock_tests),
    'auditLogCount', (SELECT count(*) FROM audit_logs)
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

  UPDATE profiles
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

-- Extracted PDF text for retrieval
CREATE TABLE IF NOT EXISTS document_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_number int NOT NULL,
  content text NOT NULL DEFAULT '',
  UNIQUE (document_id, page_number)
);

ALTER TABLE document_pages ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_document_pages_document_id ON document_pages(document_id);

DROP POLICY IF EXISTS "select_own_document_pages" ON document_pages;
CREATE POLICY "select_own_document_pages" ON document_pages
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM documents
    WHERE documents.id = document_pages.document_id
      AND documents.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "insert_own_document_pages" ON document_pages;
CREATE POLICY "insert_own_document_pages" ON document_pages
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM documents
    WHERE documents.id = document_pages.document_id
      AND documents.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "delete_own_document_pages" ON document_pages;
CREATE POLICY "delete_own_document_pages" ON document_pages
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM documents
    WHERE documents.id = document_pages.document_id
      AND documents.user_id = auth.uid()
  ));

-- Daily Gemini budget (shared project quota)
CREATE TABLE IF NOT EXISTS ai_daily_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  question_count int NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);

ALTER TABLE ai_daily_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_ai_daily_usage" ON ai_daily_usage;
CREATE POLICY "select_own_ai_daily_usage" ON ai_daily_usage
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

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

  INSERT INTO ai_daily_usage (user_id, usage_date, question_count)
  VALUES (auth.uid(), CURRENT_DATE, 1)
  ON CONFLICT (user_id, usage_date)
  DO UPDATE SET question_count = ai_daily_usage.question_count + 1
  RETURNING question_count INTO new_count;

  IF new_count > p_limit THEN
    UPDATE ai_daily_usage
    SET question_count = p_limit
    WHERE user_id = auth.uid() AND usage_date = CURRENT_DATE;
    RETURN -1;
  END IF;

  RETURN p_limit - new_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_ai_credit(int) TO authenticated;

ALTER TABLE exam_profiles ADD COLUMN IF NOT EXISTS exam_date date;

ALTER TABLE flashcard_progress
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
  UPDATE profiles SET language = p_language, updated_at = now() WHERE id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_own_language(text) TO authenticated;
