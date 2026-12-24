import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/security/rate-limit';
import { clientIpFromRequest, hashIp, logSecurityEvent } from '@/lib/security/events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 2048;
const LIMIT = 20;
const WINDOW_MS = 60_000;

const NO_STORE = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow',
};

const TrapSchema = z.object({
  form: z.enum(['signin', 'signup', 'forgot-password']),
  kind: z.enum(['honeypot', 'canary']),
  field: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  elapsedMs: z.number().int().min(0).max(86_400_000).optional(),
});

function jsonError(status: number, error: string, extraHeaders?: Record<string, string>) {
  return NextResponse.json(
    { error },
    { status, headers: { ...NO_STORE, ...(extraHeaders ?? {}) } }
  );
}

/**
 * Server-side trap sink for the hidden form honeypot and canary account checks.
 *
 * Input is Zod-validated, size-capped, and rate-limited per hashed IP. The
 * response is an empty 204 on success and a generic error otherwise — nothing
 * about the trap is echoed back, and submitted values are never logged.
 */
export async function POST(req: NextRequest) {
  const ip = clientIpFromRequest(req);
  const ipHash = hashIp(ip);
  const limit = rateLimit('security-trap', ipHash, LIMIT, WINDOW_MS);

  if (!limit.allowed) {
    return jsonError(429, 'Too many requests', {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const declaredLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return jsonError(400, 'Invalid request');
  }

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return jsonError(400, 'Invalid request');
  }
  if (raw.length === 0 || raw.length > MAX_BODY_BYTES) {
    return jsonError(400, 'Invalid request');
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(raw);
  } catch {
    return jsonError(400, 'Invalid request');
  }

  const parsed = TrapSchema.safeParse(parsedBody);
  if (!parsed.success) {
    return jsonError(400, 'Invalid request');
  }

  const data = parsed.data;
  await logSecurityEvent({
    kind: data.kind === 'canary' ? 'canary_login' : 'form_honeypot',
    severity: data.kind === 'canary' ? 'high' : 'warning',
    source: `form:${data.form}`,
    path: '/api/security/trap',
    method: 'POST',
    ip,
    userAgent: req.headers.get('user-agent') ?? undefined,
    detail: {
      form: data.form,
      trapKind: data.kind,
      field: data.field ?? null,
      elapsedMs: data.elapsedMs ?? null,
    },
  });

  return new NextResponse(null, { status: 204, headers: NO_STORE });
}

/** Nothing to see here: plain 404 so the endpoint does not advertise itself. */
export function GET() {
  return new NextResponse(null, { status: 404, headers: NO_STORE });
}
