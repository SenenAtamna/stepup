import { buildEmailBrandHeader } from "./email-brand";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { documentDeliveryAppOrigin } from "./public-app-url";

export function buildOrganizationIepSavedEmail() {
  const url = `${documentDeliveryAppOrigin()}/organization`;
  const subject = "תוכנית תל״א נשמרה ב-StepUp";
  const text = [
    "שלום,",
    "",
    "תוכנית התל״א נשמרה ומוכנה לצפייה באזור הארגוני המאובטח.",
    `לפתיחת התיק: ${url}`,
    "",
    "יש להתחבר לחשבון המטפל/ת כדי לצפות במסמך.",
    "",
    "צוות StepUp",
  ].join("\n");
  const html = [
    '<div dir="rtl" lang="he" style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;font-family:Arial,sans-serif;line-height:1.7;color:#172033">',
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>תוכנית התל״א נשמרה ומוכנה לצפייה באזור הארגוני המאובטח.</p>",
    `<p><a href="${url}">לפתיחת התיק הארגוני</a></p>`,
    "<p>יש להתחבר לחשבון המטפל/ת כדי לצפות במסמך.</p>",
    "<p>צוות StepUp</p>",
    "</div>",
  ].join("");
  return { subject, text, html };
}

export async function sendOrganizationIepSavedEmail(input: {
  iepId: string;
  updatedAt: string;
  recipientEmail: string;
}) {
  if (isEmailDeliveryDisabled()) return false;
  if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
  const mail = buildOrganizationIepSavedEmail();
  const response = await sendEmailViaProvider({
    method: "POST",
    headers: { "Idempotency-Key": `organization-iep-saved/${input.iepId}/${input.updatedAt}` },
    body: { from: process.env.MAIL_FROM, to: [input.recipientEmail], ...mail },
  });
  if (!response.ok) throw new Error(`email provider status ${response.status}`);
  return true;
}
