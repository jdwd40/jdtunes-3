// Simple in-memory fixed-window rate limiter (per-process).
// Suitable for single-instance self-hosted deployment.

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** Returns true if the action is allowed; false when over the limit. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (b.count >= limit) return false;
  b.count += 1;
  return true;
}

/** Current time bucket for dedupe windows, e.g. 5-minute play-count windows. */
export function timeBucket(now: number, windowMs: number): number {
  return Math.floor(now / windowMs);
}

// Periodically drop expired buckets to bound memory.
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(k);
  }
}, 60_000).unref?.();
