-- Reproduces the document_chunks table that is actually deployed on the live
-- project: text columns only, no token_count / embedding_model / embedding.
-- Used to prove the repair migration upgrades it in place.

CREATE TABLE IF NOT EXISTS public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  page_number int NOT NULL,
  chunk_index int NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_own_document_chunks" ON public.document_chunks
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.documents
    WHERE documents.id = document_chunks.document_id
      AND documents.user_id = auth.uid()
  ));

CREATE POLICY "insert_own_document_chunks" ON public.document_chunks
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.documents
    WHERE documents.id = document_chunks.document_id
      AND documents.user_id = auth.uid()
  ));

CREATE POLICY "delete_own_document_chunks" ON public.document_chunks
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.documents
    WHERE documents.id = document_chunks.document_id
      AND documents.user_id = auth.uid()
  ));
