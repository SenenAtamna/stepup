import cors from "cors";
import type { Express, Request, Response } from "express";
import rateLimit, { type Store } from "express-rate-limit";
import helmet from "helmet";

type Environment = Record<string, string | undefined>;

type LimitOptions = {
  windowMs: number;
  max: number;
};

export type HttpRateLimitOptions = {
  general: LimitOptions;
  authentication: LimitOptions;
  delivery: LimitOptions;
};

export type RateLimitStoreFactory = () => Store;

const DEFAULT_RATE_LIMITS: HttpRateLimitOptions = {
  general: { windowMs: 15 * 60_000, max: 300 },
  authentication: { windowMs: 15 * 60_000, max: 10 },
  delivery: { windowMs: 15 * 60_000, max: 30 },
};

export function browserSmokeRateLimitOverrides(
  env: Environment = process.env,
): Partial<HttpRateLimitOptions> {
  if (
    env.NODE_ENV !== "development" ||
    env.STEPUP_ORGANIZATION_BROWSER_SMOKE !== "1"
  ) {
    return {};
  }

  // The browser smoke funnels requests from multiple synthetic users through
  // one local proxy IP. Keep production and normal development limits intact.
  return {
    general: { windowMs: 15 * 60_000, max: 2_000 },
  };
}

const LOCAL_DEVELOPMENT_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5000",
];

function normalizeOrigin(value: string): string | null {
  try {
    const parsed = new URL(value.trim());
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function allowedOriginsFromEnvironment(
  env: Environment = process.env,
): string[] {
  const configured = env.ALLOWED_ORIGINS?.trim();
  if (configured) {
    const values = configured.split(",").map((value) => value.trim());
    const origins = values.map(normalizeOrigin);
    if (origins.some((origin) => !origin)) {
      throw new Error("ALLOWED_ORIGINS must contain only valid HTTP(S) origins");
    }
    return [...new Set(origins as string[])];
  }

  if (env.NODE_ENV === "production") return [];

  const origins = [...LOCAL_DEVELOPMENT_ORIGINS];
  const replitDomain = env.REPLIT_DEV_DOMAIN?.trim();
  if (replitDomain) {
    const origin = normalizeOrigin(`https://${replitDomain}`);
    if (origin) origins.push(origin);
  }
  return origins;
}

export function trustProxyHopsFromEnvironment(
  env: Environment = process.env,
): number {
  const configured = env.TRUST_PROXY_HOPS?.trim();
  if (!configured) return 1;
  if (!/^\d+$/.test(configured)) {
    throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 2");
  }
  const hops = Number(configured);
  if (!Number.isSafeInteger(hops) || hops > 2) {
    throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 2");
  }
  return hops;
}

function requestPath(req: Request): string {
  return req.path || new URL(req.originalUrl, "http://localhost").pathname;
}

function isHealthOrWebhookPath(path: string): boolean {
  return /(?:^|\/)(?:health|healthz)(?:\/|$)/i.test(path) ||
    /(?:^|\/)webhooks?(?:\/|$)/i.test(path);
}

function isAuthenticationPath(path: string): boolean {
  return /^\/(?:join-request|resend-confirmation|organization-join-requests)$/.test(path) ||
    /^\/(?:admin\/join-requests|organization-manager\/join-requests)$/.test(path) ||
    /^\/auth\/(?:id-login|password-reset|verify-signup)$/.test(path) ||
    /^\/(?:create-user|admin\/reset-password(?:-whatsapp)?)$/.test(path);
}

function isDeliveryPath(path: string): boolean {
  return path === "/admin/email-messages" ||
    path === "/visual-worksheets/email" ||
    /^\/session-preparations\/[^/]+\/docx\/email$/.test(path) ||
    /^\/document-deliveries\/[^/]+\/retry$/.test(path) ||
    /^\/child-shares\/(?:[^/]+\/resend|invite)$/.test(path) ||
    /^\/report-shares\/(?:invite|[^/]+\/resend)$/.test(path) ||
    /^\/school-clinic\/children\/[^/]+\/reports\/[^/]+\/retry-email$/.test(path);
}

function configureHelmet() {
  return helmet({
    frameguard: { action: "deny" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
        fontSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });
}

function configureCors(env: Environment = process.env) {
  const allowedOrigins = new Set(allowedOriginsFromEnvironment(env));
  const originIsAllowed = (origin: string) => {
    const normalized = normalizeOrigin(origin);
    if (!normalized) return false;
    if (allowedOrigins.has(normalized)) return true;

    // Allow any local development port only on loopback HTTP(S), never on a
    // public hostname and never as a production fallback.
    if (env.NODE_ENV !== "production" && !env.ALLOWED_ORIGINS?.trim()) {
      try {
        const parsed = new URL(normalized);
        return ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) &&
          parsed.protocol === "http:";
      } catch {
        return false;
      }
    }
    return false;
  };

  const rejectDisallowedBrowserOrigins = (
    req: Request,
    res: Response,
    next: (error?: unknown) => void,
  ) => {
    const origin = req.get("origin");
    if (!origin || isHealthOrWebhookPath(requestPath(req)) || originIsAllowed(origin)) {
      return next();
    }
    res.vary("Origin");
    return res.status(403).json({ error: "מקור הבקשה אינו מורשה." });
  };

  const corsMiddleware = cors({
    origin(origin, callback) {
      if (!origin) return callback(null, false);
      return callback(null, originIsAllowed(origin));
    },
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    maxAge: 600,
    optionsSuccessStatus: 204,
  });

  return [rejectDisallowedBrowserOrigins, corsMiddleware] as const;
}

function createLimitHandler() {
  return (_req: Request, res: Response, _next: (error?: unknown) => void, options: {
    windowMs: number;
    statusCode: number;
  }) => {
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil(options.windowMs / 1000))));
    res.status(options.statusCode).json({
      error: "בוצעו יותר מדי בקשות. נסו שוב בעוד מספר דקות.",
    });
  };
}

