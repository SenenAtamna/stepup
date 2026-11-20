// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Index from "@/pages/Index";

vi.mock("@/components/AdminWhatsAppHelp", () => ({
  AdminWhatsAppHelp: () => null,
}));

vi.mock("@/lib/analytics", () => ({
  captureCampaignAttribution: vi.fn(),
  getCampaignQueryString: () => "",
  trackCampaignEvent: vi.fn(),
  trackEvent: vi.fn(),
}));

afterEach(cleanup);

beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((media: string) => ({
      matches: true,
      media,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe("public homepage", () => {
  it("shows the main benefit, signup action, and product preview without authentication", () => {
    render(
      <MemoryRouter>
        <Index />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("כל התכנון החינוכי־טיפולי");
    expect(screen.getByRole("link", { name: /פתחו חשבון בחינם/ }).getAttribute("href")).toBe("/join");
    expect(screen.getByRole("link", { name: "כניסה למערכת" }).getAttribute("href")).toBe("/auth");
    expect(screen.getByRole("link", { name: "הכירו את מסלולי העבודה" }).getAttribute("href")).toBe("#planning-paths");
    expect(screen.getByRole("heading", { name: "תל״א אקולוגית משותפת" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "תח״י — תוכנית חינוכית יחידנית" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "תוכנית תחומית עצמאית" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "מותאם לכל איש צוות" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "מסמכי Word ומעקב התקדמות" })).toBeTruthy();
    expect(screen.getByText("תיק ילד")).toBeTruthy();
    expect(screen.getByText("גן חובה (גיל 5) · ריפוי בעיסוק")).toBeTruthy();
  });
});
