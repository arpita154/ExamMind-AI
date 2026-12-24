import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Page text storage.
 *
 * Canonical storage is `document_pages` (one row per extracted page). If that
 * table is not present in a database yet, the same text is already stored in
 * `document_chunks` by the semantic indexer, so retrieval falls back to reading
 * pages from the chunk index instead of failing. Nothing is fabricated: the
 * fallback reads real extracted text, just from the other table.
 */

export interface StoredPage {
  documentId: string;
  pageNumber: number;
  content: string;
}

export type PageSource = 'document_pages' | 'document_chunks' | 'none';

export interface PageFetchResult {
  pages: StoredPage[];
  source: PageSource;
  /** True when `document_pages` is absent and text came from the chunk index. */
  pagesTableMissing: boolean;
  /** Non-fatal explanation when a fallback was used or a read failed. */
  note: string | null;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: string; details?: string; hint?: string; code?: string };
    return [e.message, e.details, e.hint, e.code].filter(Boolean).join(' — ') || 'Unknown error';
  }
  return 'Unknown error';
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : '';
  }
  return '';
}

/** True when a table/column is missing, i.e. a migration has not been applied. */
export function isMissingTable(error: unknown): boolean {
  const code = errorCode(error);
  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST204') return true;
  return /does not exist|could not find the table|schema cache|relation .* not found/i.test(
    errorMessage(error)
  );
}

const PAGES_FALLBACK_NOTE =
  'Page text is read from the search index.';

/**
 * Read page text for the given documents. Tries `document_pages` first and
 * falls back to `document_chunks`, reassembling chunks into pages.
 */
export async function fetchDocumentPages(
  client: SupabaseClient,
  documentIds: string[]
): Promise<PageFetchResult> {
  if (documentIds.length === 0) {
    return { pages: [], source: 'none', pagesTableMissing: false, note: null };
  }

  const { data, error } = await client
    .from('document_pages')
    .select('document_id, page_number, content')
    .in('document_id', documentIds)
    .order('page_number', { ascending: true });

  if (!error) {
    return {
      pages: (data ?? []).map((row) => ({
        documentId: row.document_id as string,
        pageNumber: Number(row.page_number),
        content: (row.content as string) ?? '',
      })),
      source: 'document_pages',
      pagesTableMissing: false,
      note: null,
    };
  }

  if (!isMissingTable(error)) {
    return {
      pages: [],
      source: 'none',
      pagesTableMissing: false,
      note: `Page text could not be read: ${errorMessage(error)}`,
    };
  }

  const { data: chunks, error: chunkError } = await client
    .from('document_chunks')
    .select('document_id, page_number, content, chunk_index')
    .in('document_id', documentIds)
    .order('page_number', { ascending: true })
    .order('chunk_index', { ascending: true });

  if (chunkError || !chunks) {
    return {
      pages: [],
      source: 'none',
      pagesTableMissing: true,
      note: chunkError
        ? `Page text is unavailable: ${errorMessage(chunkError)}`
        : 'Page text is unavailable in this database.',
    };
  }

  const byPage: Record<string, StoredPage> = {};
  const order: string[] = [];

  chunks.forEach((chunk) => {
    const documentId = chunk.document_id as string;
    const pageNumber = Number(chunk.page_number);
    const key = `${documentId}:${pageNumber}`;
    const content = (chunk.content as string) ?? '';
    if (!byPage[key]) {
      byPage[key] = { documentId, pageNumber, content };
      order.push(key);
      return;
    }
    byPage[key].content = `${byPage[key].content} ${content}`.trim();
  });

  return {
    pages: order.map((key) => byPage[key]),
    source: 'document_chunks',
    pagesTableMissing: true,
    note: PAGES_FALLBACK_NOTE,
  };
}

/** True when an ingest should stop trying to write to `document_pages`. */
export function shouldSkipPageStore(error: unknown): boolean {
  return isMissingTable(error);
}

export const PAGE_STORE_MIGRATION_NOTE = PAGES_FALLBACK_NOTE;
