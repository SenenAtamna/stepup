import { Router, type IRouter, type Request, type Response } from "express";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import {
  SendConsentedMetaCompleteRegistrationBody,
  SendConsentedMetaPageViewBody,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const META_PIXEL_ID = "2079210152718617";
const META_GRAPH_API_VERSION = "v26.0";
const ALLOWED_ORIGINS = new Set(["https://stepupapp.co", "https://www.stepupapp.co"]);
const ALLOWED_PATHS = new Set(["/", "/join", "/pricing"]);
const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const META_COOKIE_PATTERN = /^fb\.\d{1,2}\.\d{10,13}\.[A-Za-z0-9_-]{1,200}$/;
const META_FBP_PATTERN = /^fb\.1\.\d{10,13}\.\d{10}$/;

type MetaEvent = {
  event_name: "PageView" | "CompleteRegistration";
  event_time: number;
  event_id: string;
  action_source: "website";
  event_source_url: string;
  user_data: {
    client_user_agent?: string;
    client_ip_address?: string;
    fbp?: string;
    fbc?: string;
    external_id?: string;
  };
};

type MetaDeliveryResult = {
  accepted: boolean;
  httpStatus: number;
  graphErrorCode: number | null;
  graphErrorSubcode: number | null;
};

type MetaGraphResponse = {
  events_received?: unknown;
  error?: { code?: unknown; error_subcode?: unknown };
};

function requestIp(req: Request): string {
  return req.ip || "unknown";
}

function isInternalIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [first, second] = ip.split(".").map(Number);
    return first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168);
  }

  const normalized = ip.toLowerCase();
  return normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/u.test(normalized) ||
    normalized.startsWith("ff");
}

export function normalizeMetaIpAddress(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let candidate = value.trim();
  if (!candidate || containsControlCharacters(candidate)) return undefined;

  if (candidate.startsWith("[")) {
    const closingBracket = candidate.indexOf("]");
    if (closingBracket < 0) return undefined;
    const suffix = candidate.slice(closingBracket + 1);
    if (suffix && !/^:\d+$/u.test(suffix)) return undefined;
    candidate = candidate.slice(1, closingBracket);
  } else if (candidate.includes(":") && candidate.split(":").length === 2) {
    const [host, port] = candidate.split(":");
    if (/^\d+$/u.test(port) && isIP(host) === 4) candidate = host;
  }

  if (candidate.toLowerCase().startsWith("::ffff:")) {
    const mappedIpv4 = candidate.slice("::ffff:".length);
    if (isIP(mappedIpv4) === 4) {
      candidate = mappedIpv4;
    } else {
      const mappedWords = mappedIpv4.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/iu);
      if (mappedWords) {
        const combined = (Number.parseInt(mappedWords[1]!, 16) << 16) |
          Number.parseInt(mappedWords[2]!, 16);
        candidate = [
          (combined >>> 24) & 255,
          (combined >>> 16) & 255,
          (combined >>> 8) & 255,
          combined & 255,
        ].join(".");
      }
    }
  }

  const version = isIP(candidate);
  if (!version || isInternalIp(candidate)) return undefined;
  return candidate.toLowerCase();
}

export function extractMetaClientIp(req: Request): string | undefined {
  const forwardedFor = req.get("x-forwarded-for");
  const candidates = [
    ...(forwardedFor ? forwardedFor.split(",") : []),
    req.get("cf-connecting-ip"),
    req.get("x-real-ip"),
    req.ip,
    req.socket.remoteAddress,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeMetaIpAddress(candidate);
    if (normalized) return normalized;
  }
  return undefined;
}

export function normalizeMetaConfigValue(value: string | undefined): string | undefined {
  let normalized = value?.trim();
  if (!normalized) return undefined;

  const quote = normalized[0];
  if ((quote === '"' || quote === "'") && normalized.endsWith(quote)) {
    normalized = normalized.slice(1, -1).trim();
  }

  return normalized || undefined;
}

function isValidMetaToken(token: string): boolean {
  return token.length <= 4096 &&
    !/\s/.test(token) &&
    !containsControlCharacters(token);
}

function containsControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

export function normalizeMetaPixelId(value: string = META_PIXEL_ID): string {
  const normalized = normalizeMetaConfigValue(value);
  if (!normalized || !/^\d{5,25}$/.test(normalized)) {
    throw new Error("Invalid Meta pixel identifier");
  }
  return normalized;
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
  }

  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}

