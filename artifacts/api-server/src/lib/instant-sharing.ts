import { createHash, createHmac, randomBytes } from "node:crypto";

const CODE_PATTERN = /^STP-[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/;

export type InstantShareScope = "report_view" | "private_shared_plan";
export type InstantShareRole = "viewer" | "contributor";
export type InstantShareRateLimitAction = "create" | "preview" | "redeem";

export function createInstantShareCode(): string {
  const value = randomBytes(16).toString("hex").toUpperCase();
  return `STP-${value.slice(0, 8)}-${value.slice(8, 16)}-${value.slice(16, 24)}-${value.slice(24)}`;
}

export function isInstantShareCode(value: unknown): value is string {
  return typeof value === "string" && CODE_PATTERN.test(value.trim().toUpperCase());
}

export function hashInstantShareCode(value: string): string {
  const normalized = value.trim().toUpperCase();
  if (!CODE_PATTERN.test(normalized)) {
    throw new Error("invalid_instant_share_code");
  }
  const hex = normalized.slice(4).replaceAll("-", "");
  return createHash("sha256").update(Buffer.from(hex, "hex")).digest("hex");
}

export function createShareRateLimitFingerprint(
  key: string,
  kind: "user" | "ip",
  value: string,
  action: InstantShareRateLimitAction,
): string {
  return createHmac("sha256", key)
    .update(`${kind}:${action}:${value}`)
    .digest("hex");
}
