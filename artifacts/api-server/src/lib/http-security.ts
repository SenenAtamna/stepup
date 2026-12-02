import type { CorsOptions } from "cors";
import type { NextFunction, Request, Response } from "express";

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/u, ""))
    .filter(Boolean);
}

/**
 * CORS policy. With ALLOWED_ORIGINS set (comma separated), only those browser
 * origins are accepted. Requests without an Origin header (mobile app, server
 * to server, curl) are never blocked by CORS. When the variable is unset the
 * previous permissive behaviour is kept so an existing deployment keeps
 * working until the list is configured.
 */
export function buildCorsOptions(env: NodeJS.ProcessEnv = process.env): CorsOptions {
  const allowed = new Set(splitList(env.ALLOWED_ORIGINS));
  if (allowed.size === 0) return {};

  return {
    origin(origin, callback) {
      if (!origin || allowed.has(origin.replace(/\/+$/u, ""))) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    maxAge: 600,
  };
}

export function isCorsAllowlistConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return splitList(env.ALLOWED_ORIGINS).length > 0;
}

/**
 * Express "trust proxy" value. TRUST_PROXY may be a hop count or a boolean-ish
 * word. In production the API runs behind a reverse proxy, so one hop is the
 * default; otherwise the socket address is used.
 */
export function resolveTrustProxy(env: NodeJS.ProcessEnv = process.env): number | boolean {
  const raw = env.TRUST_PROXY?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true") return true;
  if (raw && /^\d+$/u.test(raw)) return Number(raw);
  return env.NODE_ENV === "production" ? 1 : false;
}

/** Small, dependency-free subset of the helmet defaults that suit a JSON API. */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.removeHeader("X-Powered-By");
  if (req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  }
  next();
}
