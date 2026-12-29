import type { IncomingMessage } from 'node:http';

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAtMs: number;
}

function readHeaderValue(req: IncomingMessage, name: string): string {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Resolves the client IP safely behind a trusted reverse proxy.
 * Prefers `X-Real-IP` and falls back to the last entry of `X-Forwarded-For`,
 * never the first client-spoofable entry.
 */
export function resolveClientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const realIp = readHeaderValue(req, 'x-real-ip');
    if (realIp.length > 0) {
      return realIp;
    }
    const forwarded = req.headers['x-forwarded-for'];
    const rawList = Array.isArray(forwarded) ? forwarded.join(',') : forwarded;
    if (typeof rawList === 'string' && rawList.length > 0) {
      const hops = rawList
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
      const lastHop = hops[hops.length - 1];
      if (lastHop) {
        return lastHop;
      }
    }
  }
  return req.socket.remoteAddress ?? 'unknown';
}

/** Memory-bounded fixed-window per-IP rate limiter for public HTTP API routes. */
export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly maxRequests = 60,
    private readonly windowMs = 60_000,
    private readonly maxBuckets = 5_000,
  ) {}

  check(key: string, nowMs = Date.now()): RateLimitDecision {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAtMs) {
      if (this.buckets.size >= this.maxBuckets) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
      this.buckets.set(key, { count: 1, resetAtMs: nowMs + this.windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1_000));
      return { allowed: false, retryAfterSeconds };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
