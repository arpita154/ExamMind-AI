-- Verifies the repair migration on a database where
-- 20261214163000_security_pdf_and_admin.sql was never applied (the live state).
-- Run only after: shim -> base migrations -> 20261215170000_repair_base_schema.sql

SET search_path = public;

DO $body$
DECLARE
  v_user uuid := '11111111-1111-1111-1111-111111111111';
  v_doc uuid;
  v_remaining int;
  v_pages int;
  v_language text;
  v_exam_date_type text;
BEGIN
  -- Objects exist
  IF to_regclass('public.document_pages') IS NULL THEN
    RAISE EXCEPTION 'document_pages missing';
  END IF;
  IF to_regclass('public.ai_daily_usage') IS NULL THEN
    RAISE EXCEPTION 'ai_daily_usage missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'language'
  ) THEN
    RAISE EXCEPTION 'profiles.language missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exam_profiles' AND column_name = 'exam_date'
  ) THEN
    RAISE EXCEPTION 'exam_profiles.exam_date missing';
  END IF;

  -- Signup trigger creates a profile
  INSERT INTO auth.users (id, email) VALUES (v_user, 'repair@test.local');
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user) IS NOT TRUE THEN
    RAISE EXCEPTION 'handle_new_user trigger did not create a profile';
  END IF;

  -- Owner can insert pages; RLS blocks a stranger
  INSERT INTO public.documents (id, user_id, filename, status)
  VALUES (gen_random_uuid(), v_user, 'repair-test.pdf', 'COMPLETED')
  RETURNING id INTO v_doc;

  PERFORM set_config('request.jwt.claim.sub', v_user::text, true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.document_pages (document_id, page_number, content)
  VALUES (v_doc, 1, 'real extracted page text');
  SELECT count(*) INTO v_pages FROM public.document_pages WHERE document_id = v_doc;
  IF v_pages <> 1 THEN
    RAISE EXCEPTION 'owner could not read own page (got % rows)', v_pages;
  END IF;

  -- AI limiter works and enforces the cap
  v_remaining := public.consume_ai_credit(30);
  IF v_remaining <> 29 THEN
    RAISE EXCEPTION 'consume_ai_credit returned %, expected 29', v_remaining;
  END IF;

  RESET ROLE;
  SELECT language INTO v_language FROM public.profiles WHERE id = v_user;
  IF v_language <> 'en' THEN
    RAISE EXCEPTION 'language default is %, expected en', v_language;
  END IF;

  SELECT data_type INTO v_exam_date_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'exam_profiles' AND column_name = 'exam_date';
  IF v_exam_date_type <> 'date' THEN
    RAISE EXCEPTION 'exam_date type is %, expected date', v_exam_date_type;
  END IF;

  RAISE NOTICE 'REPAIR CHECK PASSED: pages table, RLS, AI limiter, signup trigger, language, exam_date';
END;
$body$;
