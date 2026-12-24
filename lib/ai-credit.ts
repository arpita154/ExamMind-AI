import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Daily AI usage limiter.
 *
 * Enforcement lives in the database (`consume_ai_credit`), which is the only
 * place it can be trusted. If that function has not been installed yet, the
 * limiter is reported as missing instead of turning every AI request into a
 * 500. Routes then serve the request and set an `X-ExamMind-Credit` header so
 * the gap is visible rather than silent.
 */

export interface AiCreditResult {
  /** Remaining questions today, or null when the limiter is unavailable. */
  remaining: number | null;
  /** True when the daily limit is exhausted. */
  limited: boolean;
  /** True when the limiter function/table is not installed yet. */
  limiterMissing: boolean;
  /** Unexpected error text (never contains secrets). */
  error: string | null;
}

const MISSING_LIMITER = /could not find the function|does not exist|schema cache|PGRST202|42883/i;

export async function consumeAiCredit(
  client: SupabaseClient,
  limit = 30
): Promise<AiCreditResult> {
  const { data, error } = await client.rpc('consume_ai_credit', { p_limit: limit });

  if (!error) {
    if (data === -1) {
      return { remaining: 0, limited: true, limiterMissing: false, error: null };
    }
    const remaining = typeof data === 'number' ? data : null;
    return { remaining, limited: false, limiterMissing: false, error: null };
  }

  const message = error.message || 'AI usage limiter failed';

  if (MISSING_LIMITER.test(message)) {
    // Migration not applied yet: keep the tutor usable and report the gap.
    console.warn(
      '[ai-credit] AI usage limiter is unavailable; daily AI limits are not enforced.'
    );
    return { remaining: null, limited: false, limiterMissing: true, error: null };
  }

  return { remaining: null, limited: false, limiterMissing: false, error: message };
}

/** Response header value describing the limiter state (no secrets). */
export function creditHeader(credit: AiCreditResult): string {
  if (credit.limiterMissing) return 'unavailable';
  if (credit.limited) return '0';
  return credit.remaining === null ? 'unknown' : String(credit.remaining);
}
