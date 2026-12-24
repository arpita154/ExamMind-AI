/**
 * Deterministic local embeddings — keyless and offline.
 *
 * This is a real vector representation, but it is *lexical* rather than neural:
 * feature hashing over word unigrams, word bigrams, and character trigrams with
 * signed hashing, L2-normalised to 768 dimensions. It requires no API key, no
 * model download, and behaves identically in the browser and on the server, so
 * ingestion and retrieval always share one vector space.
 *
 * Remote/neural embedding providers can be added later, but they must run on
 * the server (keys must never reach the browser). The 768-dimension contract is
 * shared with the `document_chunks.embedding vector(768)` column.
 */

export const EMBEDDING_DIMENSIONS = 768;

/** Stored alongside each chunk so vectors from different spaces never mix. */
export const EMBEDDING_STORAGE_ID = 'local-hash-v1-768';

export interface EmbeddingProviderInfo {
  id: 'local-hash';
  label: string;
  model: string;
  storageId: string;
  dimensions: number;
  local: boolean;
  keyless: boolean;
  /** Honest description shown in docs/health: this is not a neural model. */
  method: 'lexical-feature-hashing';
}

export function getEmbeddingProviderInfo(): EmbeddingProviderInfo {
  return {
    id: 'local-hash',
    label: 'Local lexical embeddings',
    model: 'hashed word/char n-grams',
    storageId: EMBEDDING_STORAGE_ID,
    dimensions: EMBEDDING_DIMENSIONS,
    local: true,
    keyless: true,
    method: 'lexical-feature-hashing',
  };
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'has', 'have', 'this', 'that', 'with', 'from', 'what', 'when',
  'where', 'which', 'who', 'why', 'how', 'its', 'his', 'she', 'him', 'they', 'them',
  'their', 'there', 'then', 'than', 'into', 'onto', 'over', 'under', 'also', 'such',
  'will', 'would', 'could', 'should', 'may', 'might', 'must', 'about', 'above', 'after',
  'again', 'against', 'before', 'below', 'between', 'both', 'does', 'doing', 'each',
  'few', 'more', 'most', 'other', 'some', 'only', 'own', 'same', 'too', 'very', 'just',
  'is', 'it', 'of', 'on', 'or', 'as', 'at', 'be', 'by', 'do', 'if', 'in', 'no', 'so',
  'to', 'up', 'we', 'an', 'my', 'me', 'us', 'am', 'been', 'being', 'were',
]);

const TOKEN_RE = /[a-z0-9\u0900-\u097f]+/gi;

/** FNV-1a 32-bit hash; deterministic across runtimes. */
function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function addFeature(vector: Float64Array, feature: string, weight: number): void {
  const h = hash32(feature);
  const index = h % EMBEDDING_DIMENSIONS;
  // Independent sign hash reduces the bias from collisions.
  const sign = (hash32(`sign:${feature}`) & 1) === 0 ? 1 : -1;
  vector[index] += sign * weight;
}

function normalize(vector: Float64Array): number[] {
  let sumSquares = 0;
  for (let i = 0; i < vector.length; i += 1) sumSquares += vector[i] * vector[i];
  if (sumSquares === 0) return new Array(EMBEDDING_DIMENSIONS).fill(0);
  const inv = 1 / Math.sqrt(sumSquares);
  const out = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < vector.length; i += 1) out[i] = vector[i] * inv;
  return out;
}

export function localEmbedding(text: string): number[] {
  const vector = new Float64Array(EMBEDDING_DIMENSIONS);
  const cleaned = text.slice(0, 12_000).toLowerCase().normalize('NFKC');
  const tokens = cleaned.match(TOKEN_RE) ?? [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.length < 2 || STOPWORDS.has(token)) continue;

    addFeature(vector, `w:${token}`, 1);

    const prev = i > 0 ? tokens[i - 1] : '';
    if (prev && prev.length > 1 && !STOPWORDS.has(prev)) {
      addFeature(vector, `b:${prev}_${token}`, 0.55);
    }

    if (token.length >= 5 && token.length <= 24) {
      const padded = `^${token}$`;
      for (let j = 0; j + 3 <= padded.length; j += 1) {
        addFeature(vector, `c:${padded.slice(j, j + 3)}`, 0.22);
      }
    }
  }

  const out = normalize(vector);

  // Empty or stopword-only input would produce a zero vector, which is invalid
  // for cosine distance. Use a deterministic unit vector instead.
  if (out.every((v) => v === 0)) {
    const idx = hash32(cleaned || 'empty') % EMBEDDING_DIMENSIONS;
    out[idx] = 1;
  }
  return out;
}

/** Batch helper; local computation is synchronous but async for API symmetry. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  return texts.map((text) => localEmbedding(text));
}

export async function embedText(text: string): Promise<number[]> {
  return localEmbedding(text);
}

/** Cosine similarity for tests/diagnostics. Vectors are already normalised. */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) dot += a[i] * b[i];
  return dot;
}

export function vectorLiteral(embedding: number[]): string {
  return `[${embedding.map((v) => (Number.isFinite(v) ? v.toFixed(6) : '0')).join(',')}]`;
}
