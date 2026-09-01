import { describe, expect, it } from "vitest";
import { ADMIN_WHATSAPP_E164, adminWhatsAppIssueUrl } from "./whatsapp-support";

describe("mobile WhatsApp issue reporting", () => {
  it("opens the configured support number with a safe issue template", () => {
    const url = adminWhatsAppIssueUrl("פרטי מטופל");
    const message = decodeURIComponent(url);

    expect(url).toContain(`https://wa.me/${ADMIN_WHATSAPP_E164}?text=`);
    expect(message).toContain("לדווח על תקלה");
    expect(message).toContain("פרטי מטופל");
    expect(message).not.toMatch(/מטופל [א-ת]+|ילד [א-ת]+/);
  });
});