export function createApiRateLimiters(
  overrides: Partial<HttpRateLimitOptions> = {},
  storeFactory?: RateLimitStoreFactory,
) {
  const limits: HttpRateLimitOptions = {
    general: { ...DEFAULT_RATE_LIMITS.general, ...overrides.general },
    authentication: { ...DEFAULT_RATE_LIMITS.authentication, ...overrides.authentication },
    delivery: { ...DEFAULT_RATE_LIMITS.delivery, ...overrides.delivery },
  };
  const handler = createLimitHandler();
  const common = {
    standardHeaders: true as const,
    legacyHeaders: false,
    handler,
  };
  const storeOptions = () => storeFactory ? { store: storeFactory() } : {};

  return {
    general: rateLimit({
      ...common,
      ...limits.general,
      ...storeOptions(),
      skip: (req) => isHealthOrWebhookPath(requestPath(req)),
    }),
    authentication: rateLimit({
      ...common,
      ...limits.authentication,
      ...storeOptions(),
      skip: (req) => isHealthOrWebhookPath(requestPath(req)) ||
        !isAuthenticationPath(requestPath(req)),
    }),
    delivery: rateLimit({
      ...common,
      ...limits.delivery,
      ...storeOptions(),
      skip: (req) => isHealthOrWebhookPath(requestPath(req)) ||
        !isDeliveryPath(requestPath(req)),
    }),
  };
}

export function installHttpSecurity(
  app: Express,
  env: Environment = process.env,
  rateLimitOverrides: Partial<HttpRateLimitOptions> = {},
  storeFactory?: RateLimitStoreFactory,
): void {
  app.set("trust proxy", trustProxyHopsFromEnvironment(env));
  app.use(configureHelmet());
  app.use(...configureCors(env));

  const limiters = createApiRateLimiters(rateLimitOverrides, storeFactory);
  // Sensitive actions get their own stricter limits before the general API
  // budget. Both use the same verified req.ip after trust proxy is configured.
  app.use("/api", limiters.authentication, limiters.delivery, limiters.general);
}
