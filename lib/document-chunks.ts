import { supabase } from './supabase';
import {
  chunkPages,
  MAX_CHUNKS_PER_DOCUMENT,
  type ChunkSourcePage,
} from './chunking';
import {
  embedTexts,
  getEmbeddingProviderInfo,
  vectorLiteral,
} from './embeddings';

export interface VectorIndexResult {
  /**
   * `indexed` — chunks and embeddings stored (semantic search works).
   * `text`    — chunks stored without embeddings because this database's
   *             `document_chunks` table has no vector columns yet. Real text is
   *             saved and keyword retrieval works; semantic search does not.
   * `skipped` — the chunk table does not exist at all.
   * `failed`  — storage was attempted and rejected.
   */
  status: 'indexed' | 'text' | 'skipped' | 'failed';
  chunkCount: number;
  provider: string;
  model: string;
  warning: string | null;
}

const MISSING_STORE_HINT =
  'Semantic search is currently unavailable. Answers use keyword search over your saved pages.';

const TEXT_ONLY_HINT =
  'Your page text was saved, and answers use keyword retrieval over your saved pages.';

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: string; details?: string; hint?: string; code?: string };
    return [e.message, e.details, e.hint, e.code].filter(Boolean).join(' — ');
  }
  return 'Unknown error';
}

function isMissingVectorStore(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  const code = e?.code ?? '';
  const message = errorText(error);
  return (
    code === '42P01' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    /document_chunks|schema cache|does not exist|could not find the table|relation .* not found/i.test(
      message
    )
  );
}

/**
 * True when the failing statement references a column this database does not
 * have. That is a real, expected state here: the deployed `document_chunks`
 * table predates the vector columns, so it can store text but not embeddings.
 */
function isMissingColumn(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? '';
  if (code === '42703' || code === 'PGRST204') return true;
  return /column .* does not exist/i.test(errorText(error));
}

function baseResult(): Omit<VectorIndexResult, 'status' | 'chunkCount' | 'warning'> {
  const provider = getEmbeddingProviderInfo();
  return { provider: provider.label, model: provider.model };
}

/**
 * Chunk extracted pages, compute keyless local embeddings, and store them in
 * `document_chunks`. Never throws: a missing migration or a storage error is
 * surfaced as a warning so the document itself stays usable via keyword search.
 */