function getCookie(req: Request, name: string): string | undefined {
  const rawCookie = req.headers.cookie;
  if (typeof rawCookie !== "string") return undefined;

  const prefix = `${name}=`;
  const item = rawCookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  const value = item?.slice(prefix.length);
  const pattern = name === "_fbp" ? META_FBP_PATTERN : META_COOKIE_PATTERN;
  return value && pattern.test(value) ? value : undefined;
}

export function buildMetaPageViewEvent(
  input: { eventId: string; path: string },
  request: {
    userAgent: string;
    ipAddress?: string;
    fbp?: string;
    fbc?: string;
    externalId?: string;
  },
  nowMs = Date.now(),
): MetaEvent {
  return buildMetaEvent("PageView", input.eventId, input.path, request, nowMs);
}

export function buildMetaCompleteRegistrationEvent(
  input: { eventId: string },
  request: {
    userAgent: string;
    ipAddress?: string;
    fbp?: string;
    fbc?: string;
    externalId?: string;
  },
  nowMs = Date.now(),
): MetaEvent {
  return buildMetaEvent("CompleteRegistration", input.eventId, "/join", request, nowMs);
}

function buildMetaEvent(
  eventName: MetaEvent["event_name"],
  eventId: string,
  path: string,
  request: {
    userAgent: string;
    ipAddress?: string;
    fbp?: string;
    fbc?: string;
    externalId?: string;
  },
  nowMs: number,
): MetaEvent {
  if (!ALLOWED_PATHS.has(path) || (eventName === "CompleteRegistration" && path !== "/join")) {
    throw new Error("Unsupported Meta event path");
  }
  if (!eventId || eventId.length > 100) throw new Error("A valid event identifier is required");
  const eventTime = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(eventTime) || eventTime <= 0) {
    throw new Error("A valid whole-second event time is required");
  }
  const clientIpAddress = normalizeMetaIpAddress(request.ipAddress);
  const userAgent = request.userAgent.trim();
  const validUserAgent = userAgent &&
    userAgent.length <= 500 &&
    !containsControlCharacters(userAgent)
    ? userAgent
    : undefined;
  const fbp = request.fbp && META_FBP_PATTERN.test(request.fbp) ? request.fbp : undefined;
  const fbc = request.fbc && META_COOKIE_PATTERN.test(request.fbc) ? request.fbc : undefined;
  const externalId = request.externalId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(request.externalId)
    ? createHash("sha256").update(request.externalId.trim().toLowerCase()).digest("hex")
    : undefined;
  const userData: MetaEvent["user_data"] = {
    ...(clientIpAddress
      ? {
          client_ip_address: clientIpAddress,
          ...(validUserAgent ? { client_user_agent: validUserAgent } : {}),
        }
      : {}),
    ...(fbp ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
    ...(externalId ? { external_id: externalId } : {}),
  };
  if (Object.keys(userData).length === 0) {
    throw new Error("Meta event requires a public IP or a valid browser identifier");
  }

  return {
    event_name: eventName,
    event_time: eventTime,
    event_id: eventId,
    action_source: "website",
    event_source_url: `https://stepupapp.co${path}`,
    user_data: userData,
  };
}

