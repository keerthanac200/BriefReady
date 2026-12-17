import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/app-error';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  skipInTest?: boolean;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory fixed-window rate limiter keyed by authenticated user ID or client IP.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, BucketEntry>();
  const skipInTest = options.skipInTest ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (skipInTest && env.NODE_ENV === 'test') {
      next();
      return;
    }

    const now = Date.now();
    // Opportunistic cleanup to keep memory bounded
    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) {
          buckets.delete(k);
        }
      }
    }

    const identity = req.user?.id ?? req.ip ?? 'anonymous';
    const key = `${options.keyPrefix ?? 'ai'}:${identity}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      const resetAt = now + options.windowMs;
      buckets.set(key, { count: 1, resetAt });
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(existing.resetAt / 1000)));
      next(
        new AppError(
          429,
          'RATE_LIMIT_EXCEEDED',
          `Too many requests. Please retry after ${retryAfterSeconds} seconds.`
        )
      );
      return;
    }

    existing.count += 1;
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, options.maxRequests - existing.count))
    );
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(existing.resetAt / 1000)));
    next();
  };
}

export const aiEndpointRateLimiter = createRateLimiter({
  windowMs: env.AI_RATE_LIMIT_WINDOW_MS,
  maxRequests: env.AI_RATE_LIMIT_MAX_REQUESTS,
  keyPrefix: 'ai',
  skipInTest: true,
});
