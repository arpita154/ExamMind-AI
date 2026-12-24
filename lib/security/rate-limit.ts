/**
 * Small fixed-window in-memory rate limiter for security trap endpoints.
 *
 * Best effort per server instance: it is enough to stop a noisy script hitting
 * the trap sink or decoy routes, but it is not a shared store. Public-facing
 * abuse limits remain Supabase Auth's responsibility in multi-instance setups.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitGlobal {
  __exammindRateLimit?: Map<string, Bucket>;
}

const globalStore = globalThis as unknown as RateLimitGlobal;

function store(): Map<string, Bucket> {
  if (!globalStore.__exammindRateLimit) {
    globalStore.__exammindRateLimit = new Map<string, Bucket>();
  }
  return globalStore.__exammindRateLimit;
}

function sweep(now: number, map: Map<string, Bucket>) {
  if (map.size < 2000) return;
  map.forEach((bucket, key) => {
    if (bucket.resetAt <= now) map.delete(key);
  });
}

export function rateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const map = store();
  sweep(now, map);

  const key = `${scope}:${identifier}`;
  const existing = map.get(key);
  if (!existing || existing.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  if (existing.count > limit) {
    return { allowed: false, limit, remaining: 0, retryAfterSeconds };
  }
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}
