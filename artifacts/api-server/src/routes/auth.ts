import { createHash, randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  RecordAuthClientEventBody,
  LoginWithIdentityNumberBody,
  LoginWithIdentityNumberResponse,
  RequestPasswordResetBody,
  RequestPasswordResetResponse,
  VerifySignupBody,
  VerifySignupResponse,
} from "@workspace/api-zod";
import { internalIdentityEmail, normalizeEmail } from "../lib/auth-identifiers";
import { publicAppOrigin } from "../lib/public-app-url";
import { sendPasswordResetEmail } from "../lib/invite-user";
import { sendPostVerificationWelcomeEmail } from "../lib/post-verification-welcome-email";
import { verifySignupVerificationToken } from "../lib/signup-verification-token";

const router: IRouter = Router();
const AUTH_UPSTREAM_TIMEOUT_MS = 8_000;
const PASSWORD_RESET_RESPONSE = {
  message: "אם הפרטים מתאימים לחשבון, נשלח קישור לאיפוס הסיסמה. בדקו גם בתיקיית הספאם.",
};
const resetDedupe = new Map<string, number>();
const resetBuckets = new Map<string, { count: number; resetAt: number }>();
const idLoginBuckets = new Map<string, { count: number; resetAt: number }>();
const clientEventBuckets = new Map<string, { count: number; resetAt: number }>();
// Strict: unknown keys (emails, identifiers, tokens, free text) are rejected
// instead of silently stripped, so callers cannot smuggle PII into telemetry.
const AuthClientEventStrictBody = RecordAuthClientEventBody.strict();
const AuthSignupVerificationStrictBody = VerifySignupBody.strict();

function limited(
  buckets: Map<string, { count: number; resetAt: number }>,
  key: string,
  maximum: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  for (const [bucketKey, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(bucketKey);
  }
  if (!buckets.has(key) && buckets.size >= 10_000) return true;
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > maximum;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hasEmailNotConfirmedCode(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as Record<string, unknown>;
  return record.code === "email_not_confirmed" ||
    (typeof record.message === "string" && /email not confirmed/iu.test(record.message));
}

function createAuthClients(): { admin: SupabaseClient; anon: SupabaseClient } {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!url || !serviceRoleKey || !anonKey) {
    throw new Error("auth configuration unavailable");
  }
  const timeoutFetch: typeof fetch = (input, init) =>
    fetch(input, {
      ...init,
      signal: AbortSignal.timeout(AUTH_UPSTREAM_TIMEOUT_MS),
    });
  const options = {
    global: { fetch: timeoutFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  };
  return {
    admin: createClient(url, serviceRoleKey, options),
    anon: createClient(url, anonKey, options),
  };
}

router.post("/auth/verify-signup", async (req, res): Promise<void> => {
  const parsed = AuthSignupVerificationStrictBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "token_expired_or_used", code: "token_expired_or_used" });
    return;
  }

  const payload = verifySignupVerificationToken(parsed.data.token);
  if (!payload) {
    res.status(400).json({ error: "token_expired_or_used", code: "token_expired_or_used" });
    return;
  }

  try {
    const { admin } = createAuthClients();
    const { data, error } = await admin.auth.admin.getUserById(payload.uid);
    const user = data?.user;
    if (error) {
      res.status(503).json({ error: "signup_verification_unavailable" });
      return;
    }
    if (!user) {
      res.status(400).json({ error: "token_expired_or_used", code: "token_expired_or_used" });
      return;
    }
    const email = user.email ?? "";
    if (Boolean(user.email_confirmed_at)) {
      res.status(200).json(
        VerifySignupResponse.parse({ status: "already_verified", email }),
      );
      return;
    }

    const appMetadata = user.app_metadata ?? {};
    const storedExpiry = Number(appMetadata.signup_verify_exp ?? 0);
    if (
      appMetadata.signup_verify_nonce !== payload.n ||
      !Number.isFinite(storedExpiry) ||
      Date.now() > storedExpiry
    ) {
      res.status(400).json({ error: "token_expired_or_used", code: "token_expired_or_used" });
      return;
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      email_confirm: true,
      app_metadata: {
        ...appMetadata,
        signup_verify_nonce: null,
        signup_verify_exp: null,
      },
    });
    if (updateError) {
      req.log?.warn(
        { route: "/api/auth/verify-signup", errorCode: "signup_verification_update_failed" },
        "Signup verification update failed",
      );
      res.status(503).json({ error: "signup_verification_unavailable" });
      return;
    }
    try {
      void sendPostVerificationWelcomeEmail(email, user.id).catch(() => {
        req.log?.warn(
          {
            route: "/api/auth/verify-signup",
            errorCode: "post_verification_welcome_email_failed",
          },
          "Post-verification welcome email failed",
        );
      });
    } catch {
      req.log?.warn(
        {
          route: "/api/auth/verify-signup",
          errorCode: "post_verification_welcome_email_failed",
        },
        "Post-verification welcome email failed",
      );
    }
    res.status(200).json(VerifySignupResponse.parse({ status: "verified", email }));
  } catch {
    res.status(503).json({ error: "signup_verification_unavailable" });
  }
});

