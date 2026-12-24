import { optionalEnv } from './env';
import { getAiConfig } from './ai-provider';

/**
 * Prompt budgeting for source excerpts.
 *
 * Local models have a small context window (Ollama defaults to 2,048 tokens),
 * so sending an entire document silently truncates the prompt and the model
 * answers as if the sources were missing. These limits keep every request
 * inside the window and favour the most relevant pages.
 *
 * Cloud providers get a larger budget, but it is still bounded so one request
 * cannot balloon in cost or latency.
 */

export interface ContextLimits {
  /** Total characters of source text that may be sent to the model. */
  maxChars: number;
  /** Maximum characters taken from a single page. */
  perPageChars: number;
  local: boolean;
  /** Where the value came from (useful for the health endpoint and docs). */
  source: 'AI_CONTEXT_CHARS' | 'local-default' | 'remote-default';
}

const LOCAL_DEFAULT_CHARS = 6_500;
const REMOTE_DEFAULT_CHARS = 24_000;
const MIN_OVERRIDE_CHARS = 2_000;
const MAX_OVERRIDE_CHARS = 120_000;

export function getContextLimits(): ContextLimits {
  const config = getAiConfig();
  const local = config.local;
  const raw = optionalEnv('AI_CONTEXT_CHARS', '');
  const override = Number(raw);
  const valid = Number.isFinite(override) && override >= MIN_OVERRIDE_CHARS;

  return {
    maxChars: valid
      ? Math.min(MAX_OVERRIDE_CHARS, Math.round(override))
      : local
        ? LOCAL_DEFAULT_CHARS
        : REMOTE_DEFAULT_CHARS,
    perPageChars: local ? 1_150 : 3_000,
    local,
    source: valid ? 'AI_CONTEXT_CHARS' : local ? 'local-default' : 'remote-default',
  };
}

export interface ContextBlock {
  /** Citation header, e.g. `[notes.pdf p.3]`. */
  label: string;
  text: string;
}

export interface PackedContext {
  text: string;
  /** Indexes of the blocks that actually made it into `text`. */
  included: number[];
}

/** Trim to a sentence/word boundary so the excerpt never ends mid-word. */
function cutAtBoundary(text: string, limit: number): string {
  if (text.length <= limit) return text;

  const slice = text.slice(0, limit);
  const boundary = Math.max(
    slice.lastIndexOf('\n'),
    slice.lastIndexOf('. '),
    slice.lastIndexOf(' ')
  );

  if (boundary > limit * 0.6) {
    return `${slice.slice(0, boundary).trimEnd()}…`;
  }
  return `${slice.trimEnd()}…`;
}

/** Clamp a free-form block (student answer, code, notes) to a character budget. */
export function trimToBudget(text: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  return cutAtBoundary(text, Math.floor(maxChars));
}

/**
 * Join excerpts in the order given, stopping before the character budget is
 * exceeded. Order matters: callers pass the most relevant pages first.
 */
export function packContextBlocks(
  blocks: ContextBlock[],
  limits: ContextLimits = getContextLimits()
): PackedContext {
  const parts: string[] = [];
  const included: number[] = [];
  let used = 0;

  blocks.forEach((block, index) => {
    const label = block.label.trim();
    if (!label) return;

    const overhead = label.length + 2; // label newline + blank-line separator
    const remaining = limits.maxChars - used - overhead;
    if (remaining < 240) return;

    const text = cutAtBoundary(block.text, Math.min(remaining, limits.perPageChars));
    if (!text.trim()) return;

    parts.push(`${label}\n${text}`);
    included.push(index);
    used += overhead + text.length;
  });

  return { text: parts.join('\n\n'), included };
}

/**
 * Pick evenly spaced items so a long document set is represented instead of
 * only its first pages. Input order is preserved.
 */
export function spreadPages<T>(items: T[], maxItems: number): T[] {
  if (items.length <= maxItems || maxItems <= 0) return items.slice();

  const picked: T[] = [];
  const step = items.length / maxItems;
  for (let i = 0; i < maxItems; i += 1) {
    picked.push(items[Math.min(items.length - 1, Math.floor(i * step))]);
  }
  return picked;
}

/** How many page excerpts fit in the current budget. */
export function maxContextBlocks(limits: ContextLimits = getContextLimits()): number {
  return Math.max(1, Math.floor(limits.maxChars / (limits.perPageChars + 120)));
}
