// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PwaHomeRoute from "@/components/PwaHomeRoute";

vi.mock("@/pages/Index", () => ({
  default: () => <div data-testid="public-landing-page">דף הבית הציבורי</div>,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setStandaloneMode(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((media: string) => ({
      matches,
      media,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function renderRootRoute() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<PwaHomeRoute />} />
        <Route path="/dashboard" element={<div data-testid="dashboard">לוח העבודה</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("PWA standalone entry", () => {
  beforeEach(() => {
    setStandaloneMode(false);
    Object.defineProperty(window.navigator, "standalone", {
      configurable: true,
      value: false,
    });
  });

  it("replaces the root route with the dashboard in standalone display mode", async () => {
    setStandaloneMode(true);

    renderRootRoute();

    expect(await screen.findByTestId("dashboard")).toBeTruthy();
    expect(screen.queryByTestId("public-landing-page")).toBeNull();
  });

  it("recognizes iOS standalone mode when display-mode media query is false", async () => {
    Object.defineProperty(window.navigator, "standalone", {
      configurable: true,
      value: true,
    });

    renderRootRoute();

    expect(await screen.findByTestId("dashboard")).toBeTruthy();
    expect(screen.queryByTestId("public-landing-page")).toBeNull();
  });

  it("keeps the public landing page at the root in a regular browser", () => {
    renderRootRoute();

    expect(screen.getByTestId("public-landing-page")).toBeTruthy();
    expect(screen.queryByTestId("dashboard")).toBeNull();
  });
});
