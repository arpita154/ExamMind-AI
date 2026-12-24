/*
  Community: privacy-respecting profiles, server-validated points, levels,
  weekly leaderboard, realtime chat, approved resources with version history,
  and admin-reviewed challenges.

  REVIEW BEFORE APPLYING:
  - Additive only. Creates community tables, indexes, triggers, RLS policies,
    three seeded chat channels, and SECURITY DEFINER RPCs.
  - Leaderboard participation is opt-in and uses handles only; emails and full
    names are never returned by the community APIs.
  - Points are awarded by database triggers after real learning actions
    (MCQ attempts, mock tests, flashcard reviews, solved DSA problems, chat
    messages) and by admin-only review RPCs. Clients cannot insert ledger rows.
  - Resource links are private until an admin approves them. Every content edit
    creates a new version and resets the resource to pending review.
  - Chat posting is rate-limited to 5 messages per 60 seconds per account.
  - No third-party content is copied into this migration.

  If PostgREST reports missing community tables, run:
    NOTIFY pgrst, 'reload schema';
  (included at the end of this file).
*/

-- ---------------------------------------------------------------------------
-- Shared updated_at helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_community_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Community profiles (handle only; no email/full name exposure)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  handle text NOT NULL UNIQUE
    CHECK (handle ~ '^[a-z0-9_]{3,24}$'),
  bio text NOT NULL DEFAULT ''
    CHECK (char_length(bio) <= 280),
  leaderboard_opt_in boolean NOT NULL DEFAULT false,
  show_activity boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_community_profiles" ON public.community_profiles;
CREATE POLICY "select_community_profiles" ON public.community_profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_own_community_profile" ON public.community_profiles;
CREATE POLICY "insert_own_community_profile" ON public.community_profiles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "update_own_community_profile" ON public.community_profiles;
CREATE POLICY "update_own_community_profile" ON public.community_profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS trg_community_profiles_updated_at ON public.community_profiles;
CREATE TRIGGER trg_community_profiles_updated_at
  BEFORE UPDATE ON public.community_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_community_updated_at();

GRANT SELECT, INSERT, UPDATE ON public.community_profiles TO authenticated;

-- Create a private handle automatically for every existing/new learner.
CREATE OR REPLACE FUNCTION public.ensure_community_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.community_profiles (user_id, handle)
  VALUES (NEW.id, 'learner_' || substr(md5(NEW.id::text), 1, 12))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

INSERT INTO public.community_profiles (user_id, handle)
SELECT p.id, 'learner_' || substr(md5(p.id::text), 1, 12)
FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_ensure_community_profile ON public.profiles;
CREATE TRIGGER trg_ensure_community_profile
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.ensure_community_profile();

-- ---------------------------------------------------------------------------
-- Points ledger (read-only to its owner; writes only through RPCs/triggers)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_points_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.community_profiles(user_id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN (
    'daily_login',
    'mcq_attempt',
    'mock_test',
    'flashcard_review',
    'dsa_solved',
    'community_message',
    'resource_approved',
    'challenge_complete'
  )),
  points int NOT NULL CHECK (points BETWEEN 1 AND 100),
  kind text NOT NULL DEFAULT 'effort' CHECK (kind IN ('effort', 'performance')),
  dedupe_key text NOT NULL CHECK (char_length(dedupe_key) BETWEEN 1 AND 160),
  source_type text,
  source_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);

