-- Teacher classes and student memberships.
-- Additive only. Clients keep working from per-user local storage while
-- these tables are not applied, and sync/migrate behaviour is best-effort
-- like the other feature stores.

CREATE TABLE IF NOT EXISTS public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{6,12}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.class_members (
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('teacher', 'student')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, user_id)
);

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;

-- Class lookup by join code must work before membership exists, so signed-in
-- users can read the minimal class row (id/name/code/owner).
DROP POLICY IF EXISTS "select_classes_authenticated" ON public.classes;
CREATE POLICY "select_classes_authenticated" ON public.classes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_own_classes" ON public.classes;
CREATE POLICY "insert_own_classes" ON public.classes
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "update_own_classes" ON public.classes;
CREATE POLICY "update_own_classes" ON public.classes
  FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "delete_own_classes" ON public.classes;
CREATE POLICY "delete_own_classes" ON public.classes
  FOR DELETE TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "select_class_members" ON public.class_members;
CREATE POLICY "select_class_members" ON public.class_members
  FOR SELECT TO authenticated USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.classes c WHERE c.id = class_id AND c.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.class_members m WHERE m.class_id = class_members.class_id AND m.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "insert_class_members_self" ON public.class_members;
CREATE POLICY "insert_class_members_self" ON public.class_members
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_class_members" ON public.class_members;
CREATE POLICY "delete_class_members" ON public.class_members
  FOR DELETE TO authenticated USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.classes c WHERE c.id = class_id AND c.owner_id = auth.uid())
  );

CREATE INDEX IF NOT EXISTS idx_classes_owner ON public.classes(owner_id);
CREATE INDEX IF NOT EXISTS idx_class_members_user ON public.class_members(user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.classes TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.class_members TO authenticated;

NOTIFY pgrst, 'reload schema';