async function postMetaEvent(
  event: MetaEvent,
  token: string,
  pixelId: string,
): Promise<MetaDeliveryResult> {
  const response = await fetch(
    `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${pixelId}/events?${new URLSearchParams({
      access_token: token,
    })}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ data: [event] }),
      signal: AbortSignal.timeout(5000),
    },
  );

  let result: MetaGraphResponse | null = null;
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      result = body as MetaGraphResponse;
    }
  } catch {
    // Response bodies are intentionally not logged or returned to callers.
  }

  const errorCode = result?.error?.code;
  const errorSubcode = result?.error?.error_subcode;
  return {
    accepted: response.ok && result?.events_received === 1,
    httpStatus: response.status,
    graphErrorCode: typeof errorCode === "number" && Number.isSafeInteger(errorCode)
      ? errorCode
      : null,
    graphErrorSubcode: typeof errorSubcode === "number" && Number.isSafeInteger(errorSubcode)
      ? errorSubcode
      : null,
  };
}

function hasAllowedOrigin(req: Request, res: Response): boolean {
  const origin = req.get("origin");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    res.status(403).json({ error: "Production website origin required" });
    return false;
  }
  return true;
}

function hasOnlyAllowedBodyKeys(body: unknown, allowedKeys: readonly string[]): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false;
  return Object.keys(body).every((key) => allowedKeys.includes(key));
}

async function deliverMetaEvent(req: Request, res: Response, event: MetaEvent): Promise<void> {
  if (isRateLimited(requestIp(req))) {
    res.setHeader("Retry-After", String(Math.ceil(RATE_LIMIT_WINDOW_MS / 1000)));
    res.status(429).json({ error: "בוצעו יותר מדי בקשות. נסו שוב בעוד דקה." });
    return;
  }

  const rawToken = process.env.META_CAPI_ACCESS_TOKEN;
  const token = normalizeMetaConfigValue(rawToken);
  if (!token || !isValidMetaToken(token)) {
    logger.warn(
      { eventName: event.event_name, configIssue: rawToken ? "invalid_token_format" : "missing_token" },
      "[meta-capi] Event skipped because server configuration is invalid",
    );
    res.status(503).json({ error: "Meta Conversions API is not configured" });
    return;
  }

  try {
    const delivery = await postMetaEvent(event, token, normalizeMetaPixelId());
    if (!delivery.accepted) {
      logger.warn(
        {
          eventName: event.event_name,
          httpStatus: delivery.httpStatus,
          graphErrorCode: delivery.graphErrorCode,
          graphErrorSubcode: delivery.graphErrorSubcode,
        },
        "[meta-capi] Meta did not accept an event",
      );
      res.status(502).json({ error: "Meta did not accept the event" });
      return;
    }
    res.status(202).json({ accepted: true });
  } catch {
    logger.warn(
      {
        eventName: event.event_name,
        httpStatus: null,
        graphErrorCode: null,
        graphErrorSubcode: null,
      },
      "[meta-capi] Event delivery failed",
    );
    res.status(502).json({ error: "Meta event delivery failed" });
  }
}

router.post("/meta/page-view", async (req, res): Promise<void> => {
  if (!hasAllowedOrigin(req, res)) return;
  const parsed = SendConsentedMetaPageViewBody.safeParse(req.body);
  if (
    !parsed.success ||
    !parsed.data.consentAccepted ||
    !hasOnlyAllowedBodyKeys(req.body, ["eventId", "path", "consentAccepted", "fbp", "fbc", "externalId"])
  ) {
    res.status(400).json({ error: "Invalid Meta PageView request" });
    return;
  }

  if (!ALLOWED_PATHS.has(parsed.data.path)) {
    res.status(400).json({ error: "Unsupported Meta PageView path" });
    return;
  }

  try {
    const event = buildMetaPageViewEvent(
      { eventId: parsed.data.eventId, path: parsed.data.path },
      {
        userAgent: req.get("user-agent") ?? "",
        ipAddress: extractMetaClientIp(req),
        fbp: parsed.data.fbp || getCookie(req, "_fbp"),
        fbc: parsed.data.fbc || getCookie(req, "_fbc"),
        externalId: parsed.data.externalId,
      },
    );
    await deliverMetaEvent(req, res, event);
  } catch {
    logger.warn("[meta-capi] PageView event construction failed");
    res.status(400).json({ error: "Invalid Meta PageView request" });
  }
});

router.post("/meta/complete-registration", async (req, res): Promise<void> => {
  if (!hasAllowedOrigin(req, res)) return;
  const parsed = SendConsentedMetaCompleteRegistrationBody.safeParse(req.body);
  if (
    !parsed.success ||
    !parsed.data.consentAccepted ||
    !hasOnlyAllowedBodyKeys(req.body, ["eventId", "consentAccepted", "fbp", "fbc", "externalId"])
  ) {
    res.status(400).json({ error: "Invalid Meta registration request" });
    return;
  }

  try {
    const event = buildMetaCompleteRegistrationEvent(
      { eventId: parsed.data.eventId },
      {
        userAgent: req.get("user-agent") ?? "",
        ipAddress: extractMetaClientIp(req),
        fbp: parsed.data.fbp || getCookie(req, "_fbp"),
        fbc: parsed.data.fbc || getCookie(req, "_fbc"),
        externalId: parsed.data.externalId,
      },
    );
    await deliverMetaEvent(req, res, event);
  } catch {
    logger.warn("[meta-capi] CompleteRegistration event construction failed");
    res.status(400).json({ error: "Invalid Meta registration request" });
  }
});

export default router;