export async function indexDocumentChunks(
  documentId: string,
  pages: ChunkSourcePage[]
): Promise<VectorIndexResult> {
  const base = baseResult();

  let chunks = chunkPages(pages);
  if (chunks.length === 0) {
    return {
      ...base,
      status: 'skipped',
      chunkCount: 0,
      warning: 'No extractable text was available to index.',
    };
  }

  let truncated = false;
  if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
    chunks = chunks.slice(0, MAX_CHUNKS_PER_DOCUMENT);
    truncated = true;
  }

  // This database's `document_chunks` may predate the vector columns. Probe for
  // them once, so the real page text is still stored (and keyword retrieval
  // keeps working) instead of losing the document after the embedding work.
  const { error: probeError } = await supabase
    .from('document_chunks')
    .select('embedding_model')
    .limit(1);

  if (probeError && isMissingColumn(probeError)) {
    return storeTextOnlyChunks(documentId, chunks, base, truncated);
  }

  if (probeError && isMissingVectorStore(probeError)) {
    return { ...base, status: 'skipped', chunkCount: 0, warning: MISSING_STORE_HINT };
  }

  let embeddings: number[][];
  try {
    embeddings = await embedTexts(chunks.map((c) => c.content));
  } catch (error) {
    return {
      ...base,
      status: 'failed',
      chunkCount: 0,
      warning: `Document saved, but local embedding failed: ${errorText(error)}. Answers will use keyword search.`,
    };
  }

  const provider = getEmbeddingProviderInfo();
  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    page_number: chunk.pageNumber,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    token_count: chunk.tokenCount,
    embedding_model: provider.storageId,
    embedding: vectorLiteral(embeddings[i]),
  }));

  // Clear any previous index for this document (safe for a first ingest).
  const { error: deleteError } = await supabase
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId);

  if (deleteError) {
    if (isMissingVectorStore(deleteError)) {
      return {
        ...base,
        status: 'skipped',
        chunkCount: 0,
        warning: MISSING_STORE_HINT,
      };
    }
    return {
      ...base,
      status: 'failed',
      chunkCount: 0,
      warning: `Document saved, but the old search index could not be cleared: ${errorText(deleteError)}.`,
    };
  }

  const batchSize = 25;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const { error: insertError } = await supabase
      .from('document_chunks')
      .insert(rows.slice(i, i + batchSize));

    if (insertError) {
      // Remove partial rows so retrieval never sees a half-built index.
      await supabase.from('document_chunks').delete().eq('document_id', documentId);

      // The table predates the vector columns (the probe above can be blind to
      // this when RLS hides every row). Store the real text instead of losing
      // the document.
      if (isMissingColumn(insertError)) {
        return storeTextOnlyChunks(documentId, chunks, base, truncated);
      }

      if (isMissingVectorStore(insertError)) {
        return {
          ...base,
          status: 'skipped',
          chunkCount: 0,
          warning: MISSING_STORE_HINT,
        };
      }
      return {
        ...base,
        status: 'failed',
        chunkCount: 0,
        warning: `Document saved, but semantic indexing failed: ${errorText(insertError)}. Answers will use keyword search.`,
      };
    }
    inserted += Math.min(batchSize, rows.length - i);
  }

  return {
    ...base,
    status: 'indexed',
    chunkCount: inserted,
    warning: truncated
      ? `Indexed the first ${MAX_CHUNKS_PER_DOCUMENT} chunks (document cap). Remaining pages are still stored and can be read, but only indexed chunks are used for semantic search.`
      : null,
  };
}

interface TextChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
}

/**
 * Store real page text in `document_chunks` on databases where that table has
 * no vector columns yet. Page numbers and text are genuine; the only thing
 * missing is the embedding, so retrieval answers from keyword ranking over the
 * stored pages and the UI reports semantic search as unavailable.
 */
async function storeTextOnlyChunks(
  documentId: string,
  chunks: TextChunk[],
  base: Omit<VectorIndexResult, 'status' | 'chunkCount' | 'warning'>,
  truncated: boolean
): Promise<VectorIndexResult> {
  const { error: deleteError } = await supabase
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId);

  if (deleteError && !isMissingVectorStore(deleteError)) {
    return {
      ...base,
      status: 'failed',
      chunkCount: 0,
      warning: `Document saved, but the old search index could not be cleared: ${errorText(deleteError)}.`,
    };
  }

  const rows = chunks.map((chunk) => ({
    document_id: documentId,
    page_number: chunk.pageNumber,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
  }));

  const batchSize = 25;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const { error } = await supabase
      .from('document_chunks')
      .insert(rows.slice(i, i + batchSize));

    if (error) {
      await supabase.from('document_chunks').delete().eq('document_id', documentId);

      if (isMissingColumn(error)) {
        return {
          ...base,
          status: 'failed',
          chunkCount: 0,
          warning: `Document saved, but this database's search index does not accept page text either: ${errorText(error)}.`,
        };
      }
      if (isMissingVectorStore(error)) {
        return { ...base, status: 'skipped', chunkCount: 0, warning: MISSING_STORE_HINT };
      }
      return {
        ...base,
        status: 'failed',
        chunkCount: 0,
        warning: `Document saved, but the page text could not be indexed: ${errorText(error)}.`,
      };
    }

    inserted += Math.min(batchSize, rows.length - i);
  }

  const notes = [TEXT_ONLY_HINT];
  if (truncated) {
    notes.push(
      `Only the first ${MAX_CHUNKS_PER_DOCUMENT} chunks were indexed (document cap); remaining pages are still stored.`
    );
  }

  return { ...base, status: 'text', chunkCount: inserted, warning: notes.join(' ') };
}
