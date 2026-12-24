-- Verifies the search-index repair on a database shaped like the live project:
--   * 20261214163000_security_pdf_and_admin.sql was never really applied
--   * document_chunks exists, but only with its original text columns
-- Run after: shim -> base migrations -> legacy-document-chunks.sql -> repair.

SET search_path = public, extensions;

DO $body$
DECLARE
  v_user uuid := '22222222-2222-2222-2222-222222222222';
  v_doc uuid;
  v_rows int;
  v_sim real;
  v_embedding extensions.vector(768);
BEGIN
  -- The repair added the columns semantic search needs.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'document_chunks'
      AND column_name = 'embedding'
  ) THEN
    RAISE EXCEPTION 'embedding column missing after repair';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'document_chunks'
      AND column_name = 'embedding_model'
  ) THEN
    RAISE EXCEPTION 'embedding_model column missing after repair';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'document_chunks'
      AND column_name = 'token_count'
  ) THEN
    RAISE EXCEPTION 'token_count column missing after repair';
  END IF;

  INSERT INTO auth.users (id, email) VALUES (v_user, 'chunk@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.documents (id, user_id, filename, status)
  VALUES (gen_random_uuid(), v_user, 'chunk-test.pdf', 'COMPLETED')
  RETURNING id INTO v_doc;

  PERFORM set_config('request.jwt.claim.sub', v_user::text, true);
  SET LOCAL ROLE authenticated;

  -- Text-only insert (the shape the app falls back to) still works: the new
  -- columns must be optional or defaulted.
  INSERT INTO public.document_chunks (document_id, page_number, chunk_index, content)
  VALUES (v_doc, 1, 0, 'legacy text insert');

  SELECT count(*) INTO v_rows FROM public.document_chunks WHERE document_id = v_doc;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'text-only insert stored % rows, expected 1', v_rows;
  END IF;

  DELETE FROM public.document_chunks WHERE document_id = v_doc;

  -- A full row with an embedding, then the retrieval RPC.
  v_embedding := ('[' || array_to_string(array_fill(0.02::real, ARRAY[768]), ',') || ']')
                 ::extensions.vector(768);

  INSERT INTO public.document_chunks
    (document_id, page_number, chunk_index, content, token_count, embedding_model, embedding)
  VALUES (v_doc, 2, 0, 'embedded text', 3, 'local-hash-768', v_embedding);

  SELECT similarity INTO v_sim
  FROM public.match_document_chunks(v_embedding, ARRAY[v_doc], 'local-hash-768', 5)
  LIMIT 1;

  IF v_sim IS NULL THEN
    RAISE EXCEPTION 'match_document_chunks returned no rows';
  END IF;
  IF v_sim < 0.99 THEN
    RAISE EXCEPTION 'similarity % is not ~1 for an identical vector', v_sim;
  END IF;

  RESET ROLE;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'idx_document_chunks_embedding_hnsw'
  ) THEN
    RAISE EXCEPTION 'hnsw index missing after repair';
  END IF;

  RAISE NOTICE 'CHUNK REPAIR CHECK PASSED: columns added, text-only insert, embedded insert, RPC similarity %',
    round(v_sim::numeric, 4);
END;
$body$;
