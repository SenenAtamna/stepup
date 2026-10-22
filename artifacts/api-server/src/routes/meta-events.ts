import { Router, type IRouter, type Request } from "express";
import { SendConsentedMetaPageViewBody } from "@workspace/api-zod";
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

type MetaPageViewEvent = {
  event_name: "PageView";
  event_time: number;
  event_id: string;
  action_source: "website";
  event_source_url: string;
  user_data: {
    client_user_agent: string;
    fbp?: string;
    fbc?: string;
  };
};

function requestIp(req: Request): string {
  const forwardedFor = req.headers["x-forwarded-for"];
  return (
    (typeof forwardedFor === "string" ? forwardedFor.split(",")[0]?.trim() : "") ||
    req.ip ||
    "unknown"
  );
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
  return value && META_COOKIE_PATTERN.test(value) ? value : undefined;
}

export function buildMetaPageViewEvent(
  input: { eventId: string; path: string },
  request: { userAgent: string; fbp?: string; fbc?: string },
  nowMs = Date.now(),
): MetaPageViewEvent {
  if (!ALLOWED_PATHS.has(input.path)) {
    throw new Error("Unsupported Meta PageView path");
  }

  const userAgent = request.userAgent.trim().slice(0, 500);
  if (!userAgent) throw new Error("A browser user agent is required");

  return {
    event_name: "PageView",
    event_time: Math.floor(nowMs / 1000),
    event_id: input.eventId,
    action_source: "website",
    event_source_url: `https://stepupapp.co${input.path}`,
    user_data: {
      client_user_agent: userAgent,
      ...(request.fbp && META_COOKIE_PATTERN.test(request.fbp) ? { fbp: request.fbp } : {}),
      ...(request.fbc && META_COOKIE_PATTERN.test(request.fbc) ? { fbc: request.fbc } : {}),
    },
  };
}

async function postMetaEvent(
  event: MetaPageViewEvent,
  token: string,
): Promise<boolean> {
  const response = await fetch(
    `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${META_PIXEL_ID}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ data: [event] }),
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) return false;

  try {
    const result = (await response.json()) as { events_received?: unknown };
    return result.events_received === 1;
  } catch {
    return false;
  }
}

router.post("/meta/page-view", async (req, res) => {
  const origin = req.get("origin");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ error: "Production website origin required" });
  }

  const parsed = SendConsentedMetaPageViewBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.consentAccepted) {
    return res.status(400).json({ error: "Invalid Meta PageView request" });
  }

  if (!ALLOWED_PATHS.has(parsed.data.path)) {
    return res.status(400).json({ error: "Unsupported Meta PageView path" });
  }

  if (isRateLimited(requestIp(req))) {
    return res.status(429).json({ error: "Too many Meta events" });
  }

  const token = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!token) {
    logger.warn("[meta-capi] PageView skipped because the server token is not configured");
    return res.status(503).json({ error: "Meta Conversions API is not configured" });
  }

  try {
    const event = buildMetaPageViewEvent(
      { eventId: parsed.data.eventId, path: parsed.data.path },
      {
        userAgent: req.get("user-agent") ?? "",
        fbp: getCookie(req, "_fbp"),
        fbc: getCookie(req, "_fbc"),
      },
    );

    const accepted = await postMetaEvent(event, token);
    if (!accepted) {
      logger.warn("[meta-capi] Meta did not accept a PageView event");
      return res.status(502).json({ error: "Meta did not accept the event" });
    }

    return res.status(202).json({ accepted: true });
  } catch {
    logger.warn("[meta-capi] PageView request failed");
    return res.status(502).json({ error: "Meta event delivery failed" });
  }
});

export default router;
