import type { Request, RequestHandler } from "express";
import { createRateLimiter } from "./rate-limit";

const GENERAL_LIMIT_PER_MINUTE = 600;
const PUBLIC_WRITE_LIMIT_PER_MINUTE = 30;

const PUBLIC_WRITE_PATHS = [
  /^\/join-request$/u,
  /^\/resend-confirmation$/u,
  /^\/create-user$/u,
  /^\/organization-join-requests$/u,
  /\/redeem$/u,
];

export function isOperationalPath(path: string): boolean {
  return path === "/health" || path === "/metrics" || path.startsWith("/health/");
}

export function isPublicWritePath(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST" && PUBLIC_WRITE_PATHS.some((pattern) => pattern.test(req.path));
}

/**
 * Mounted under /api. The general limiter is deliberately generous because a
 * clinic can share one IP; the stricter limiter covers unauthenticated writes
 * that send email, create accounts or redeem tokens.
 */
export function apiRateLimiters(): RequestHandler[] {
  return [
    createRateLimiter({
      windowMs: 60_000,
      max: GENERAL_LIMIT_PER_MINUTE,
      keyPrefix: "general:",
      message: "יותר מדי בקשות. נסו שוב בעוד רגע.",
      skip: (req) => isOperationalPath(req.path),
    }),
    createRateLimiter({
      windowMs: 60_000,
      max: PUBLIC_WRITE_LIMIT_PER_MINUTE,
      keyPrefix: "public-write:",
      message: "יותר מדי ניסיונות. נסו שוב בעוד דקה.",
      skip: (req) => !isPublicWritePath(req),
    }),
  ];
}
