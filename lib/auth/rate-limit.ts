/**
 * Best-effort in-memory rate limiter (fixed window per key).
 *
 * On serverless hosting each instance keeps its own counters, so this slows
 * down abuse rather than enforcing a hard global limit. Supabase Auth applies
 * its own limits to sign-in and password-reset calls.
 */

type Bucket = { count: number; resetAt: number };

export type RateLimiter = {
  check: (key: string, now?: number) => { allowed: boolean; retryAfterSeconds: number };
};

export function createRateLimiter(options: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const buckets = new Map<string, Bucket>();
  const maxKeys = options.maxKeys ?? 10_000;

  return {
    check(key, now = Date.now()) {
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        if (buckets.size >= maxKeys) {
          for (const [entryKey, entry] of buckets) {
            if (entry.resetAt <= now) buckets.delete(entryKey);
          }
          if (buckets.size >= maxKeys) {
            const oldest = buckets.keys().next().value;
            if (oldest !== undefined) buckets.delete(oldest);
          }
        }
        bucket = { count: 0, resetAt: now + options.windowMs };
        buckets.set(key, bucket);
      }

      bucket.count += 1;
      if (bucket.count > options.limit) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
      }
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

/** Client IP from standard proxy headers (Vercel sets x-forwarded-for). */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
