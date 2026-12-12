// @vitest-environment jsdom

import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/AdminWhatsAppHelp", () => ({
  AdminWhatsAppHelp: () => null,
}));
vi.mock("@/components/BrandMark", () => ({
  BrandMark: () => <span aria-hidden="true" />,
  StepUpWordmark: () => <span>StepUp</span>,
}));
vi.mock("@/components/MetaTrackingConsent", () => ({
  MetaTrackingPreferences: () => null,
  GoogleAdsTrackingPreferences: () => null,
}));
vi.mock("@/components/ClinicalWorkDisclaimer", () => ({
  ClinicalWorkDisclaimer: () => null,
}));

import PrivacyCenter from "@/pages/PrivacyCenter";

describe("PrivacyCenter public preferences", () => {
  it("explains separate email and Google Ads preferences without exposing a public email toggle", () => {
    render(
      <MemoryRouter>
        <PrivacyCenter />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "עדכונים במייל" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "מדידת פרסום של Google Ads" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "מדידת פרסום של Meta" })).toBeTruthy();
    expect(screen.getByText(/רק לאחר אישור נשלחת מדידת צפייה בדף הבית/)).toBeTruthy();
    expect(screen.getByText(/לא נשלחים ערכי טופס, פרטי זהות או מידע רפואי וקליני/)).toBeTruthy();
    expect(
      screen.getByText(/ההרשמה לעדכונים על חידושים ויכולות ב-STEPUP היא לבחירתך/),
    ).toBeTruthy();
    expect(
      screen.getByText(/נפרדת מהודעות שירות ב-WhatsApp או ב-SMS/),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "כניסה לניהול העדפות העדכונים במייל" }).getAttribute("href"),
    ).toBe("/auth");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "שמירת העדפה" })).toBeNull();
  });
});
