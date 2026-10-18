import { publicAppOrigin } from "./public-app-url";

/**
 * Shared, privacy-safe branding for transactional emails.
 *
 * Email clients commonly block inline SVG and data URLs, so use the public
 * PNG favicon served by the app. The alt text keeps the message identifiable
 * when remote images are disabled.
 */
export function buildEmailBrandHeader(appOrigin = publicAppOrigin()): string {
  const logoUrl = `${appOrigin.replace(/\/$/, "")}/favicon.png`;

  return `
    <div style="margin:0 0 28px;text-align:center;">
      <img
        src="${logoUrl}"
        alt="StepUp"
        width="64"
        height="64"
        style="display:block;width:64px;height:64px;margin:0 auto 10px;border:0;border-radius:16px;"
      />
      <div style="color:#0f172a;font-size:22px;font-weight:700;line-height:1.2;">StepUp</div>
    </div>
  `;
}