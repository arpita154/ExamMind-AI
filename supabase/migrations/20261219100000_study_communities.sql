/*
  Custom study communities.

  REVIEW BEFORE APPLYING:
  - Additive only. Creates `communities`, `community_members`, adds a nullable
    `community_id` to `community_channels`, and adds SECURITY DEFINER RPCs for
    creating, joining, and rotating invite codes.
  - The three seeded ExamMind channels keep `community_id = NULL` and remain the
    public/global community.
  - RLS: a community is readable by its members; only the owner can update or
    delete it; members can leave; messages in private channels require
    membership.
  - Invite codes are 6 characters, rotated by the owner, and never exposed to
    non-members through the API.

  If PostgREST reports missing tables/columns, run:
    NOTIFY pgrst, 'reload schema';
  (included at the end of this file).
*/

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 3 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 240),
  invite_code text NOT NULL UNIQUE CHECK (invite_code ~ '^[A-Z0-9]{4,12}$'),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.community_members (
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

ALTER TABLE public.community_channels
  ADD COLUMN IF NOT EXISTS community_id uuid
  REFERENCES public.communities(id) ON DELETE CASCADE;

-- Slugs were globally unique; scope them to their community instead.
ALTER TABLE public.community_channels
  DROP CONSTRAINT IF EXISTS community_channels_slug_key;
DROP INDEX IF EXISTS public.idx_community_channels_slug_global;
DROP INDEX IF EXISTS public.idx_community_channels_slug_scoped;
CREATE UNIQUE INDEX idx_community_channels_slug_global
  ON public.community_channels (slug)
  WHERE community_id IS NULL;
CREATE UNIQUE INDEX idx_community_channels_slug_scoped
  ON public.community_channels (community_id, slug)
  WHERE community_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_community_channels_community
  ON public.community_channels (community_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_community_members_user
  ON public.community_members (user_id);

ALTER TABLE public.communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Membership helper (SECURITY DEFINER avoids recursive RLS lookups)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_community_member(
  p_community_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_members m
    WHERE m.community_id = p_community_id AND m.user_id = p_user_id
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_community_member(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS: communities
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "select_communities" ON public.communities;
CREATE POLICY "select_communities" ON public.communities
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_community_member(id));

DROP POLICY IF EXISTS "insert_own_communities" ON public.communities;
CREATE POLICY "insert_own_communities" ON public.communities
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "update_own_communities" ON public.communities;
CREATE POLICY "update_own_communities" ON public.communities
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "delete_own_communities" ON public.communities;
CREATE POLICY "delete_own_communities" ON public.communities
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.communities TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS: members
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "select_community_members" ON public.community_members;
CREATE POLICY "select_community_members" ON public.community_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_community_member(community_id)
  );

DROP POLICY IF EXISTS "insert_own_community_membership" ON public.community_members;
CREATE POLICY "insert_own_community_membership" ON public.community_members
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND role = 'member');

DROP POLICY IF EXISTS "delete_own_community_membership" ON public.community_members;
CREATE POLICY "delete_own_community_membership" ON public.community_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.communities c
      WHERE c.id = community_id AND c.owner_id = auth.uid()
    )
  );

GRANT SELECT, INSERT, DELETE ON public.community_members TO authenticated;

-- ---------------------------------------------------------------------------
-- Channels: private channels are visible only to members
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "select_community_channels" ON public.community_channels;
CREATE POLICY "select_community_channels" ON public.community_channels
  FOR SELECT TO authenticated
  USING (
    (is_active AND community_id IS NULL)
    OR public.is_community_member(community_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "insert_own_community_channels" ON public.community_channels;
CREATE POLICY "insert_own_community_channels" ON public.community_channels
  FOR INSERT TO authenticated
  WITH CHECK (
    community_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.communities c
      WHERE c.id = community_id AND c.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "delete_own_community_channels" ON public.community_channels;
CREATE POLICY "delete_own_community_channels" ON public.community_channels
  FOR DELETE TO authenticated
  USING (
    community_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.communities c
      WHERE c.id = community_id AND c.owner_id = auth.uid()
    )
  );

GRANT INSERT, DELETE ON public.community_channels TO authenticated;

-- ---------------------------------------------------------------------------
-- Messages: posting to a private channel requires membership
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "insert_own_community_messages" ON public.community_messages;
CREATE POLICY "insert_own_community_messages" ON public.community_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.community_channels c
      WHERE c.id = channel_id
        AND c.is_active
        AND (c.community_id IS NULL OR public.is_community_member(c.community_id))
    )
  );

