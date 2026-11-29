import { buildEmailBrandHeader } from "./email-brand";
import { documentDeliveryAppOrigin } from "./public-app-url";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";

export function buildGenericAiJobCompletionEmail(targetRoute: string) {
  const origin = documentDeliveryAppOrigin();
  const safeRoute = targetRoute.startsWith("/") && !targetRoute.startsWith("//")
    ? targetRoute
    : "/dashboard";
  const url = new URL(safeRoute, `${origin}/`).toString();
  const escapedUrl = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const subject = "התוכן שביקשת ב-StepUp מוכן לצפייה";
  const text = `שלום,\n\nהתוכן שביקשת מוכן כעת ב-StepUp.\nלצפייה ישירה היכנס/י למערכת: ${url}\n\nצוות StepUp`;
  const html = [
    '<div dir="rtl" lang="he" style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;font-family:Arial,sans-serif;line-height:1.7;color:#172033">',
    buildEmailBrandHeader(),
    "<p>שלום,</p>",
    "<p>התוכן שביקשת מוכן כעת ב-StepUp.</p>",
    `<p><a href="${escapedUrl}">לצפייה ישירה במערכת</a></p>`,
    "<p>צוות StepUp</p>",
    "</div>",
  ].join("");
  return { subject, text, html };
}

export async function sendGenericAiJobCompletionEmail(input: {
  jobId: string;
  email: string | undefined;
  targetRoute: string;
}): Promise<boolean> {
  if (
    !input.email
    || !process.env.MAIL_FROM
    || process.env.NODE_ENV === "test"
    || isEmailDeliveryDisabled()
  ) return false;
  try {
    await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `ai-job-ready/${input.jobId}` },
      body: {
        from: process.env.MAIL_FROM,
        to: [input.email],
        ...buildGenericAiJobCompletionEmail(input.targetRoute),
      },
    });
    return true;
  } catch {
    // Never log recipient addresses, clinical input, provider payloads, or errors.
    console.warn("[ai-jobs] completion email failed", { jobId: input.jobId, code: "email_delivery_failed" });
    return false;
  }
}
