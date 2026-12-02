import type { NextFunction, Request, RequestHandler, Response } from "express";

type Bucket = { count: number; resetAt: number };

export type RateLimitOptions = {
  windowMs: number;
  max: number;
  message: string;
  skip?: (req: Request) => boolean;
  keyPrefix?: string;
};

const MAX_TRACKED_KEYS = 20_000;

export function clientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

/**
 * Fixed-window, in-memory limiter keyed by client IP. State lives in one
 * process, so it bounds abuse per instance rather than globally; it is a
 * safety net, not a replacement for edge or per-account limits.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (options.skip?.(req)) {
      next();
      return;
    }

    const now = Date.now();
    if (buckets.size > MAX_TRACKED_KEYS) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
      if (buckets.size > MAX_TRACKED_KEYS) buckets.clear();
    }

    const key = `${options.keyPrefix ?? ""}${clientIp(req)}`;
    const existing = buckets.get(key);
    const bucket =
      existing && existing.resetAt > now
        ? existing
        : { count: 0, resetAt: now + options.windowMs };
    bucket.count += 1;
    buckets.set(key, bucket);

    if (bucket.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        error: options.message,
        code: "rate_limited",
        retryAfterSeconds,
      });
      return;
    }

    next();
  };
}
