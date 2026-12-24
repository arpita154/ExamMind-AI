import type { SupabaseClient } from '@supabase/supabase-js';
import { embedText, getEmbeddingProviderInfo, vectorLiteral } from './embeddings';
import type { PageHit } from './search-pages';

export interface VectorSearchOutcome {
  /** True when the vector RPC ran (even if it returned zero hits). */
  executed: boolean;
  hits: PageHit[];
  warning: string | null;
}

interface MatchRow {
  chunk_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  chunk_index: number;
  content: string;
  similarity: number | string;
}

/** Ignore near-zero cosine scores from hash-embedding collisions. */
const MIN_SIMILARITY = 0.03;

function missingVectorStore(error: { code?: string; message?: string }): boolean {
  const message = error.message ?? '';
  return (
    error.code === '42P01' ||
    error.code === 'PGRST202' ||
    error.code === 'PGRST205' ||
    /match_document_chunks|document_chunks|schema cache|does not exist/i.test(message)
  );
}

/**
 * RLS-scoped semantic search over the caller's own documents. Uses the same
 * keyless embedding space as ingestion. Returns `executed: false` when the
 * vector migration has not been applied, so callers can fall back to keyword
 * retrieval without breaking the answer flow.
 */
export async function vectorSearchChunks(
  client: SupabaseClient,
  question: string,
  documentIds: string[],
  limit = 8
): Promise<VectorSearchOutcome> {
  const provider = getEmbeddingProviderInfo();
  let embedding: number[];
  try {
    embedding = await embedText(question);
  } catch (error) {
    return {
      executed: false,
      hits: [],
      warning: error instanceof Error ? error.message : 'Could not compute a query embedding.',
    };
  }

  const { data, error } = await client.rpc('match_document_chunks', {
    p_query_embedding: vectorLiteral(embedding),
    p_document_ids: documentIds,
    p_embedding_model: provider.storageId,
    p_match_count: Math.min(Math.max(limit, 1), 50),
  });

  if (error) {
    return {
      executed: false,
      hits: [],
      warning: missingVectorStore(error)
        ? 'Vector search is not enabled in this database; using keyword retrieval.'
        : error.message,
    };
  }

  const hits: PageHit[] = ((data ?? []) as MatchRow[])
    .map((row) => ({
      documentId: row.document_id,
      documentName: row.document_name || 'Document',
      pageNumber: row.page_number,
      content: row.content ?? '',
      score: Number(row.similarity) || 0,
    }))
    .filter((hit) => hit.content.length > 0 && hit.score >= MIN_SIMILARITY);

  return { executed: true, hits, warning: null };
}
