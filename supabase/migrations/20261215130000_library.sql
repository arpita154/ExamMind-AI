/*
  E-Library: link-only study resources, bookmarks, reading progress, notes, and
  full-text search.

  REVIEW BEFORE APPLYING:
  - Additive only. Creates four tables, indexes, triggers, RLS policies, one
    admin-only approval RPC, and five verified public resource links.
  - No copyrighted book/PDF content is stored. Every resource is a URL plus
    factual metadata. Uploaded/user-created resources are private by default.
  - Only admins can publish a resource to the shared catalog
    (public.approve_library_resource); authenticated users cannot self-approve.

  If PostgREST reports "Could not find the table", run:
    NOTIFY pgrst, 'reload schema';
  (included at the end of this file).
*/

-- ---------------------------------------------------------------------------
-- Categories (global, read-only for authenticated users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text,
  icon text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.library_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_library_categories" ON public.library_categories;
CREATE POLICY "select_library_categories" ON public.library_categories
  FOR SELECT TO authenticated
  USING (true);

-- ---------------------------------------------------------------------------
-- Resources (link-only, private by default, admin-approved for shared catalog)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 300),
  description text NOT NULL DEFAULT '',
  url text NOT NULL CHECK (url ~* '^https?://'),
  resource_type text NOT NULL DEFAULT 'link'
    CHECK (resource_type IN ('course', 'book', 'video', 'article', 'notes', 'link')),
  subject text NOT NULL DEFAULT 'General',
  author text,
  year int CHECK (year IS NULL OR (year BETWEEN 1400 AND 2100)),
  exam text,
  tags text[] NOT NULL DEFAULT '{}',
  category_id uuid REFERENCES public.library_categories(id) ON DELETE SET NULL,
  is_public boolean NOT NULL DEFAULT false,
  is_approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector(
      'english',
      coalesce(title, '') || ' ' || coalesce(description, '') || ' ' ||
      coalesce(subject, '') || ' ' || coalesce(author, '') || ' ' ||
      coalesce(exam, '')
    )
  ) STORED
);

ALTER TABLE public.library_resources ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_library_resources_search
  ON public.library_resources USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_library_resources_category
  ON public.library_resources (category_id);
CREATE INDEX IF NOT EXISTS idx_library_resources_subject
  ON public.library_resources (subject);
CREATE INDEX IF NOT EXISTS idx_library_resources_type
  ON public.library_resources (resource_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_library_seed_url
  ON public.library_resources (url) WHERE created_by IS NULL;

DROP POLICY IF EXISTS "select_library_resources" ON public.library_resources;
CREATE POLICY "select_library_resources" ON public.library_resources
  FOR SELECT TO authenticated
  USING ((is_public AND is_approved) OR created_by = auth.uid());

DROP POLICY IF EXISTS "insert_own_library_resources" ON public.library_resources;
CREATE POLICY "insert_own_library_resources" ON public.library_resources
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND is_public = false
    AND is_approved = false
  );

DROP POLICY IF EXISTS "update_own_library_resources" ON public.library_resources;
CREATE POLICY "update_own_library_resources" ON public.library_resources
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() AND is_approved = false)
  WITH CHECK (
    created_by = auth.uid()
    AND is_public = false
    AND is_approved = false
  );

DROP POLICY IF EXISTS "delete_own_library_resources" ON public.library_resources;
CREATE POLICY "delete_own_library_resources" ON public.library_resources
  FOR DELETE TO authenticated
  USING (created_by = auth.uid() AND is_approved = false);

-- ---------------------------------------------------------------------------
-- Bookmarks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_bookmarks (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_id uuid NOT NULL REFERENCES public.library_resources(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_id)
);

ALTER TABLE public.library_bookmarks ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_library_bookmarks_resource
  ON public.library_bookmarks (resource_id);

