import { createHash, createHmac } from "node:crypto";
import { documentDeliveryAppOrigin } from "./public-app-url";
import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";
import { appendCompactPwaReminderEmailText } from "./pwa-install-guide-email";

type PwaReminderEmailOptions = {
  includePwaReminder?: boolean;
};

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

export function deriveOrganizationEcologicalDeliveryToken(
  deliveryId: string,
  version: number,
  secret = process.env.SESSION_SECRET || "",
): string {
  if (!secret) throw new Error("SESSION_SECRET is required");
  return createHmac("sha256", secret)
    .update(`organization-ecological-document-delivery:${deliveryId}:${version}`)
    .digest("base64url");
}

export function buildDocumentDeliveryEmail(
  token: string,
  options: PwaReminderEmailOptions = {},
) {
  const url = `${documentDeliveryAppOrigin()}/document-download?token=${encodeURIComponent(token)}`;
  const subject = "מסמך חדש מוכן להורדה";
  const text = appendCompactPwaReminderEmailText([
    "שלום,",
    "",
    "מסמך חדש מוכן להורדה באזור המאובטח.",
    `להורדה: ${url}`,
    "",
    "הקישור תקף למשך 7 ימים.",
    "",
    "צוות StepUp",
  ].join("\n"), options.includePwaReminder === true);
  const html = buildEmailDocument([
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>מסמך חדש מוכן להורדה באזור המאובטח.</p>",
    `<p><a href="${url}">להורדת המסמך</a></p>`,
    "<p>הקישור תקף למשך 7 ימים.</p>",
    "<p>צוות StepUp</p>",
  ].join(""), options);
  return { subject, text, html };
}

export function buildOrganizationDocumentDeliveryEmail(
  token: string,
  options: PwaReminderEmailOptions = {},
) {
  const url = `${documentDeliveryAppOrigin()}/organization-document-download?token=${encodeURIComponent(token)}`;
  const subject = "מסמך ארגוני חדש מוכן להורדה";
  const text = appendCompactPwaReminderEmailText([
    "שלום,",
    "",
    "מסמך ארגוני חדש מוכן להורדה באזור המאובטח.",
    `להורדה: ${url}`,
    "",
    "הקישור תקף למשך 7 ימים ודורש התחברות לחשבון המטפל/ת.",
    "",
    "צוות StepUp",
  ].join("\n"), options.includePwaReminder === true);
  const html = buildEmailDocument([
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>מסמך ארגוני חדש מוכן להורדה באזור המאובטח.</p>",
    `<p><a href="${url}">להורדת המסמך</a></p>`,
    "<p>הקישור תקף למשך 7 ימים ודורש התחברות לחשבון המטפל/ת.</p>",
    "<p>צוות StepUp</p>",
  ].join(""), options);
  return { subject, text, html };
}

export function buildOrganizationEcologicalDocumentDeliveryEmail(
  token: string,
  options: PwaReminderEmailOptions = {},
) {
  const url = `${documentDeliveryAppOrigin()}/organization-ecological-download?token=${encodeURIComponent(token)}`;
  const subject = "מסמך ארגוני חדש מוכן להורדה";
  const text = appendCompactPwaReminderEmailText([
    "שלום,",
    "",
    "מסמך ארגוני מוכן להורדה באזור המאובטח.",
    `להורדה: ${url}`,
    "",
    "הקישור תקף למשך 7 ימים ודורש התחברות לחשבון מנהל/ת הארגון.",
    "",
    "צוות StepUp",
  ].join("\n"), options.includePwaReminder === true);
  const html = buildEmailDocument([
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>מסמך ארגוני מוכן להורדה באזור המאובטח.</p>",
    `<p><a href="${url}">להורדת המסמך</a></p>`,
    "<p>הקישור תקף למשך 7 ימים ודורש התחברות לחשבון מנהל/ת הארגון.</p>",
    "<p>צוות StepUp</p>",
  ].join(""), options);
  return { subject, text, html };
}