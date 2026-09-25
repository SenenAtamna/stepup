import { createHash, createHmac } from "node:crypto";
import { documentDeliveryAppOrigin } from "./public-app-url";
import { buildEmailBrandHeader } from "./email-brand";

export const DOCUMENT_DELIVERY_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashDeliveryToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function deriveDeliveryToken(
  deliveryId: string,
  version: number,
  secret = process.env.SESSION_SECRET || "",
): string {
  if (!secret) throw new Error("SESSION_SECRET is required");
  return createHmac("sha256", secret)
    .update(`document-delivery:${deliveryId}:${version}`)
    .digest("base64url");
}

export function deriveOrganizationDeliveryToken(
  deliveryId: string,
  version: number,
  secret = process.env.SESSION_SECRET || "",
): string {
  if (!secret) throw new Error("SESSION_SECRET is required");
  return createHmac("sha256", secret)
    .update(`school-clinic-document-delivery:${deliveryId}:${version}`)
    .digest("base64url");
}

export function buildDocumentDeliveryEmail(token: string) {
  const url = `${documentDeliveryAppOrigin()}/document-download?token=${encodeURIComponent(token)}`;
  const subject = "מסמך חדש מוכן להורדה";
  const text = [
    "שלום,",
    "",
    "מסמך חדש מוכן להורדה באזור המאובטח.",
    `להורדה: ${url}`,
    "",
    "הקישור תקף למשך 7 ימים.",
    "",
    "צוות StepUp",
  ].join("\n");
  const html = [
    '<div dir="rtl" lang="he" style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;font-family:Arial,sans-serif;line-height:1.7;color:#172033">',
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>מסמך חדש מוכן להורדה באזור המאובטח.</p>",
    `<p><a href="${url}">להורדת המסמך</a></p>`,
    "<p>הקישור תקף למשך 7 ימים.</p>",
    "<p>צוות StepUp</p>",
    "</div>",
  ].join("");
  return { subject, text, html };
}

export function buildOrganizationDocumentDeliveryEmail(token: string) {
  const url = `${documentDeliveryAppOrigin()}/organization-document-download?token=${encodeURIComponent(token)}`;
  const subject = "מסמך ארגוני חדש מוכן להורדה";
  const text = [
    "שלום,",
    "",
    "מסמך ארגוני חדש מוכן להורדה באזור המאובטח.",
    `להורדה: ${url}`,
    "",
    "הקישור תקף למשך 7 ימים ודורש התחברות לחשבון המטפל/ת.",
    "",
    "צוות StepUp",
  ].join("\n");
  const html = [
    '<div dir="rtl" lang="he" style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;font-family:Arial,sans-serif;line-height:1.7;color:#172033">',
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>מסמך ארגוני חדש מוכן להורדה באזור המאובטח.</p>",
    `<p><a href="${url}">להורדת המסמך</a></p>`,
    "<p>הקישור תקף למשך 7 ימים ודורש התחברות לחשבון המטפל/ת.</p>",
    "<p>צוות StepUp</p>",
    "</div>",
  ].join("");
  return { subject, text, html };
}