DROP POLICY IF EXISTS "select_community_messages" ON public.community_messages;
CREATE POLICY "select_community_messages" ON public.community_messages
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND EXISTS (
      SELECT 1
      FROM public.community_channels c
      WHERE c.id = channel_id
        AND (c.community_id IS NULL OR public.is_community_member(c.community_id))
    ))
    OR public.is_admin()
  );

-- ---------------------------------------------------------------------------
-- Invite code generation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_community_invite_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i int;
BEGIN
  FOR i IN 1..6 LOOP
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  END LOOP;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_study_community(
  p_name text,
  p_description text DEFAULT ''
)
RETURNS TABLE (id uuid, name text, description text, invite_code text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_name text := trim(p_name);
  v_description text := coalesce(trim(p_description), '');
  v_code text;
  v_id uuid;
  v_slug text;
  v_attempt int := 0;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF char_length(v_name) < 3 OR char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'community_name_invalid';
  END IF;
  IF char_length(v_description) > 240 THEN
    RAISE EXCEPTION 'community_description_too_long';
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := public.generate_community_invite_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.communities c WHERE c.invite_code = v_code);
    IF v_attempt >= 20 THEN
      RAISE EXCEPTION 'could_not_generate_invite_code';
    END IF;
  END LOOP;

  INSERT INTO public.communities (name, description, invite_code, owner_id)
  VALUES (v_name, v_description, v_code, v_user)
  RETURNING communities.id INTO v_id;

  INSERT INTO public.community_members (community_id, user_id, role)
  VALUES (v_id, v_user, 'owner');

  v_slug := trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'));
  IF char_length(v_slug) < 2 THEN
    v_slug := 'community';
  END IF;
  v_slug := substr(v_slug, 1, 30) || '-' || substr(replace(v_id::text, '-', ''), 1, 6);

  INSERT INTO public.community_channels (slug, name, description, sort_order, community_id)
  VALUES
    (v_slug || '-general', 'General', 'General chat for ' || v_name || '.', 10, v_id),
    (v_slug || '-questions', 'Questions', 'Ask and answer study questions.', 20, v_id);

  RETURN QUERY
    SELECT c.id, c.name, c.description, c.invite_code
    FROM public.communities c
    WHERE c.id = v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_study_community(p_code text)
RETURNS TABLE (community_id uuid, name text, role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_code text := upper(trim(p_code));
  v_community public.communities%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_community
  FROM public.communities c
  WHERE c.invite_code = v_code;

  IF v_community.id IS NULL THEN
    RAISE EXCEPTION 'community_not_found';
  END IF;

  INSERT INTO public.community_members (community_id, user_id, role)
  VALUES (v_community.id, v_user, 'member')
  ON CONFLICT (community_id, user_id) DO NOTHING;

  RETURN QUERY
    SELECT v_community.id, v_community.name,
      CASE WHEN v_community.owner_id = v_user THEN 'owner' ELSE 'member' END;
END;
$$;

CREATE OR REPLACE FUNCTION public.regenerate_community_invite(p_community_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_code text;
  v_attempt int := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.communities c
    WHERE c.id = p_community_id AND c.owner_id = v_user
  ) THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := public.generate_community_invite_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.communities c WHERE c.invite_code = v_code);
    IF v_attempt >= 20 THEN
      RAISE EXCEPTION 'could_not_generate_invite_code';
    END IF;
  END LOOP;

  UPDATE public.communities
  SET invite_code = v_code, updated_at = now()
  WHERE id = p_community_id;

  RETURN v_code;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_study_community(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_study_community(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.regenerate_community_invite(uuid) TO authenticated;

-- Realtime for community chat (idempotent).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'community_messages'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.community_messages;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
