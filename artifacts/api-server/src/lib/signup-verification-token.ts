import {
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

const SIGNUP_VERIFICATION_DOMAIN = "stepup-signup-email-verify-v1";
const SIGNUP_VERIFICATION_LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface SignupVerificationTokenPayload {
  uid: string;
  n: string;
  exp: number;
}

export interface IssuedSignupVerificationToken {
  token: string;
  nonce: string;
  expiresAt: number;
}

function signingKey(): Buffer {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    return createHmac("sha256", serviceRoleKey)
      .update(SIGNUP_VERIFICATION_DOMAIN)
      .digest();
  }
  if (process.env.NODE_ENV === "test") {
    return createHmac("sha256", "stepup-test-only-signing-key")
      .update(SIGNUP_VERIFICATION_DOMAIN)
      .digest();
  }
  throw new Error("Signup verification signing key unavailable");
}

function isPayload(value: unknown): value is SignupVerificationTokenPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Record<string, unknown>;
  return typeof payload.uid === "string" &&
    payload.uid.length > 0 &&
    typeof payload.n === "string" &&
    payload.n.length > 0 &&
    typeof payload.exp === "number" &&
    Number.isSafeInteger(payload.exp);
}

function signatureFor(encodedPayload: string): Buffer {
  return createHmac("sha256", signingKey()).update(encodedPayload).digest();
}

export function issueSignupVerificationToken(
  userId: string,
  now: number = Date.now(),
): IssuedSignupVerificationToken {
  const nonce = randomUUID();
  const expiresAt = now + SIGNUP_VERIFICATION_LIFETIME_MS;
  return {
    token: signSignupVerificationToken(userId, nonce, expiresAt),
    nonce,
    expiresAt,
  };
}

export function signSignupVerificationToken(
  userId: string,
  nonce: string,
  expiresAt: number,
): string {
  if (
    !userId.trim() ||
    !nonce.trim() ||
    !Number.isSafeInteger(expiresAt)
  ) {
    throw new Error("Invalid signup verification token fields");
  }
  const payload: SignupVerificationTokenPayload = { uid: userId, n: nonce, exp: expiresAt };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = signatureFor(encodedPayload).toString("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySignupVerificationToken(
  token: string,
  now: number = Date.now(),
): SignupVerificationTokenPayload | null {
  const [encodedPayload, encodedSignature, ...extra] = token.split(".");
  if (
    extra.length > 0 ||
    !encodedPayload ||
    !encodedSignature ||
    !/^[A-Za-z0-9_-]+$/u.test(encodedPayload) ||
    !/^[A-Za-z0-9_-]+$/u.test(encodedSignature)
  ) {
    return null;
  }

  let payload: unknown;
  let providedSignature: Buffer;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as unknown;
    providedSignature = Buffer.from(encodedSignature, "base64url");
  } catch {
    return null;
  }
  if (!isPayload(payload)) return null;

  let expectedSignature: Buffer;
  try {
    expectedSignature = signatureFor(encodedPayload);
  } catch {
    return null;
  }
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature) ||
    payload.exp <= now
  ) {
    return null;
  }
  return payload;
}
