import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Server-only honeytoken helpers.
 *
 * A honeytoken is a decoy value that no real learner ever uses: hidden links in
 * the DOM point at decoy internal endpoints with a signed `token` query value.
 * Seeing a valid token at a decoy endpoint is a high-confidence bot signal.
 *
 * Tokens are deterministic for a deployment so prerendered pages and runtime
 * handlers agree. Set HONEYTOKEN_SECRET (same value at build and runtime) in
 * production; without it the fallback derives from the public Supabase URL so
 * local development and builds still verify consistently.
 */

export type HoneytokenKind = 'backup' | 'keys';

export const HONEYTOKEN_KINDS: readonly HoneytokenKind[] = ['backup', 'keys'];

const VERSION = 'emht1';

function tokenSecret(): string {
  const explicit = process.env.HONEYTOKEN_SECRET?.trim();
  if (explicit) return explicit;
  return `exammind-honeytoken-fallback:${process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'local'}`;
}

function signature(kind: HoneytokenKind): string {
  return createHmac('sha256', tokenSecret())
    .update(`${VERSION}:${kind}`)
    .digest('hex')
    .slice(0, 24);
}

export function honeytokenFor(kind: HoneytokenKind): string {
  return `${VERSION}.${kind}.${signature(kind)}`;
}

export function verifyHoneytoken(kind: HoneytokenKind, token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string' || token.length > 80) return false;
  const expected = honeytokenFor(kind);
  const supplied = Buffer.from(token);
  const wanted = Buffer.from(expected);
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}

export function verifyAnyHoneytoken(token: string | null | undefined): HoneytokenKind | null {
  for (const kind of HONEYTOKEN_KINDS) {
    if (verifyHoneytoken(kind, token)) return kind;
  }
  return null;
}
