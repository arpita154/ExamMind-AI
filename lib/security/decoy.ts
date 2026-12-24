import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/security/rate-limit';
import {
  clientIpFromRequest,
  hashIp,
  logSecurityEvent,
} from '@/lib/security/events';
import { verifyAnyHoneytoken } from '@/lib/security/honeytoken';

const DECOY_LIMIT = 30;
const DECOY_WINDOW_MS = 60_000;
const KNOWN_DECOYS = new Set(['backup', 'keys']);

const DECOY_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow',
};

/**
 * Shared handler for every decoy internal endpoint. It logs the probe (with the
 * client IP hashed, never raw) and always answers the same generic 404 so the
 * endpoint gives an attacker no signal that it is monitored.
 */
export async function handleDecoyRequest(req: NextRequest, slug: string[]): Promise<NextResponse> {
  const ip = clientIpFromRequest(req);
  const ipHash = hashIp(ip);
  const limit = rateLimit('internal-decoy', ipHash, DECOY_LIMIT, DECOY_WINDOW_MS);
  const joined = slug.join('/');
  const token =
    req.nextUrl.searchParams.get('token') ||
    req.headers.get('x-api-key') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    '';

  if (limit.allowed) {
    const tokenKind = verifyAnyHoneytoken(token);
    const isKnownDecoy = slug.length === 1 && KNOWN_DECOYS.has(slug[0]);
    await logSecurityEvent({
      kind: tokenKind ? 'honeytoken_hit' : 'decoy_probe',
      severity: tokenKind ? 'critical' : 'high',
      source: 'internal-api',
      path: `/api/internal${joined ? `/${joined}` : ''}`,
      method: req.method,
      ip,
      userAgent: req.headers.get('user-agent') ?? undefined,
      detail: {
        decoy: isKnownDecoy ? slug[0] : 'unknown',
        tokenPresent: Boolean(token),
        tokenValid: Boolean(tokenKind),
        tokenKind: tokenKind ?? null,
      },
    });
  }

  return NextResponse.json({ error: 'Not found' }, { status: 404, headers: DECOY_HEADERS });
}
