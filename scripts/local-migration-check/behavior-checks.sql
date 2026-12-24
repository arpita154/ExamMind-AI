-- ============================================================================
-- Behavioural checks for the migration set — LOCAL VALIDATION ONLY
-- ============================================================================
-- Runs after the real migrations (see run.ps1) against the local Postgres
-- container. Every check raises a hard error on failure so the runner reports
-- a non-zero exit code.
--
-- These checks exercise RLS, points triggers, the chat rate limit, resource
-- versioning/review, and the challenge review path. Nothing here is applied
-- to the remote Supabase project.
-- ============================================================================

\set ON_ERROR_STOP on

-- Deterministic ids for the two fake learners.
CREATE OR REPLACE FUNCTION public.__lc_uuid(p_seed text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ('11111111-1111-4111-8111-' || lpad(substr(md5(p_seed), 1, 12), 12, '0'))::uuid;
$$;

-- ---------------------------------------------------------------------------
-- Seed two active learners (profiles rows drive the community profile trigger)
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, created_at, updated_at)
VALUES
  (public.__lc_uuid('student-one'), 'student.one@example.invalid', 'x', now(), now(), now()),
  (public.__lc_uuid('student-two'), 'student.two@example.invalid', 'x', now(), now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, email, role, status)
VALUES
  (public.__lc_uuid('student-one'), 'student.one@example.invalid', 'USER', 'active'),
  (public.__lc_uuid('student-two'), 'student.two@example.invalid', 'USER', 'active')
ON CONFLICT (id) DO UPDATE SET status = 'active';

-- The API role cannot read auth.users (that is the real, correct behaviour),
-- so expose just the seeded admin id through a SECURITY DEFINER helper.
CREATE OR REPLACE FUNCTION public.__lc_admin_id()
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT id FROM auth.users WHERE email = 'admin626@exammind.ai';
$$;

GRANT EXECUTE ON FUNCTION public.__lc_admin_id() TO authenticated;

-- Become the API role so RLS is actually enforced for the checks below.
-- The migrations seed rows as the owner, which bypasses RLS.
SET ROLE authenticated;

DO $body$
DECLARE
  v_student   uuid := public.__lc_uuid('student-one');
  v_student2  uuid := public.__lc_uuid('student-two');
  v_admin     uuid;
  v_problem   uuid;
  v_channel   uuid;
  v_resource  uuid;
  v_challenge uuid;
  v_points    int;
  v_version   int;
  v_status    text;
  v_count     int;
  v_rows      int;
  v_expected  int;
  v_raised    boolean;
