// @vitest-environment jsdom
import React, { useState } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { CalendarDays, Home, Users } from "lucide-react";
import MobileBottomNav, { type MobileBottomNavItem } from "@/components/MobileBottomNav";

const items: MobileBottomNavItem[] = [
  {
    id: "home",
    label: "בית",
    icon: Home,
    to: "/dashboard",
    isActive: (pathname, hash) => pathname === "/dashboard" && hash !== "#patient-list",
  },
  {
    id: "patients",
    label: "מטופלים",
    icon: Users,
    to: "/dashboard#patient-list",
    isActive: (pathname, hash) =>
      pathname.startsWith("/child/")
      || (pathname === "/dashboard" && hash === "#patient-list"),
  },
  {
    id: "calendar",
    label: "יומן",
    icon: CalendarDays,
    to: "/calendar",
    isActive: (pathname) => pathname === "/calendar",
  },
];

function LocationProbe() {
  const { pathname, hash } = useLocation();
  return <output data-testid="current-location">{`${pathname}${hash}`}</output>;
}

function NavigationHarness({ initialPath }: { initialPath: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <MemoryRouter initialEntries={[initialPath]}>
      <MobileBottomNav
        items={items}
        onOpenMore={() => setMenuOpen(true)}
        isMoreOpen={menuOpen}
      />
      <LocationProbe />
      {menuOpen ? <div role="dialog" aria-label="תפריט מלא">כל המסכים</div> : null}
    </MemoryRouter>
  );
}

const originalVisualViewportDescriptor = Object.getOwnPropertyDescriptor(window, "visualViewport");
const originalInnerHeightDescriptor = Object.getOwnPropertyDescriptor(window, "innerHeight");
const source = (path: string) => readFileSync(resolve(__dirname, path), "utf8");

afterEach(() => {
  cleanup();
  if (originalVisualViewportDescriptor) {
    Object.defineProperty(window, "visualViewport", originalVisualViewportDescriptor);
  } else {
    Reflect.deleteProperty(window, "visualViewport");
  }
  if (originalInnerHeightDescriptor) {
    Object.defineProperty(window, "innerHeight", originalInnerHeightDescriptor);
  }
});

describe("authenticated mobile bottom navigation", () => {
  it("shows Hebrew tabs and marks the patient tab active on nested patient routes", () => {
    render(<NavigationHarness initialPath="/child/child-42" />);

    expect(screen.getByRole("navigation", { name: "ניווט מהיר" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /בית/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /מטופלים/ }).getAttribute("aria-current"))
      .toBe("page");
    expect(screen.getByRole("link", { name: /יומן/ })).toBeTruthy();
    expect(screen.getByTestId("mobile-nav-more").textContent).toContain("עוד");
  });

  it("navigates to existing tabs and opens the full menu from More", () => {
    render(<NavigationHarness initialPath="/dashboard" />);

    expect(screen.getByRole("link", { name: /בית/ }).getAttribute("aria-current"))
      .toBe("page");
    fireEvent.click(screen.getByRole("link", { name: /מטופלים/ }));
    expect(screen.getByTestId("current-location").textContent).toBe("/dashboard#patient-list");

    fireEvent.click(screen.getByRole("link", { name: /יומן/ }));
    expect(screen.getByTestId("current-location").textContent).toBe("/calendar");

    const moreButton = screen.getByRole("button", { name: "עוד" });
    fireEvent.click(moreButton);
    expect(screen.getByRole("dialog", { name: "תפריט מלא" })).toBeTruthy();
    expect(moreButton.getAttribute("aria-expanded")).toBe("true");
  });

  it.each(["/", "/auth", "/join", "/pricing", "/privacy"])(
    "does not show the mobile navigation on public route %s",
    (route) => {
      render(<NavigationHarness initialPath={route} />);
      expect(screen.queryByRole("navigation", { name: "ניווט מהיר" })).toBeNull();
    },
  );

  it("hides while the virtual keyboard reduces the visual viewport", async () => {
    let viewportHeight = 800;
    const visualViewport = new EventTarget() as VisualViewport;
    Object.defineProperty(visualViewport, "height", {
      configurable: true,
      get: () => viewportHeight,
    });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: visualViewport,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 800,
    });

    render(<NavigationHarness initialPath="/dashboard" />);
    expect(screen.getByRole("navigation", { name: "ניווט מהיר" })).toBeTruthy();

    viewportHeight = 440;
    act(() => visualViewport.dispatchEvent(new Event("resize")));
    await waitFor(() => {
      expect(screen.queryByRole("navigation", { name: "ניווט מהיר" })).toBeNull();
    });

    viewportHeight = 780;
    act(() => visualViewport.dispatchEvent(new Event("resize")));
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: "ניווט מהיר" })).toBeTruthy();
    });
  });

  it("renders the floating dock with safe-area and scroll clearance", () => {
    const nav = render(<NavigationHarness initialPath="/dashboard" />)
      .getByRole("navigation", { name: "ניווט מהיר" });
    expect(nav.className).toContain("mobile-bottom-nav");
    expect(nav.className).toContain("backdrop-blur-xl");
    expect(nav.className).toContain("rounded-[24px]");
    expect(source("../globals.css")).toContain("-webkit-backdrop-filter: blur(24px)");
    expect(source("../globals.css")).toContain("background-color: rgb(255 255 255 / 0.97)");
    const dock = screen.getByTestId("mobile-nav-dock");
    expect(dock.className).toContain("fixed");
    expect(dock.className).toContain("z-40");
    expect(dock.className).toContain("pointer-events-none");
    expect(dock.className).toContain("md:hidden");
    expect(dock.className).toContain("print:hidden");
    expect(dock.className).toContain("pb-[max(0.75rem,env(safe-area-inset-bottom))]");
    const activeHome = screen.getByTestId("mobile-nav-home");
    expect(activeHome.className).toContain("bg-[#E6F4F1]");
    expect(activeHome.className).toContain("text-[#146C64]");
    expect(activeHome.className).not.toContain("bg-primary/5");
    expect(activeHome.querySelector("svg")?.getAttribute("stroke-width")).toBe("2.25");
    expect(screen.getByTestId("mobile-nav-calendar").querySelector("svg")
      ?.getAttribute("stroke-width")).toBe("1.8");
    expect(screen.getByTestId("mobile-nav-home").className).toContain("min-h-[50px]");
    expect(source("../components/DashboardLayout.tsx"))
      .toContain("pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))]");
    expect(source("../components/AdminLayout.tsx"))
      .toContain("pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))]");
    expect(source("../pages/ChildProfile.tsx"))
      .toContain("bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))]");
    expect(source("../components/ui/dialog.tsx")).toContain("z-50");
    expect(source("../components/ui/sheet.tsx")).toContain("z-50");
    expect(source("../components/DashboardLayout.tsx")).toContain("hidden xl:flex");
    expect(source("../components/AdminLayout.tsx")).toContain("hidden xl:flex");
  });
});
