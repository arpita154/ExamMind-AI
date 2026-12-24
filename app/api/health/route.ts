import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase-server';
import {
  checkAiAvailability,
  getAiConfigSummary,
  getOllamaContextWindow,
} from '@/lib/ai-provider';
import { getContextLimits } from '@/lib/ai-context';
import { getEmbeddingProviderInfo } from '@/lib/embeddings';

export const runtime = 'nodejs';

/** Authenticated configuration health check. Never returns secret values. */
export async function GET(req: NextRequest) {
  const { client, user, error } = await requireUser(req);
  if (!user) return NextResponse.json({ error }, { status: 401 });

  const config = getAiConfigSummary();
  const availability = await checkAiAvailability();
  const embedding = getEmbeddingProviderInfo();
  const context = getContextLimits();
  const contextWindow = getOllamaContextWindow();

  // A `document_chunks` table can exist without the vector columns (older
  // deployment). Probe the embedding column itself so the admin page never
  // reports semantic search as ready when it is not.
  let vectorStoreAvailable = false;
  let vectorStoreDetail: string | null = null;
  const { error: vectorError } = await client
    .from('document_chunks')
    .select('embedding_model')
    .limit(1);

  if (!vectorError) {
    vectorStoreAvailable = true;
  } else if (vectorError.code === '42703' || vectorError.code === 'PGRST204') {
    vectorStoreDetail =
      'Page text is stored, but the vector columns are missing. Apply 20261215170000_repair_base_schema.sql to enable semantic retrieval.';
  } else if (
    vectorError.code === '42P01' ||
    vectorError.code === 'PGRST205' ||
    /schema cache|does not exist/i.test(vectorError.message)
  ) {
    vectorStoreDetail =
      'Apply migration 20261215110000_vector_document_chunks.sql to enable semantic retrieval.';
  } else {
    vectorStoreDetail = 'Vector store check failed.';
  }

  return NextResponse.json({
    ok: true,
    ai: {
      ...config,
      reachable: availability.reachable,
      detail: availability.detail,
      /** Characters of source excerpts included per request. */
      contextChars: context.maxChars,
      contextCharsSource: context.source,
      /** Token window for local Ollama requests; null for cloud providers. */
      contextWindow,
    },
    embeddings: {
      ...embedding,
      vectorStoreAvailable,
      vectorStoreDetail,
    },
    // Kept for older clients; derived from the live probe, not a key check.
    aiProviderConfigured: availability.reachable,
    aiModel: config.model,
    time: new Date().toISOString(),
  });
}