BEGIN
  -- 1. Seeded roadmap content -------------------------------------------------
  SELECT count(*) INTO v_count FROM public.dsa_topics;
  IF v_count <> 19 THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: expected 19 A2Z topics, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.dsa_topics WHERE a2z_step IS NULL;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: % topics missing an a2z_step', v_count;
  END IF;

  SELECT count(DISTINCT a2z_step) INTO v_count
  FROM public.dsa_topics
  WHERE a2z_step BETWEEN 1 AND 19;
  IF v_count <> 19 THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: expected 19 distinct a2z_step values 1..19';
  END IF;

  SELECT count(*) INTO v_count FROM public.dsa_problems WHERE is_active;
  IF v_count <> 19 THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: expected 19 active problems, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.community_channels;
  IF v_count < 3 THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: expected 3 seeded channels, found %', v_count;
  END IF;

  SELECT id INTO v_problem FROM public.dsa_problems ORDER BY sort_order LIMIT 1;
  IF v_problem IS NULL THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: no problem rows';
  END IF;

  SELECT id INTO v_channel FROM public.community_channels ORDER BY sort_order LIMIT 1;
  IF v_channel IS NULL THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: no channel rows';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.community_profiles WHERE user_id = v_student) THEN
    RAISE EXCEPTION 'CHECK 1 FAILED: community profile was not auto-created for a new user';
  END IF;

  RAISE NOTICE 'CHECK 1 PASSED: seeds (19 topics/steps, 19 problems, 3 channels, auto profiles)';

  -- 2. Clients cannot write the points ledger ---------------------------------
  v_raised := false;
  BEGIN
    INSERT INTO public.community_points_ledger (user_id, action, points, dedupe_key)
    VALUES (v_student, 'daily_login', 999, 'hand-written-row');
  EXCEPTION WHEN others THEN
    v_raised := true;
  END;

  IF NOT v_raised THEN
    RAISE EXCEPTION 'CHECK 2 FAILED: authenticated insert into the ledger was allowed';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.community_points_ledger
  WHERE user_id = v_student AND dedupe_key = 'hand-written-row';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'CHECK 2 FAILED: hand-written ledger row exists';
  END IF;

  RAISE NOTICE 'CHECK 2 PASSED: points ledger is not client-writable';

  -- 3. Solving a DSA problem awards server-validated points --------------------
  PERFORM set_config('request.jwt.claim.sub', v_student::text, true);

  INSERT INTO public.dsa_progress (user_id, problem_id, status)
  VALUES (v_student, v_problem, 'solved')
  ON CONFLICT (user_id, problem_id) DO UPDATE SET status = 'solved';

  SELECT count(*) INTO v_count
  FROM public.community_points_ledger
  WHERE user_id = v_student AND action = 'dsa_solved';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CHECK 3 FAILED: expected exactly 1 dsa_solved ledger row, found %', v_count;
  END IF;

  SELECT points INTO v_points
  FROM public.community_points_ledger
  WHERE user_id = v_student AND action = 'dsa_solved';
  IF v_points <> 15 THEN
    RAISE EXCEPTION 'CHECK 3 FAILED: dsa_solved should award 15 points, awarded %', v_points;
  END IF;

  -- Re-solving must not double-award (dedupe key).
  UPDATE public.dsa_progress SET status = 'attempted'
  WHERE user_id = v_student AND problem_id = v_problem;
  UPDATE public.dsa_progress SET status = 'solved'
  WHERE user_id = v_student AND problem_id = v_problem;

  SELECT count(*) INTO v_count
  FROM public.community_points_ledger
  WHERE user_id = v_student AND action = 'dsa_solved';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CHECK 3 FAILED: dsa_solved was awarded twice (found % rows)', v_count;
  END IF;

  RAISE NOTICE 'CHECK 3 PASSED: dsa_solved awards 15 points once, dedupes repeats';

  -- 4. Chat rate limit: 5 per 60 seconds ---------------------------------------
  FOR v_count IN 1..5 LOOP
    INSERT INTO public.community_messages (channel_id, user_id, body)
    VALUES (v_channel, v_student, 'local validation message ' || v_count);
  END LOOP;

  v_raised := false;
  BEGIN
    INSERT INTO public.community_messages (channel_id, user_id, body)
    VALUES (v_channel, v_student, 'this sixth message must be rejected');
  EXCEPTION WHEN others THEN
    v_raised := (SQLERRM LIKE '%community_rate_limit%');
    IF NOT v_raised THEN
      RAISE EXCEPTION 'CHECK 4 FAILED: 6th message raised unexpected error %', SQLERRM;
    END IF;
  END;

  IF NOT v_raised THEN
    RAISE EXCEPTION 'CHECK 4 FAILED: 6th message inside 60s was accepted';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.community_messages
  WHERE user_id = v_student AND deleted_at IS NULL;
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'CHECK 4 FAILED: expected 5 stored messages, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.community_points_ledger
  WHERE user_id = v_student AND action = 'community_message';
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'CHECK 4 FAILED: expected 5 community_message ledger rows, found %', v_count;
  END IF;

  RAISE NOTICE 'CHECK 4 PASSED: chat rate limit (5/min) and message points';

  -- 5. RLS: another learner cannot read this learner's progress -----------------
  PERFORM set_config('request.jwt.claim.sub', v_student2::text, true);

  SELECT count(*) INTO v_rows FROM public.dsa_progress WHERE user_id = v_student;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'CHECK 5 FAILED: dsa_progress leaked to another user (% rows)', v_rows;
  END IF;

  SELECT count(*) INTO v_rows FROM public.community_points_ledger WHERE user_id = v_student;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'CHECK 5 FAILED: points ledger leaked to another user (% rows)', v_rows;
  END IF;

  RAISE NOTICE 'CHECK 5 PASSED: RLS hides another learner''s progress and points';

  -- 6. Resources are pending until an admin approves them ------------------------
  PERFORM set_config('request.jwt.claim.sub', v_student::text, true);

  INSERT INTO public.community_resources (owner_id, title, url, description, subject)
  VALUES (v_student, 'Local validation resource', 'https://example.invalid/notes', 'why', 'Testing')
  RETURNING id INTO v_resource;

  SELECT status INTO v_status FROM public.community_resources WHERE id = v_resource;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'CHECK 6 FAILED: new resource should be pending, is %', v_status;
  END IF;

  SELECT current_version INTO v_version FROM public.community_resources WHERE id = v_resource;
  IF v_version <> 1 THEN
    RAISE EXCEPTION 'CHECK 6 FAILED: new resource should be version 1, is %', v_version;
  END IF;

  UPDATE public.community_resources
  SET title = 'Local validation resource (edited)'
  WHERE id = v_resource;

  SELECT current_version INTO v_version FROM public.community_resources WHERE id = v_resource;
  IF v_version <> 2 THEN
    RAISE EXCEPTION 'CHECK 6 FAILED: editing should bump version to 2, got %', v_version;
  END IF;

  SELECT status INTO v_status FROM public.community_resources WHERE id = v_resource;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'CHECK 6 FAILED: editing should reset status to pending, got %', v_status;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.community_resource_versions WHERE resource_id = v_resource;
  IF v_count < 2 THEN
    RAISE EXCEPTION 'CHECK 6 FAILED: expected version history rows, found %', v_count;
  END IF;

  RAISE NOTICE 'CHECK 6 PASSED: resources pending, edits version + reset to pending';

  -- 7. Non-admin review is rejected; admin approval awards points -----------------
  v_raised := false;
  BEGIN
    PERFORM public.review_community_resource(v_resource, true, 'should fail');
  EXCEPTION WHEN others THEN
    v_raised := (SQLERRM LIKE '%not authorized%');
    IF NOT v_raised THEN
      RAISE EXCEPTION 'CHECK 7 FAILED: non-admin review raised unexpected error %', SQLERRM;
    END IF;
  END;

  IF NOT v_raised THEN
    RAISE EXCEPTION 'CHECK 7 FAILED: a non-admin approved a resource';
  END IF;

  SELECT public.__lc_admin_id() INTO v_admin;
  IF v_admin IS NULL THEN
    RAISE EXCEPTION 'CHECK 7 FAILED: seeded super admin not found';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  PERFORM public.review_community_resource(v_resource, true, 'approved in local validation');

  SELECT status INTO v_status FROM public.community_resources WHERE id = v_resource;
  IF v_status <> 'approved' THEN
    RAISE EXCEPTION 'CHECK 7 FAILED: admin approval did not set approved (got %)', v_status;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_student::text, true);

  SELECT count(*) INTO v_count
  FROM public.community_points_ledger
  WHERE user_id = v_student AND action = 'resource_approved';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CHECK 7 FAILED: approved resource should award 10 points once, found %', v_count;
  END IF;

  RAISE NOTICE 'CHECK 7 PASSED: only admins review; approval awards 10 points';

  -- 8. Challenges: join -> submit -> admin approve awards challenge points --------
  SELECT id INTO v_challenge
  FROM public.community_challenges
  WHERE is_active AND starts_at <= now()
  ORDER BY created_at DESC LIMIT 1;

  IF v_challenge IS NULL THEN
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    v_challenge := public.create_community_challenge(
      'Local validation challenge',
      'Created by the local migration check.',
      'easy',
      10,
      now(),
      now() + interval '1 day'
    );
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_student::text, true);

  INSERT INTO public.community_challenge_entries (challenge_id, user_id, status)
  VALUES (v_challenge, v_student, 'joined')
  ON CONFLICT (challenge_id, user_id) DO NOTHING;

  UPDATE public.community_challenge_entries
  SET status = 'submitted',
      solution_url = 'https://example.invalid/solution',
      solution_notes = 'approach summary',
      submitted_at = now()
  WHERE challenge_id = v_challenge AND user_id = v_student;

  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  PERFORM public.review_community_challenge_entry(v_challenge, v_student, true, 'looks good');

  SELECT status INTO v_status
  FROM public.community_challenge_entries
  WHERE challenge_id = v_challenge AND user_id = v_student;
  IF v_status <> 'approved' THEN
    RAISE EXCEPTION 'CHECK 8 FAILED: challenge entry should be approved, got %', v_status;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_student::text, true);

  SELECT count(*) INTO v_count
  FROM public.community_points_ledger
  WHERE user_id = v_student AND action = 'challenge_complete';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CHECK 8 FAILED: challenge approval should award points once, found %', v_count;
  END IF;

  RAISE NOTICE 'CHECK 8 PASSED: challenge join/submit/approve awards points';

  -- 9. Leaderboard is opt-in and exposes handles only --------------------------------
  UPDATE public.community_profiles
  SET leaderboard_opt_in = false
  WHERE user_id = v_student;

  SELECT count(*) INTO v_rows
  FROM public.get_community_leaderboard(10)
  WHERE handle = (SELECT handle FROM public.community_profiles WHERE user_id = v_student);
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'CHECK 9 FAILED: opted-out learner still appears on the leaderboard';
  END IF;

  UPDATE public.community_profiles
  SET leaderboard_opt_in = true
  WHERE user_id = v_student;

  SELECT count(*) INTO v_rows
  FROM public.get_community_leaderboard(10)
  WHERE handle = (SELECT handle FROM public.community_profiles WHERE user_id = v_student);
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'CHECK 9 FAILED: opted-in learner missing from leaderboard';
  END IF;

  -- The leaderboard must not expose email or full name columns.
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'community_profiles'
      AND column_name IN ('email', 'full_name')
  ) THEN
    RAISE EXCEPTION 'CHECK 9 FAILED: community_profiles must not store email or full_name';
  END IF;

  RAISE NOTICE 'CHECK 9 PASSED: leaderboard is opt-in, handles only';

  -- 10. Stats shape ------------------------------------------------------------------
  v_expected := (
    SELECT COALESCE(sum(points), 0)::int
    FROM public.community_points_ledger
    WHERE user_id = v_student
  );

  SELECT (stats->>'totalPoints')::int INTO v_points
  FROM public.get_my_community_stats() stats;

  IF v_points IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'CHECK 10 FAILED: stats total % does not match ledger %', v_points, v_expected;
  END IF;

  RAISE NOTICE 'CHECK 10 PASSED: stats endpoint matches the ledger';

  RAISE NOTICE 'ALL BEHAVIOUR CHECKS PASSED';
END
$body$;

-- Return to the owner so the cleanup below always runs.
RESET ROLE;

-- Clean up the temporary helpers so repeated runs stay idempotent.
DROP FUNCTION IF EXISTS public.__lc_uuid(text);
DROP FUNCTION IF EXISTS public.__lc_admin_id();