DROP POLICY IF EXISTS "select_own_library_bookmarks" ON public.library_bookmarks;
CREATE POLICY "select_own_library_bookmarks" ON public.library_bookmarks
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_library_bookmarks" ON public.library_bookmarks;
CREATE POLICY "insert_own_library_bookmarks" ON public.library_bookmarks
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.library_resources r
      WHERE r.id = library_bookmarks.resource_id
        AND ((r.is_public AND r.is_approved) OR r.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "delete_own_library_bookmarks" ON public.library_bookmarks;
CREATE POLICY "delete_own_library_bookmarks" ON public.library_bookmarks
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Reading progress
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_reading_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_id uuid NOT NULL REFERENCES public.library_resources(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'reading', 'completed')),
  progress_percent int NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  last_position text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, resource_id)
);

ALTER TABLE public.library_reading_progress ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_library_progress_resource
  ON public.library_reading_progress (resource_id);

DROP POLICY IF EXISTS "select_own_library_progress" ON public.library_reading_progress;
CREATE POLICY "select_own_library_progress" ON public.library_reading_progress
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_library_progress" ON public.library_reading_progress;
CREATE POLICY "insert_own_library_progress" ON public.library_reading_progress
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.library_resources r
      WHERE r.id = library_reading_progress.resource_id
        AND ((r.is_public AND r.is_approved) OR r.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "update_own_library_progress" ON public.library_reading_progress;
CREATE POLICY "update_own_library_progress" ON public.library_reading_progress
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.library_resources r
      WHERE r.id = library_reading_progress.resource_id
        AND ((r.is_public AND r.is_approved) OR r.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "delete_own_library_progress" ON public.library_reading_progress;
CREATE POLICY "delete_own_library_progress" ON public.library_reading_progress
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Annotations / notes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_annotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_id uuid NOT NULL REFERENCES public.library_resources(id) ON DELETE CASCADE,
  page_number int CHECK (page_number IS NULL OR page_number > 0),
  quote text,
  note text NOT NULL CHECK (length(trim(note)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.library_annotations ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_library_annotations_resource
  ON public.library_annotations (user_id, resource_id, created_at DESC);

DROP POLICY IF EXISTS "select_own_library_annotations" ON public.library_annotations;
CREATE POLICY "select_own_library_annotations" ON public.library_annotations
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_library_annotations" ON public.library_annotations;
CREATE POLICY "insert_own_library_annotations" ON public.library_annotations
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.library_resources r
      WHERE r.id = library_annotations.resource_id
        AND ((r.is_public AND r.is_approved) OR r.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "update_own_library_annotations" ON public.library_annotations;
CREATE POLICY "update_own_library_annotations" ON public.library_annotations
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.library_resources r
      WHERE r.id = library_annotations.resource_id
        AND ((r.is_public AND r.is_approved) OR r.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "delete_own_library_annotations" ON public.library_annotations;
CREATE POLICY "delete_own_library_annotations" ON public.library_annotations
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Updated-at trigger
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_library_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_library_resources_updated_at ON public.library_resources;
CREATE TRIGGER trg_library_resources_updated_at
  BEFORE UPDATE ON public.library_resources
  FOR EACH ROW EXECUTE FUNCTION public.set_library_updated_at();

DROP TRIGGER IF EXISTS trg_library_reading_progress_updated_at ON public.library_reading_progress;
CREATE TRIGGER trg_library_reading_progress_updated_at
  BEFORE UPDATE ON public.library_reading_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_library_updated_at();

DROP TRIGGER IF EXISTS trg_library_annotations_updated_at ON public.library_annotations;
CREATE TRIGGER trg_library_annotations_updated_at
  BEFORE UPDATE ON public.library_annotations
  FOR EACH ROW EXECUTE FUNCTION public.set_library_updated_at();

-- ---------------------------------------------------------------------------
-- Admin publication RPC (uses the existing public.is_admin())
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_library_resource(
  p_resource_id uuid,
  p_approve boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  UPDATE public.library_resources
  SET is_approved = p_approve,
      is_public = p_approve,
      updated_at = now()
  WHERE id = p_resource_id;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_library_resource(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_library_resource(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- Explicit API grants (RLS still restricts rows)
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.library_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_resources TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.library_bookmarks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_reading_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_annotations TO authenticated;

-- ---------------------------------------------------------------------------
-- Categories seed (original names/descriptions)
-- ---------------------------------------------------------------------------
INSERT INTO public.library_categories (name, slug, description, icon) VALUES
  ('Open courseware', 'open-courseware', 'Free university and school courses with lectures and practice.', 'GraduationCap'),
  ('Textbooks', 'textbooks', 'Openly licensed or officially free textbooks.', 'BookOpen'),
  ('Exam preparation', 'exam-prep', 'Syllabi, past papers, and revision resources.', 'Target'),
  ('Reference', 'reference', 'Encyclopedias, glossaries, and quick-reference material.', 'Library'),
  ('Video lectures', 'video-lectures', 'Free recorded lectures and explainers.', 'Video')
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Verified public resources (link-only; URLs return HTTP 200)
-- ---------------------------------------------------------------------------
INSERT INTO public.library_resources
  (title, description, url, resource_type, subject, author, tags, category_id, is_public, is_approved)
SELECT
  'Khan Academy',
  'Free online lessons and practice exercises covering math, science, computing, economics, and more.',
  'https://www.khanacademy.org/',
  'course',
  'General',
  'Khan Academy',
  ARRAY['math', 'science', 'practice'],
  c.id,
  true,
  true
FROM public.library_categories c
WHERE c.slug = 'open-courseware'
  AND NOT EXISTS (SELECT 1 FROM public.library_resources WHERE url = 'https://www.khanacademy.org/');

INSERT INTO public.library_resources
  (title, description, url, resource_type, subject, author, tags, category_id, is_public, is_approved)
SELECT
  'NPTEL',
  'Free engineering, science, humanities, and management courses from Indian institutes, with video lectures and assignments.',
  'https://nptel.ac.in/',
  'course',
  'Engineering',
  'NPTEL',
  ARRAY['engineering', 'video', 'india'],
  c.id,
  true,
  true
FROM public.library_categories c
WHERE c.slug = 'open-courseware'
  AND NOT EXISTS (SELECT 1 FROM public.library_resources WHERE url = 'https://nptel.ac.in/');

INSERT INTO public.library_resources
  (title, description, url, resource_type, subject, author, tags, category_id, is_public, is_approved)
SELECT
  'MIT OpenCourseWare',
  'Free, openly licensed course materials from MIT, including lecture notes, problem sets, exams, and videos.',
  'https://ocw.mit.edu/',
  'course',
  'Engineering',
  'MIT',
  ARRAY['engineering', 'science', 'video'],
  c.id,
  true,
  true
FROM public.library_categories c
WHERE c.slug = 'open-courseware'
  AND NOT EXISTS (SELECT 1 FROM public.library_resources WHERE url = 'https://ocw.mit.edu/');

INSERT INTO public.library_resources
  (title, description, url, resource_type, subject, author, tags, category_id, is_public, is_approved)
SELECT
  'OpenStax',
  'Peer-reviewed, openly licensed textbooks for university and advanced high-school courses.',
  'https://openstax.org/',
  'book',
  'General',
  'OpenStax',
  ARRAY['textbooks', 'university'],
  c.id,
  true,
  true
FROM public.library_categories c
WHERE c.slug = 'textbooks'
  AND NOT EXISTS (SELECT 1 FROM public.library_resources WHERE url = 'https://openstax.org/');

INSERT INTO public.library_resources
  (title, description, url, resource_type, subject, author, tags, category_id, is_public, is_approved)
SELECT
  'NCERT Textbooks',
  'Official NCERT textbooks for classes I–XII, available as free PDFs from the NCERT website.',
  'https://ncert.nic.in/textbook.php',
  'book',
  'General',
  'NCERT',
  ARRAY['school', 'india', 'textbooks'],
  c.id,
  true,
  true
FROM public.library_categories c
WHERE c.slug = 'textbooks'
  AND NOT EXISTS (SELECT 1 FROM public.library_resources WHERE url = 'https://ncert.nic.in/textbook.php');

COMMENT ON TABLE public.library_resources IS
  'Link-only E-Library catalog. User-created rows are private until an admin approves publication; no copyrighted files are stored.';
COMMENT ON TABLE public.library_annotations IS
  'Owner-private notes and quotes tied to a catalog resource.';

NOTIFY pgrst, 'reload schema';
