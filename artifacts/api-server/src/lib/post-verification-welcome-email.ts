import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";
import {
  buildPwaInstallGuideEmailHtml,
  PWA_INSTALL_GUIDE_EMAIL_TEXT,
} from "./pwa-install-guide-email";
import { publicAppOrigin } from "./public-app-url";

export const POST_VERIFICATION_WELCOME_SUBJECT =
  "ברוכים הבאים ל-StepUp! החשבון שלך מוכן (+ גישה מהירה ממסך הבית בנייד)";

export function buildPostVerificationWelcomeEmail() {
  const appUrl = publicAppOrigin().replace(/\/$/, "");
  return {
    subject: POST_VERIFICATION_WELCOME_SUBJECT,
    text: [
      "ברוכים הבאים ל-StepUp!",
      "",
      "שמחים שהצטרפת. אפשר כבר עכשיו לפתוח תיק ראשון, לתעד מפגשים וליצור סיכומים ותוכניות עבודה חכמות.",
      "",
      `כניסה למערכת: ${appUrl}`,
      "",
      PWA_INSTALL_GUIDE_EMAIL_TEXT,
    ].join("\n"),
    html: buildEmailDocument(`
      ${buildEmailBrandHeader(appUrl)}
      <h1 style="margin:0 0 16px;color:#115e59;font-size:26px;line-height:1.5;">
        ברוכים הבאים ל-StepUp!
      </h1>
      <p style="margin:0 0 14px;font-size:16px;line-height:1.8;">שמחים שהצטרפת.</p>
      <p style="margin:0 0 20px;font-size:16px;line-height:1.8;">
        אפשר כבר עכשיו לפתוח תיק ראשון, לתעד מפגשים וליצור סיכומים ותוכניות עבודה חכמות.
      </p>
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
        <tr>
          <td align="center" bgcolor="#0f766e" style="background:#0f766e;border-radius:9px;">
            <a href="${appUrl}"
              style="display:block;padding:14px 24px;border-radius:9px;color:#ffffff;font-size:16px;font-weight:bold;line-height:1.5;text-align:center;text-decoration:none;">
              כניסה ל-StepUp
            </a>
          </td>
        </tr>
      </table>
      ${buildPwaInstallGuideEmailHtml()}
    `),
  };
}

export async function sendPostVerificationWelcomeEmail(
  email: string,
  userId: string,
): Promise<void> {
  if (isEmailDeliveryDisabled()) return;
  const from = process.env.MAIL_FROM;
  if (!from || !email.trim()) throw new Error("post_verification_welcome_email_not_configured");

  const response = await sendEmailViaProvider({
    method: "POST",
    headers: { "Idempotency-Key": `signup-welcome/${userId}` },
    body: {
      from,
      to: [email],
      ...buildPostVerificationWelcomeEmail(),
    },
  });
  if (!response.ok) throw new Error("post_verification_welcome_email_provider_rejected");
}