ALTER TABLE public.community_points_ledger ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_community_points_user_created
  ON public.community_points_ledger (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_points_created
  ON public.community_points_ledger (created_at DESC);

DROP POLICY IF EXISTS "select_own_community_points" ON public.community_points_ledger;
CREATE POLICY "select_own_community_points" ON public.community_points_ledger
  FOR SELECT TO authenticated USING (user_id = auth.uid());

GRANT SELECT ON public.community_points_ledger TO authenticated;

-- Internal award helper. Execute is revoked from clients; only SECURITY
-- DEFINER functions below can call it.
CREATE OR REPLACE FUNCTION public.award_community_points_for(
  p_user_id uuid,
  p_action text,
  p_points int,
  p_kind text,
  p_dedupe_key text,
  p_source_type text DEFAULT NULL,
  p_source_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted int := 0;
  v_total bigint := 0;
  v_awarded int := 0;
BEGIN
  IF p_points < 1 OR p_points > 100 THEN
    RAISE EXCEPTION 'invalid points award';
  END IF;
  IF p_kind NOT IN ('effort', 'performance') THEN
    RAISE EXCEPTION 'invalid points kind';
  END IF;

  INSERT INTO public.community_points_ledger (
    user_id, action, points, kind, dedupe_key, source_type, source_id, metadata
  ) VALUES (
    p_user_id, p_action, p_points, p_kind, p_dedupe_key,
    p_source_type, p_source_id, COALESCE(p_metadata, '{}'::jsonb)
  )
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted > 0 THEN
    v_awarded := p_points;
  END IF;

  SELECT COALESCE(sum(points), 0) INTO v_total
  FROM public.community_points_ledger
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'awarded', v_awarded,
    'total', v_total,
    'deduped', v_inserted = 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.award_community_points_for(uuid, text, int, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Level helpers (derived only from real stored data).
CREATE OR REPLACE FUNCTION public.community_effort_level(p_points int)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_points, 0) >= 600 THEN 'Leader'
    WHEN COALESCE(p_points, 0) >= 300 THEN 'Scholar'
    WHEN COALESCE(p_points, 0) >= 150 THEN 'Achiever'
    WHEN COALESCE(p_points, 0) >= 50 THEN 'Builder'
    WHEN COALESCE(p_points, 0) >= 1 THEN 'Starter'
    ELSE 'Newcomer'
  END;
$$;

CREATE OR REPLACE FUNCTION public.community_performance_level(p_score numeric)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_score IS NULL THEN 'Unrated'
    WHEN p_score >= 90 THEN 'Top performer'
    WHEN p_score >= 80 THEN 'Advanced'
    WHEN p_score >= 65 THEN 'Strong'
    WHEN p_score >= 50 THEN 'Developing'
    ELSE 'Foundation'
  END;
$$;

-- Weighted accuracy across real MCQ attempts and completed mock tests.
-- Direct execution is blocked; leaderboard/stats RPCs call it internally.
CREATE OR REPLACE FUNCTION public.community_performance_score(p_user_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mcq_count bigint := 0;
  v_mcq_correct bigint := 0;
  v_test_count bigint := 0;
  v_score numeric := 0;
  v_marks numeric := 0;
  v_mcq_pct numeric;
  v_test_pct numeric;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE is_correct)
    INTO v_mcq_count, v_mcq_correct
  FROM public.mcq_attempts
  WHERE user_id = p_user_id;

  SELECT count(*), COALESCE(sum(score), 0), COALESCE(sum(total_marks), 0)
    INTO v_test_count, v_score, v_marks
  FROM public.test_results
  WHERE user_id = p_user_id;

  IF v_mcq_count > 0 THEN
    v_mcq_pct := (v_mcq_correct::numeric * 100) / v_mcq_count;
  END IF;

  IF v_marks > 0 THEN
    v_test_pct := (v_score * 100) / v_marks;
  END IF;

  IF v_mcq_pct IS NULL AND v_test_pct IS NULL THEN
    RETURN NULL;
  END IF;
  IF v_mcq_pct IS NULL THEN
    RETURN round(v_test_pct, 1);
  END IF;
  IF v_test_pct IS NULL THEN
    RETURN round(v_mcq_pct, 1);
  END IF;

  RETURN round(
    ((v_mcq_pct * v_mcq_count) + (v_test_pct * v_test_count))
    / (v_mcq_count + v_test_count),
    1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.community_performance_score(uuid) FROM PUBLIC, anon, authenticated;

-- Public claim endpoint. Source records are ownership-checked before points
-- are written. Caps prevent unbounded farming.
CREATE OR REPLACE FUNCTION public.claim_community_points(
  p_action text,
  p_source_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_status text;
  v_points int;
  v_kind text := 'effort';
  v_dedupe text;
  v_source_type text;
  v_source_id text;
  v_cap int;
  v_count int := 0;
  v_total bigint := 0;
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_ok boolean := false;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('awarded', 0, 'total', 0, 'reason', 'not authenticated');
  END IF;

  SELECT status INTO v_status FROM public.profiles WHERE id = v_user;
  IF v_status IS DISTINCT FROM 'active' THEN
    RETURN jsonb_build_object('awarded', 0, 'total', 0, 'reason', 'account not active');
  END IF;

  IF p_action = 'daily_login' THEN
    v_points := 5;
    v_dedupe := 'daily_login:' || v_today::text;

  ELSIF p_action = 'mcq_attempt' THEN
    IF p_source_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.mcq_attempts WHERE id = p_source_id AND user_id = v_user
    ) THEN
      RAISE EXCEPTION 'invalid mcq attempt';
    END IF;
    v_points := 2;
    v_cap := 20;
    v_dedupe := 'mcq_attempt:' || p_source_id::text;
    v_source_type := 'mcq_attempt';
    v_source_id := p_source_id::text;

  ELSIF p_action = 'mock_test' THEN
    IF p_source_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.test_results WHERE id = p_source_id AND user_id = v_user
    ) THEN
      RAISE EXCEPTION 'invalid mock test result';
    END IF;
    v_points := 20;
    v_cap := 3;
    v_dedupe := 'mock_test:' || p_source_id::text;
    v_source_type := 'test_result';
    v_source_id := p_source_id::text;

  ELSIF p_action = 'flashcard_review' THEN
    IF p_source_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.flashcard_progress
      WHERE user_id = v_user
        AND flashcard_id = p_source_id
        AND reviewed_at >= date_trunc('day', now())
    ) THEN
      RAISE EXCEPTION 'invalid flashcard review';
    END IF;
    v_points := 1;
    v_cap := 15;
    v_dedupe := 'flashcard_review:' || p_source_id::text || ':' || v_today::text;
    v_source_type := 'flashcard';
    v_source_id := p_source_id::text;

  ELSIF p_action = 'dsa_solved' THEN
    IF to_regclass('public.dsa_progress') IS NULL THEN
      RETURN jsonb_build_object('awarded', 0, 'total', 0, 'reason', 'DSA tables not installed');
    END IF;
    IF p_source_id IS NULL THEN
      RAISE EXCEPTION 'invalid DSA problem';
    END IF;
    EXECUTE
      'SELECT EXISTS (SELECT 1 FROM public.dsa_progress WHERE user_id = $1 AND problem_id = $2 AND status = ''solved'')'
      INTO v_ok
      USING v_user, p_source_id;
    IF NOT v_ok THEN
      RAISE EXCEPTION 'DSA problem is not solved';
    END IF;
    v_points := 15;
    v_dedupe := 'dsa_solved:' || p_source_id::text;
    v_source_type := 'dsa_problem';
    v_source_id := p_source_id::text;

  ELSIF p_action = 'community_message' THEN
    IF p_source_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.community_messages WHERE id = p_source_id AND user_id = v_user
    ) THEN
      RAISE EXCEPTION 'invalid community message';
    END IF;
    v_points := 1;
    v_cap := 5;
    v_dedupe := 'community_message:' || p_source_id::text;
    v_source_type := 'community_message';
    v_source_id := p_source_id::text;

  ELSIF p_action = 'resource_approved' THEN
    IF p_source_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.community_resources
      WHERE id = p_source_id AND owner_id = v_user AND status = 'approved'
    ) THEN
      RAISE EXCEPTION 'resource is not approved';
    END IF;
    v_points := 10;
    v_dedupe := 'resource_approved:' || p_source_id::text;
    v_source_type := 'community_resource';
    v_source_id := p_source_id::text;

  ELSIF p_action = 'challenge_complete' THEN
    IF p_source_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.community_challenge_entries
      WHERE challenge_id = p_source_id AND user_id = v_user AND status = 'approved'
    ) THEN
      RAISE EXCEPTION 'challenge is not approved';
    END IF;
    v_points := 20;
    v_dedupe := 'challenge_complete:' || p_source_id::text;
    v_source_type := 'community_challenge';
    v_source_id := p_source_id::text;

  ELSE
    RAISE EXCEPTION 'invalid points action';
  END IF;

  IF v_cap IS NOT NULL THEN
    SELECT count(*) INTO v_count
    FROM public.community_points_ledger
    WHERE user_id = v_user
      AND action = p_action
      AND created_at >= date_trunc('day', now());

    IF v_count >= v_cap THEN
      SELECT COALESCE(sum(points), 0) INTO v_total
      FROM public.community_points_ledger
      WHERE user_id = v_user;
      RETURN jsonb_build_object(
        'awarded', 0,
        'total', v_total,
        'reason', 'daily cap reached'
      );
    END IF;
  END IF;

  RETURN public.award_community_points_for(
    v_user,
    p_action,
    v_points,
    v_kind,
    v_dedupe,
    v_source_type,
    v_source_id,
    '{}'::jsonb
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_community_points(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_community_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_handle text;
  v_opt_in boolean := false;
  v_week bigint := 0;
  v_total bigint := 0;
  v_performance numeric;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT handle, leaderboard_opt_in INTO v_handle, v_opt_in
  FROM public.community_profiles
  WHERE user_id = v_user;

  SELECT COALESCE(sum(points), 0) INTO v_week
  FROM public.community_points_ledger
  WHERE user_id = v_user
    AND created_at >= date_trunc('week', now());

  SELECT COALESCE(sum(points), 0) INTO v_total
  FROM public.community_points_ledger
  WHERE user_id = v_user;

  v_performance := public.community_performance_score(v_user);

  RETURN jsonb_build_object(
    'handle', v_handle,
    'leaderboardOptIn', v_opt_in,
    'weeklyPoints', v_week,
    'totalPoints', v_total,
    'effortLevel', public.community_effort_level(v_total::int),
    'performanceScore', v_performance,
    'performanceLevel', public.community_performance_level(v_performance)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_community_stats() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_community_leaderboard(p_limit int DEFAULT 10)
RETURNS TABLE (
  rank bigint,
  handle text,
  weekly_points bigint,
  total_points bigint,
  effort_level text,
  performance_score numeric,
  performance_level text,
  is_me boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  RETURN QUERY
  WITH weekly AS (
    SELECT l.user_id, COALESCE(sum(l.points), 0)::bigint AS points
    FROM public.community_points_ledger l
    WHERE l.created_at >= date_trunc('week', now())
    GROUP BY l.user_id
  ),
  totals AS (
    SELECT l.user_id, COALESCE(sum(l.points), 0)::bigint AS points
    FROM public.community_points_ledger l
    GROUP BY l.user_id
  ),
  visible AS (
    SELECT
      cp.user_id,
      cp.handle,
      COALESCE(w.points, 0)::bigint AS weekly_points,
      COALESCE(t.points, 0)::bigint AS total_points,
      public.community_performance_score(cp.user_id) AS performance_score
    FROM public.community_profiles cp
    JOIN public.profiles p ON p.id = cp.user_id AND p.status = 'active'
    LEFT JOIN weekly w ON w.user_id = cp.user_id
    LEFT JOIN totals t ON t.user_id = cp.user_id
    WHERE cp.leaderboard_opt_in = true
  )
  SELECT
    row_number() OVER (ORDER BY v.weekly_points DESC, v.total_points DESC, v.handle)::bigint,
    v.handle,
    v.weekly_points,
    v.total_points,
    public.community_effort_level(v.total_points::int),
    v.performance_score,
    public.community_performance_level(v.performance_score),
    v.user_id = auth.uid()
  FROM visible v
  ORDER BY v.weekly_points DESC, v.total_points DESC, v.handle
  LIMIT greatest(1, least(COALESCE(p_limit, 10), 50));
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_community_leaderboard(int) TO authenticated;

-- ---------------------------------------------------------------------------
-- Chat channels and messages (rate-limited; realtime enabled below)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 60),
  description text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_channels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_community_channels" ON public.community_channels;
CREATE POLICY "select_community_channels" ON public.community_channels
  FOR SELECT TO authenticated USING (is_active OR public.is_admin());

GRANT SELECT ON public.community_channels TO authenticated;

INSERT INTO public.community_channels (slug, name, description, sort_order)
VALUES
  ('general', 'General', 'Introductions, study habits, and everyday questions.', 10),
  ('exam-prep', 'Exam Prep', 'Share strategies, resources, and revision plans.', 20),
  ('dsa', 'DSA Practice', 'Discuss approaches and learn from each other. Do not post full solutions to active challenges.', 30)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

CREATE TABLE IF NOT EXISTS public.community_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.community_channels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.community_profiles(user_id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.community_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_community_messages_channel_created
  ON public.community_messages (channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_messages_user_created
  ON public.community_messages (user_id, created_at DESC);

DROP POLICY IF EXISTS "select_community_messages" ON public.community_messages;
CREATE POLICY "select_community_messages" ON public.community_messages
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL OR public.is_admin());

DROP POLICY IF EXISTS "insert_own_community_messages" ON public.community_messages;
CREATE POLICY "insert_own_community_messages" ON public.community_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.community_channels c
      WHERE c.id = channel_id AND c.is_active
    )
  );

GRANT SELECT, INSERT ON public.community_messages TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_community_message_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.body := trim(NEW.body);
  IF char_length(NEW.body) = 0 THEN
    RAISE EXCEPTION 'community_message_empty';
  END IF;

  IF (
    SELECT count(*)
    FROM public.community_messages
    WHERE user_id = NEW.user_id
      AND created_at > now() - interval '60 seconds'
  ) >= 5 THEN
    RAISE EXCEPTION 'community_rate_limit';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = NEW.user_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'community_account_inactive';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_community_message_rules() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_message_rules ON public.community_messages;
CREATE TRIGGER trg_community_message_rules
  BEFORE INSERT ON public.community_messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_community_message_rules();

DROP TRIGGER IF EXISTS trg_community_message_updated_at ON public.community_messages;
-- Messages are immutable in this release; no updated_at column is needed.

-- Realtime: only new rows are consumed by the app.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'community_messages'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.community_messages';
    END IF;
  END IF;
END;
$$;

ALTER TABLE public.community_messages REPLICA IDENTITY FULL;

-- ---------------------------------------------------------------------------
-- Community resources (approved links with version history)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.community_profiles(user_id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  url text NOT NULL CHECK (url ~* '^https?://'),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  subject text NOT NULL DEFAULT 'General' CHECK (char_length(subject) <= 80),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  current_version int NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  review_note text NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 1000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_resources ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_community_resources_status
  ON public.community_resources (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_resources_owner
  ON public.community_resources (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_resources_subject
  ON public.community_resources (subject);

DROP POLICY IF EXISTS "select_community_resources" ON public.community_resources;
CREATE POLICY "select_community_resources" ON public.community_resources
  FOR SELECT TO authenticated
  USING (status = 'approved' OR owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "insert_own_community_resources" ON public.community_resources;
CREATE POLICY "insert_own_community_resources" ON public.community_resources
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND status = 'pending'
    AND current_version = 1
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS "update_own_community_resources" ON public.community_resources;
CREATE POLICY "update_own_community_resources" ON public.community_resources
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "delete_own_community_resources" ON public.community_resources;
CREATE POLICY "delete_own_community_resources" ON public.community_resources
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid() AND status <> 'approved');

GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_resources TO authenticated;

CREATE TABLE IF NOT EXISTS public.community_resource_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL REFERENCES public.community_resources(id) ON DELETE CASCADE,
  version int NOT NULL CHECK (version >= 1),
  title text NOT NULL,
  url text NOT NULL,
  description text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT 'General',
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resource_id, version)
);

ALTER TABLE public.community_resource_versions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_community_resource_versions_resource
  ON public.community_resource_versions (resource_id, version DESC);

DROP POLICY IF EXISTS "select_community_resource_versions" ON public.community_resource_versions;
CREATE POLICY "select_community_resource_versions" ON public.community_resource_versions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.community_resources r
      WHERE r.id = resource_id
        AND (r.status = 'approved' OR r.owner_id = auth.uid() OR public.is_admin())
    )
  );

GRANT SELECT ON public.community_resource_versions TO authenticated;

CREATE OR REPLACE FUNCTION public.community_resource_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.title := trim(NEW.title);
  NEW.description := trim(COALESCE(NEW.description, ''));
  NEW.subject := COALESCE(NULLIF(trim(NEW.subject), ''), 'General');

  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    NEW.current_version := 1;
    NEW.review_note := '';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  ELSIF NEW.title IS DISTINCT FROM OLD.title
    OR NEW.url IS DISTINCT FROM OLD.url
    OR NEW.description IS DISTINCT FROM OLD.description
    OR NEW.subject IS DISTINCT FROM OLD.subject THEN
    NEW.current_version := OLD.current_version + 1;
    NEW.status := 'pending';
    NEW.review_note := '';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  ELSE
    NEW.current_version := OLD.current_version;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_resource_before_write() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.community_resource_after_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.current_version <> OLD.current_version THEN
    INSERT INTO public.community_resource_versions (
      resource_id, version, title, url, description, subject, submitted_by
    ) VALUES (
      NEW.id, NEW.current_version, NEW.title, NEW.url, NEW.description, NEW.subject, NEW.owner_id
    )
    ON CONFLICT (resource_id, version) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_resource_after_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_resource_before_write ON public.community_resources;
CREATE TRIGGER trg_community_resource_before_write
  BEFORE INSERT OR UPDATE ON public.community_resources
  FOR EACH ROW EXECUTE FUNCTION public.community_resource_before_write();

DROP TRIGGER IF EXISTS trg_community_resource_after_write ON public.community_resources;
CREATE TRIGGER trg_community_resource_after_write
  AFTER INSERT OR UPDATE ON public.community_resources
  FOR EACH ROW EXECUTE FUNCTION public.community_resource_after_write();

CREATE OR REPLACE FUNCTION public.review_community_resource(
  p_resource_id uuid,
  p_approve boolean,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  UPDATE public.community_resources
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = COALESCE(p_note, ''),
      updated_at = now()
  WHERE id = p_resource_id
  RETURNING owner_id INTO v_owner;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'resource not found';
  END IF;

  IF p_approve THEN
    PERFORM public.award_community_points_for(
      v_owner,
      'resource_approved',
      10,
      'effort',
      'resource_approved:' || p_resource_id::text,
      'community_resource',
      p_resource_id::text,
      jsonb_build_object('resourceId', p_resource_id)
    );
  END IF;

  PERFORM public.write_audit_log(
    'review_community_resource',
    p_resource_id,
    'community_resource',
    'success',
    jsonb_build_object('approved', p_approve)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.review_community_resource(uuid, boolean, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Challenges (admin-created, member submissions, admin review)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 2000),
  difficulty text NOT NULL DEFAULT 'medium'
    CHECK (difficulty IN ('easy', 'medium', 'hard')),
  points int NOT NULL DEFAULT 20 CHECK (points BETWEEN 5 AND 100),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

ALTER TABLE public.community_challenges ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_community_challenges_active
  ON public.community_challenges (is_active, starts_at, ends_at);

DROP POLICY IF EXISTS "select_community_challenges" ON public.community_challenges;
CREATE POLICY "select_community_challenges" ON public.community_challenges
  FOR SELECT TO authenticated USING (is_active OR public.is_admin());

DROP POLICY IF EXISTS "admin_manage_community_challenges" ON public.community_challenges;
CREATE POLICY "admin_manage_community_challenges" ON public.community_challenges
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.community_challenges TO authenticated;

DROP TRIGGER IF EXISTS trg_community_challenges_updated_at ON public.community_challenges;
CREATE TRIGGER trg_community_challenges_updated_at
  BEFORE UPDATE ON public.community_challenges
  FOR EACH ROW EXECUTE FUNCTION public.set_community_updated_at();

CREATE TABLE IF NOT EXISTS public.community_challenge_entries (
  challenge_id uuid NOT NULL REFERENCES public.community_challenges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.community_profiles(user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'joined'
    CHECK (status IN ('joined', 'submitted', 'approved', 'rejected')),
  solution_url text CHECK (solution_url IS NULL OR solution_url ~* '^https?://'),
  solution_notes text NOT NULL DEFAULT '' CHECK (char_length(solution_notes) <= 2000),
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id)
);

ALTER TABLE public.community_challenge_entries ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_community_challenge_entries_user
  ON public.community_challenge_entries (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_challenge_entries_status
  ON public.community_challenge_entries (status, submitted_at DESC);

DROP POLICY IF EXISTS "select_own_community_challenge_entries" ON public.community_challenge_entries;
CREATE POLICY "select_own_community_challenge_entries" ON public.community_challenge_entries
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "insert_own_community_challenge_entries" ON public.community_challenge_entries;
CREATE POLICY "insert_own_community_challenge_entries" ON public.community_challenge_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'joined'
    AND EXISTS (
      SELECT 1 FROM public.community_challenges c
      WHERE c.id = challenge_id
        AND c.is_active
        AND c.starts_at <= now()
        AND (c.ends_at IS NULL OR c.ends_at > now())
    )
  );

DROP POLICY IF EXISTS "update_own_community_challenge_entries" ON public.community_challenge_entries;
CREATE POLICY "update_own_community_challenge_entries" ON public.community_challenge_entries
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND status IN ('joined', 'submitted'))
  WITH CHECK (user_id = auth.uid() AND status IN ('joined', 'submitted'));

DROP POLICY IF EXISTS "delete_own_community_challenge_entries" ON public.community_challenge_entries;
CREATE POLICY "delete_own_community_challenge_entries" ON public.community_challenge_entries
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND status <> 'approved');

GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_challenge_entries TO authenticated;

DROP TRIGGER IF EXISTS trg_community_challenge_entries_updated_at ON public.community_challenge_entries;
CREATE TRIGGER trg_community_challenge_entries_updated_at
  BEFORE UPDATE ON public.community_challenge_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_community_updated_at();

CREATE OR REPLACE FUNCTION public.create_community_challenge(
  p_title text,
  p_description text,
  p_difficulty text,
  p_points int,
  p_starts_at timestamptz,
  p_ends_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF char_length(trim(COALESCE(p_title, ''))) NOT BETWEEN 1 AND 160 THEN
    RAISE EXCEPTION 'invalid title';
  END IF;
  IF char_length(trim(COALESCE(p_description, ''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'invalid description';
  END IF;
  IF p_difficulty NOT IN ('easy', 'medium', 'hard') THEN
    RAISE EXCEPTION 'invalid difficulty';
  END IF;
  IF p_points NOT BETWEEN 5 AND 100 THEN
    RAISE EXCEPTION 'invalid points';
  END IF;
  IF p_ends_at IS NOT NULL AND p_ends_at <= p_starts_at THEN
    RAISE EXCEPTION 'invalid end date';
  END IF;

  INSERT INTO public.community_challenges (
    title, description, difficulty, points, starts_at, ends_at, created_by
  ) VALUES (
    trim(p_title), trim(p_description), p_difficulty, p_points,
    p_starts_at, p_ends_at, auth.uid()
  )
  RETURNING id INTO v_id;

  PERFORM public.write_audit_log(
    'create_community_challenge',
    v_id,
    'community_challenge',
    'success',
    jsonb_build_object('title', trim(p_title), 'points', p_points)
  );

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_community_challenge(text, text, text, int, timestamptz, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_community_challenge_entry(
  p_challenge_id uuid,
  p_user_id uuid,
  p_approve boolean,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_points int;
  v_challenge_title text;
  v_user uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT points, title INTO v_points, v_challenge_title
  FROM public.community_challenges
  WHERE id = p_challenge_id;

  IF v_challenge_title IS NULL THEN
    RAISE EXCEPTION 'challenge not found';
  END IF;

  UPDATE public.community_challenge_entries
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = COALESCE(p_note, ''),
      updated_at = now()
  WHERE challenge_id = p_challenge_id
    AND user_id = p_user_id
  RETURNING user_id INTO v_user;

  IF v_user IS NULL THEN
    RAISE EXCEPTION 'challenge entry not found';
  END IF;

  IF p_approve THEN
    PERFORM public.award_community_points_for(
      v_user,
      'challenge_complete',
      v_points,
      'effort',
      'challenge_complete:' || p_challenge_id::text || ':' || v_user::text,
      'community_challenge',
      p_challenge_id::text,
      jsonb_build_object('challengeId', p_challenge_id, 'title', v_challenge_title)
    );
  END IF;

  PERFORM public.write_audit_log(
    'review_community_challenge_entry',
    p_challenge_id,
    'community_challenge',
    'success',
    jsonb_build_object('userId', p_user_id, 'approved', p_approve)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.review_community_challenge_entry(uuid, uuid, boolean, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Automatic points from real actions (never client-authored ledger rows)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.community_award_mcq_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.claim_community_points('mcq_attempt', NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'community points (mcq): %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_award_mcq_points() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_award_mcq ON public.mcq_attempts;
CREATE TRIGGER trg_community_award_mcq
  AFTER INSERT ON public.mcq_attempts
  FOR EACH ROW EXECUTE FUNCTION public.community_award_mcq_points();

CREATE OR REPLACE FUNCTION public.community_award_mock_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.claim_community_points('mock_test', NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'community points (mock): %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_award_mock_points() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_award_mock ON public.test_results;
CREATE TRIGGER trg_community_award_mock
  AFTER INSERT ON public.test_results
  FOR EACH ROW EXECUTE FUNCTION public.community_award_mock_points();

CREATE OR REPLACE FUNCTION public.community_award_flashcard_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.claim_community_points('flashcard_review', NEW.flashcard_id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'community points (flashcard): %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_award_flashcard_points() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_award_flashcard ON public.flashcard_progress;
CREATE TRIGGER trg_community_award_flashcard
  AFTER INSERT OR UPDATE ON public.flashcard_progress
  FOR EACH ROW EXECUTE FUNCTION public.community_award_flashcard_points();

CREATE OR REPLACE FUNCTION public.community_award_message_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.claim_community_points('community_message', NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'community points (message): %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_award_message_points() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_award_message ON public.community_messages;
CREATE TRIGGER trg_community_award_message
  AFTER INSERT ON public.community_messages
  FOR EACH ROW EXECUTE FUNCTION public.community_award_message_points();

-- DSA is an optional earlier migration; only attach when its table exists.
CREATE OR REPLACE FUNCTION public.community_award_dsa_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'solved' THEN
    BEGIN
      PERFORM public.claim_community_points('dsa_solved', NEW.problem_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'community points (dsa): %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.community_award_dsa_points() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.dsa_progress') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_community_award_dsa ON public.dsa_progress';
    EXECUTE 'CREATE TRIGGER trg_community_award_dsa AFTER INSERT OR UPDATE OF status ON public.dsa_progress FOR EACH ROW EXECUTE FUNCTION public.community_award_dsa_points()';
  END IF;
END;
$$;

-- Ask PostgREST to reload its schema cache after applying.
NOTIFY pgrst, 'reload schema';
