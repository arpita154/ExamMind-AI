/*
  Notebooks: group study material per exam/subject, keep the student's own
  notes, and store AI-generated insights beside the source they came from.

  REVIEW BEFORE APPLYING:
  - Additive only. Three tables, indexes, triggers, RLS policies, grants.
  - Model (adapted from the Open Notebook concept):

      notebooks          one project/exam/subject
      notebook_sources   documents grouped into a notebook, each with a
                         context mode that decides how much of it the AI sees
      notebook_notes     the student's own notes AND saved AI insights
                         (kind distinguishes them, so insights stay honest
                         about where they came from)

  - Context modes mirror Open Notebook's per-source control:
      excluded  -> never sent to the AI
      insights  -> only the saved insights for that source are sent
      full      -> the source text is sent
  - Owner-scoped: every row is reachable only by its owner through RLS.
*/

-- ---------------------------------------------------------------------------
-- Shared updated_at helper (kept local so this migration has no dependency on
-- the library migration when it is applied on its own).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_notebook_updated_at()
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
-- Notebooks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notebooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  subject text NOT NULL DEFAULT 'General' CHECK (char_length(subject) <= 80),
  color text NOT NULL DEFAULT 'primary' CHECK (color IN ('primary', 'chart-2', 'chart-4', 'chart-5', 'warning')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notebooks ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_notebooks_user ON public.notebooks (user_id, updated_at DESC);

DROP POLICY IF EXISTS "select_own_notebooks" ON public.notebooks;
CREATE POLICY "select_own_notebooks" ON public.notebooks
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_notebooks" ON public.notebooks;
CREATE POLICY "insert_own_notebooks" ON public.notebooks
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "update_own_notebooks" ON public.notebooks;
CREATE POLICY "update_own_notebooks" ON public.notebooks
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "delete_own_notebooks" ON public.notebooks;
CREATE POLICY "delete_own_notebooks" ON public.notebooks
  FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS trg_notebooks_updated_at ON public.notebooks;
CREATE TRIGGER trg_notebooks_updated_at
  BEFORE UPDATE ON public.notebooks
  FOR EACH ROW EXECUTE FUNCTION public.set_notebook_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notebooks TO authenticated;

-- ---------------------------------------------------------------------------
-- Notebook sources (a document can live in several notebooks)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notebook_sources (
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  context_mode text NOT NULL DEFAULT 'full'
    CHECK (context_mode IN ('excluded', 'insights', 'full')),
  added_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notebook_id, document_id)
);

ALTER TABLE public.notebook_sources ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_notebook_sources_document
  ON public.notebook_sources (document_id);

DROP POLICY IF EXISTS "select_own_notebook_sources" ON public.notebook_sources;
CREATE POLICY "select_own_notebook_sources" ON public.notebook_sources
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_sources.notebook_id AND n.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "insert_own_notebook_sources" ON public.notebook_sources;
CREATE POLICY "insert_own_notebook_sources" ON public.notebook_sources
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_sources.notebook_id AND n.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "update_own_notebook_sources" ON public.notebook_sources;
CREATE POLICY "update_own_notebook_sources" ON public.notebook_sources
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_sources.notebook_id AND n.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_sources.notebook_id AND n.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "delete_own_notebook_sources" ON public.notebook_sources;
CREATE POLICY "delete_own_notebook_sources" ON public.notebook_sources
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_sources.notebook_id AND n.user_id = auth.uid()
  ));

DROP TRIGGER IF EXISTS trg_notebook_sources_updated_at ON public.notebook_sources;
CREATE TRIGGER trg_notebook_sources_updated_at
  BEFORE UPDATE ON public.notebook_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_notebook_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notebook_sources TO authenticated;

-- ---------------------------------------------------------------------------
-- Notes and insights
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notebook_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'insight')),
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
  transformation text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notebook_notes ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_notebook_notes_notebook
  ON public.notebook_notes (notebook_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notebook_notes_document
  ON public.notebook_notes (document_id);

DROP POLICY IF EXISTS "select_own_notebook_notes" ON public.notebook_notes;
CREATE POLICY "select_own_notebook_notes" ON public.notebook_notes
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_notes.notebook_id AND n.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "insert_own_notebook_notes" ON public.notebook_notes;
CREATE POLICY "insert_own_notebook_notes" ON public.notebook_notes
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_notes.notebook_id AND n.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "update_own_notebook_notes" ON public.notebook_notes;
CREATE POLICY "update_own_notebook_notes" ON public.notebook_notes
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_notes.notebook_id AND n.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_notes.notebook_id AND n.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "delete_own_notebook_notes" ON public.notebook_notes;
CREATE POLICY "delete_own_notebook_notes" ON public.notebook_notes
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notebooks n
    WHERE n.id = notebook_notes.notebook_id AND n.user_id = auth.uid()
  ));

DROP TRIGGER IF EXISTS trg_notebook_notes_updated_at ON public.notebook_notes;
CREATE TRIGGER trg_notebook_notes_updated_at
  BEFORE UPDATE ON public.notebook_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_notebook_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notebook_notes TO authenticated;

COMMENT ON TABLE public.notebooks IS
  'Owner-scoped study notebooks: one project, exam, or subject.';
COMMENT ON COLUMN public.notebook_sources.context_mode IS
  'excluded = never sent to the AI, insights = only saved insights, full = source text.';
COMMENT ON COLUMN public.notebook_notes.kind IS
  'note = written by the student, insight = saved AI output with its transformation recorded.';

NOTIFY pgrst, 'reload schema';