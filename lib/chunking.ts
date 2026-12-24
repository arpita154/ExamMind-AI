/**
 * Page-aware text chunking for retrieval.
 *
 * Each chunk keeps its source page number so answers can cite an exact page.
 * Chunks overlap slightly so a sentence spanning a boundary is retrievable from
 * both sides. No content is invented or summarised.
 */

export interface ChunkSourcePage {
  pageNumber: number;
  content: string;
}

export interface DocumentChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
  tokenCount: number;
}

export const CHUNK_MAX_CHARS = 1_600;
export const CHUNK_OVERLAP_CHARS = 240;
export const CHUNK_MIN_CHARS = 80;
export const MAX_CHUNKS_PER_DOCUMENT = 2_000;

const SENTENCE_BOUNDARY = /[.!?।]/;

function clampText(content: string): string {
  return content
    .replace(/\u0000/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

function findBoundary(text: string, start: number, hardEnd: number): number {
  // Prefer the last sentence terminator, then the last space. Never return a
  // boundary before `start + CHUNK_MIN_CHARS` unless the text itself is short.
  const window = text.slice(start, hardEnd);
  for (let i = window.length - 1; i >= CHUNK_MIN_CHARS; i -= 1) {
    if (SENTENCE_BOUNDARY.test(window[i])) return start + i + 1;
  }
  for (let i = window.length - 1; i >= CHUNK_MIN_CHARS; i -= 1) {
    if (window[i] === ' ') return start + i;
  }
  return hardEnd;
}

export function chunkPage(page: ChunkSourcePage): DocumentChunk[] {
  const text = clampText(page.content);
  if (!text) return [];

  const chunks: DocumentChunk[] = [];
  let start = 0;

  while (start < text.length) {
    const hardEnd = Math.min(start + CHUNK_MAX_CHARS, text.length);
    const end =
      hardEnd < text.length ? findBoundary(text, start, hardEnd) : hardEnd;
    const content = text.slice(start, end).trim();

    if (content.length >= CHUNK_MIN_CHARS || (content.length > 0 && chunks.length === 0)) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: chunks.length,
        content,
        tokenCount: Math.max(1, Math.ceil(content.length / 4)),
      });
    }

    if (end >= text.length) break;

    // Overlap, but always make forward progress and never start mid-word.
    let next = Math.max(end - CHUNK_OVERLAP_CHARS, start + 1);
    const space = text.indexOf(' ', next);
    if (space !== -1 && space < end) next = space + 1;
    if (next <= start) next = start + 1;
    start = next;
  }

  return chunks;
}

export function chunkPages(pages: ChunkSourcePage[]): DocumentChunk[] {
  const all: DocumentChunk[] = [];
  for (const page of pages) {
    const pageChunks = chunkPage(page);
    for (const chunk of pageChunks) {
      all.push({ ...chunk, chunkIndex: all.length });
    }
  }
  return all;
}