async function resolveResetTarget(
  admin: SupabaseClient,
  identifier: string,
): Promise<{ email: string; fullName: string }> {
  if (identifier.includes("@")) {
    const email = normalizeEmail(identifier);
    const { data } = await admin
      .from("profiles")
      .select("full_name")
      .eq("email", email)
      .maybeSingle();
    return {
      email,
      fullName: typeof data?.full_name === "string" ? data.full_name : "",
    };
  }

  const { data: profiles, error } = await admin
    .from("profiles")
    .select("email, full_name")
    .eq("id_number", identifier)
    .limit(2);
  if (error) throw error;
  if (profiles && profiles.length > 1) {
    throw new Error("identity mapping is ambiguous");
  }
  const profile = profiles?.[0];
  const email =
    typeof profile?.email === "string" && profile.email.includes("@")
      ? normalizeEmail(profile.email)
      : internalIdentityEmail(identifier);
  return {
    email,
    fullName: typeof profile?.full_name === "string" ? profile.full_name : "",
  };
}

async function deliverPasswordReset(identifier: string, idempotencyKey: string): Promise<void> {
  const { admin } = createAuthClients();
  const target = await resolveResetTarget(admin, identifier);
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email: target.email,
    options: { redirectTo: `${publicAppOrigin()}/auth?type=recovery` },
  });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    throw new Error("recovery link generation failed");
  }
  // token_hash travels in the query so mail clients and iOS link handlers that
  // drop URL fragments still deliver it; the client scrubs it immediately.
  const resetUrl = `${publicAppOrigin()}/auth?${new URLSearchParams({
    type: "recovery",
    token_hash: tokenHash,
  }).toString()}`;
  const sent = await sendPasswordResetEmail({
    email: target.email,
    fullName: target.fullName,
    resetLink: resetUrl,
    idempotencyKey,
  });
  if (!sent) throw new Error("recovery email delivery failed");
}

