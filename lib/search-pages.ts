import type { Citation } from './types';

export interface PageHit {
  documentId: string;
  documentName: string;
  pageNumber: number;
  content: string;
  score: number;
}

const STOP = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'has', 'have', 'this', 'that', 'with', 'from', 'what', 'when',
  'where', 'which', 'explain', 'state', 'define', 'write',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/i)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

export function rankPages(
  question: string,
  pages: { documentId: string; documentName: string; pageNumber: number; content: string }[],
  limit = 8
): PageHit[] {
  const terms = tokenize(question);
  if (terms.length === 0) {
    return pages.slice(0, limit).map((p) => ({ ...p, score: 0.1 }));
  }

  const scored = pages
    .map((page) => {
      const hay = page.content.toLowerCase();
      if (!hay) return { ...page, score: 0 };
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) {
          const matches = hay.split(term).length - 1;
          score += matches * (term.length > 5 ? 2 : 1);
        }
      }
      return { ...page, score };
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit);
}

export function hitsToCitations(hits: PageHit[]): Citation[] {
  const max = hits[0]?.score || 1;
  const seen = new Set<string>();
  const unique = hits.filter((hit) => {
    const key = `${hit.documentId}:${hit.pageNumber}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return unique.map((hit, i) => ({
    id: `cit-${hit.documentId}-${hit.pageNumber}-${i}`,
    documentId: hit.documentId,
    documentName: hit.documentName,
    chunkId: `page-${hit.pageNumber}`,
    pageNumber: hit.pageNumber,
    claim: hit.content.slice(0, 180),
    snippet: hit.content.slice(0, 420),
    relevanceScore: Math.min(0.99, hit.score / max),
  }));
}
