import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-only security event logging for the honeypot / honeytoken layer.
 *
 * Events are always written to an in-process ring buffer and to the server log
 * (without secrets, raw IPs, or submitted values). When SUPABASE_SERVICE_ROLE_KEY
 * is configured they are also persisted to `public.security_events`; the insert
 * is best-effort and silently backs off if the migration is not applied yet.
 */

export type SecurityEventKind =
  | 'form_honeypot'
  | 'canary_login'
  | 'honeytoken_hit'
  | 'decoy_probe';

export type SecuritySeverity = 'info' | 'warning' | 'high' | 'critical';

export interface SecurityEventInput {
  kind: SecurityEventKind;
  severity: SecuritySeverity;
  source: string;
  path?: string;
  method?: string;
  /** Raw client IP — hashed before anything is stored or logged. */
  ip?: string;
  userAgent?: string;
  detail?: Record<string, string | number | boolean | null>;
}

export interface SecurityEventRecord {
  at: string;
  kind: SecurityEventKind;
  severity: SecuritySeverity;
  source: string;
  path: string | null;
  method: string | null;
  ipHash: string;
  userAgent: string | null;
  detail: Record<string, string | number | boolean | null>;
}

interface SecurityGlobal {
  __exammindSecurityEvents?: SecurityEventRecord[];
  __exammindSecurityCounts?: Record<string, number>;
  __exammindSecurityServiceClient?: SupabaseClient;
  __exammindSecurityPersistDisabledUntil?: number;
}

const globalStore = globalThis as unknown as SecurityGlobal;
const MAX_RECENT = 200;
const PERSIST_BACKOFF_MS = 5 * 60 * 1000;

function truncate(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function sanitizeDetail(
  detail: SecurityEventInput['detail']
): Record<string, string | number | boolean | null> {
  const safe: Record<string, string | number | boolean | null> = {};
  if (!detail) return safe;
  for (const [key, value] of Object.entries(detail)) {
    const safeKey = key.slice(0, 40);
    if (typeof value === 'string') safe[safeKey] = truncate(value, 120);
    else if (typeof value === 'number' && Number.isFinite(value)) safe[safeKey] = value;
    else if (typeof value === 'boolean' || value === null) safe[safeKey] = value;
  }
  return safe;
}

/** Extract the first client IP from proxy headers without trusting the body. */
export function clientIpFromRequest(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** Unsalted-looking but stable per-deployment hash; raw IPs are never stored. */
export function hashIp(ip: string): string {
  const salt = process.env.SECURITY_LOG_SALT?.trim() || 'exammind-security-log-v1';
  return createHash('sha256').update(`${salt}:${ip || 'unknown'}`).digest('hex').slice(0, 20);
}

function getServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (Date.now() < (globalStore.__exammindSecurityPersistDisabledUntil ?? 0)) return null;
  if (!globalStore.__exammindSecurityServiceClient) {
    globalStore.__exammindSecurityServiceClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return globalStore.__exammindSecurityServiceClient;
}

async function persistEvent(record: SecurityEventRecord): Promise<void> {
  const client = getServiceClient();
  if (!client) return;
  try {
    const { error } = await client.from('security_events').insert({
      kind: record.kind,
      severity: record.severity,
      source: record.source,
      path: record.path,
      method: record.method,
      ip_hash: record.ipHash,
      user_agent: record.userAgent,
      detail: record.detail,
    });
    if (error) {
      // e.g. table not migrated yet — stop trying for a while, never log raw error details.
      globalStore.__exammindSecurityPersistDisabledUntil = Date.now() + PERSIST_BACKOFF_MS;
    }
  } catch {
    globalStore.__exammindSecurityPersistDisabledUntil = Date.now() + PERSIST_BACKOFF_MS;
  }
}

export async function logSecurityEvent(input: SecurityEventInput): Promise<SecurityEventRecord> {
  const record: SecurityEventRecord = {
    at: new Date().toISOString(),
    kind: input.kind,
    severity: input.severity,
    source: truncate(input.source, 60) ?? 'unknown',
    path: truncate(input.path, 200),
    method: truncate(input.method, 12),
    ipHash: hashIp(input.ip ?? 'unknown'),
    userAgent: truncate(input.userAgent, 160),
    detail: sanitizeDetail(input.detail),
  };

  if (!globalStore.__exammindSecurityEvents) globalStore.__exammindSecurityEvents = [];
  if (!globalStore.__exammindSecurityCounts) globalStore.__exammindSecurityCounts = {};

  const recent = globalStore.__exammindSecurityEvents;
  recent.push(record);
  if (recent.length > MAX_RECENT) recent.splice(0, recent.length - MAX_RECENT);
  globalStore.__exammindSecurityCounts[record.kind] =
    (globalStore.__exammindSecurityCounts[record.kind] ?? 0) + 1;

  // Structured server log: no raw IP, no user agent, no submitted values.
  console.warn(
    `[security] kind=${record.kind} severity=${record.severity} source=${record.source} path=${record.path ?? '-'} method=${record.method ?? '-'} ipHash=${record.ipHash}`
  );

  // Fire-and-forget persistence; never block or fail the caller.
  void persistEvent(record);

  return record;
}

/** Read-only in-process stats (server-side diagnostics only; never expose raw data). */
export function getSecurityEventSummary(): { counts: Record<string, number>; recent: number } {
  return {
    counts: { ...(globalStore.__exammindSecurityCounts ?? {}) },
    recent: globalStore.__exammindSecurityEvents?.length ?? 0,
  };
}
