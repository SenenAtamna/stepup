import { describe, expect, it } from "vitest";
import {
  ADMIN_WHATSAPP_DISPLAY,
  ADMIN_WHATSAPP_E164,
  ADMIN_WHATSAPP_PRESETS,
  adminWhatsAppUrl,
  buildEmailVerificationWhatsAppMessage,
  israeliPhoneToE164,
  sendEmailVerificationViaWhatsApp,
  whatsAppUrlForNumber,
} from "@/lib/admin-help";

describe("admin WhatsApp help", () => {
  it("opens the admin number on WhatsApp", () => {
    expect(ADMIN_WHATSAPP_DISPLAY).toBe("054-9397798");
    expect(adminWhatsAppUrl()).toBe(`https://wa.me/${ADMIN_WHATSAPP_E164}`);
    expect(adminWhatsAppUrl("שלום")).toContain("text=");
    expect(adminWhatsAppUrl("שלום")).toContain("972549397798");
  });

  it("supports one combined help and issue-report message", () => {
    const url = adminWhatsAppUrl(ADMIN_WHATSAPP_PRESETS.support);
    const message = decodeURIComponent(url.split("text=")[1] || "");
    expect(message).toContain("עזרה");
    expect(message).toContain("תקלה");
    expect(url).toContain("text=");
  });

  it("prefills a payment-details request", () => {
    const url = adminWhatsAppUrl(ADMIN_WHATSAPP_PRESETS.payment);
    expect(decodeURIComponent(url)).toContain("פרטי תשלום");
    expect(url).toContain("972549397798");
  });

  it("prefills a safe issue report without child details", () => {
    const url = adminWhatsAppUrl(ADMIN_WHATSAPP_PRESETS.issue);
    const message = decodeURIComponent(url);
    expect(message).toContain("לדווח על תקלה");
    expect(message).toContain("תיאור התקלה");
    expect(message).not.toMatch(/מטופל|ילד|תל"א/);
  });

  it("converts Israeli numbers for a therapist WhatsApp chat", () => {
    expect(israeliPhoneToE164("054-9397798")).toBe("972549397798");
    expect(whatsAppUrlForNumber("050-1234567", "שלום")).toContain("https://wa.me/972501234567");
    expect(whatsAppUrlForNumber("050-1234567", "שלום")).toContain("text=");
    expect(whatsAppUrlForNumber("123")).toBeNull();
  });

  it("creates a friendly branded email-verification WhatsApp draft", () => {
    const message = buildEmailVerificationWhatsAppMessage(
      "מטפלת חדשה",
      "https://stepupapp.co/auth",
    );
    expect(message).toContain("שמנו לב שחשבון StepUp שלך עדיין לא אומת");
    expect(message).toContain("שלחנו עכשיו קישור אימות לכתובת האימייל שלך");
    expect(message).toContain("https://stepupapp.co/auth");
    expect(message).toContain("אם כבר אימתת את החשבון, אפשר להתעלם");

    const url = sendEmailVerificationViaWhatsApp(
      "050-1234567",
      "מטפלת חדשה",
      "https://stepupapp.co/auth",
    );
    expect(url).toContain("https://wa.me/972501234567?text=");
    expect(decodeURIComponent(url || "")).toContain("https://stepupapp.co/auth");
  });
});