router.post("/auth/id-login", async (req, res): Promise<void> => {
  const parsed = LoginWithIdentityNumberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "יש להזין מספר זהות וסיסמה תקינים" });
    return;
  }
  const identityNumber = parsed.data.idNumber.trim();
  const bucketKey = digest(`${req.ip || "unknown"}:${identityNumber}`);
  if (limited(idLoginBuckets, bucketKey, 5, 15 * 60_000)) {
    res.status(429).json({ error: "בוצעו יותר מדי ניסיונות כניסה. נסו שוב מאוחר יותר." });
    return;
  }

  try {
    const { admin, anon } = createAuthClients();
    const { data: profiles, error: profileError } = await admin
      .from("profiles")
      .select("email")
      .eq("id_number", identityNumber)
      .limit(2);
    if (profileError) throw profileError;
    if (profiles && profiles.length > 1) {
      res.status(401).json({ error: "פרטי הכניסה אינם תקינים", code: "invalid_credentials" });
      return;
    }
    const profileEmail =
      typeof profiles?.[0]?.email === "string" && profiles[0].email.includes("@")
        ? normalizeEmail(profiles[0].email)
        : internalIdentityEmail(identityNumber);
    const { data, error } = await anon.auth.signInWithPassword({
      email: profileEmail,
      password: parsed.data.password,
    });
    if (error || !data.session) {
      if (hasEmailNotConfirmedCode(error)) {
        res.status(403).json({
          error: "כתובת האימייל עדיין לא אומתה. אשרו את הקישור שנשלח למייל כדי להתחבר.",
          code: "email_not_confirmed",
        });
        return;
      }
      res.status(401).json({ error: "פרטי הכניסה אינם תקינים", code: "invalid_credentials" });
      return;
    }
    res.set("Cache-Control", "no-store").status(200).json(
      LoginWithIdentityNumberResponse.parse({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      }),
    );
  } catch {
    res.status(503).json({ error: "לא ניתן להתחבר כרגע. נסו שוב מאוחר יותר." });
  }
});

router.post("/auth/password-reset", async (req, res): Promise<void> => {
  const parsed = RequestPasswordResetBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "יש להזין כתובת אימייל או מספר זהות תקינים" });
    return;
  }
  const identifier = parsed.data.identifier.trim();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(identifier);
  const isIdentityNumber = /^\d{5,9}$/u.test(identifier);
  if ((!isEmail && !isIdentityNumber) || (identifier.includes("@") && !isEmail)) {
    res.status(400).json({ error: "יש להזין כתובת אימייל או מספר זהות תקינים" });
    return;
  }

  const key = digest(normalizeEmail(identifier));
  const ipKey = digest(`ip:${req.ip || "unknown"}`);
  const now = Date.now();
  for (const [dedupeKey, expiry] of resetDedupe) {
    if (expiry <= now) resetDedupe.delete(dedupeKey);
  }
  if (
    limited(resetBuckets, ipKey, 10, 15 * 60_000) ||
    limited(resetBuckets, key, 3, 60 * 60_000)
  ) {
    res.status(429).json({ error: "בוצעו יותר מדי בקשות. נסו שוב מאוחר יותר." });
    return;
  }
  if (!resetDedupe.has(key)) {
    resetDedupe.set(key, now + 60_000);
    const idempotencyKey = randomUUID();
    const requestLogger = req.log;
    const backgroundStartedAt = Date.now();
    const timer = setTimeout(() => {
      void deliverPasswordReset(identifier, idempotencyKey).catch((error: unknown) => {
        requestLogger?.warn(
          {
            route: "/api/auth/password-reset",
            statusCode: 202,
            durationMs: Date.now() - backgroundStartedAt,
            errorCode: error instanceof Error ? "password_reset_delivery_failed" : "unclassified",
          },
          "Background password reset delivery failed",
        );
      });
    }, 0);
    timer.unref();
  }

  res.set("Cache-Control", "no-store").status(202).json(
    RequestPasswordResetResponse.parse(PASSWORD_RESET_RESPONSE),
  );
});

router.post("/auth/client-event", (req, res): void => {
  const ipKey = digest(`client-event:${req.ip || "unknown"}`);
  if (limited(clientEventBuckets, ipKey, 30, 15 * 60_000)) {
    res.status(429).json({ error: "בוצעו יותר מדי בקשות. נסו שוב מאוחר יותר." });
    return;
  }
  const parsed = AuthClientEventStrictBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "אירוע לא תקין" });
    return;
  }
  // Only closed enum values are logged: no identifiers, emails, tokens, or IP.
  req.log?.info(
    {
      event: "auth_client_error",
      flow: parsed.data.flow,
      outcome: parsed.data.outcome,
      errorCode: parsed.data.error_code,
      ...(parsed.data.http_status !== undefined ? { httpStatus: parsed.data.http_status } : {}),
    },
    "Auth client error reported",
  );
  res.set("Cache-Control", "no-store").status(204).end();
});

export default router;
