// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InlineLoader } from "@/components/InlineLoader";
import { TableRowsSkeleton } from "@/components/ui/page-skeletons";
import { PageContentSkeleton } from "@/components/ui/page-skeletons";

afterEach(cleanup);

describe("shared loading components", () => {
  it("renders an accessible page skeleton without a duplicate brand", () => {
    const { container } = render(<PageContentSkeleton />);
    const status = screen.getByRole("status", { name: "טוען תוכן" });

    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.getAttribute("data-testid")).toBe("page-content-skeleton");
    expect(screen.queryByText("StepUp")).toBeNull();
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("renders stable skeleton rows and cells for admin tables", () => {
    const { container } = render(
      <table>
        <tbody>
          <TableRowsSkeleton columns={6} rows={3} />
        </tbody>
      </table>,
    );

    expect(container.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(container.querySelectorAll("tbody tr:first-child td")).toHaveLength(6);
    expect(container.querySelector("tbody tr[aria-hidden='true']")).toBeTruthy();
  });

  it("uses one compact branded spinner and Hebrew status label", () => {
    const { container } = render(<InlineLoader label="טוען מסמכים…" />);
    const status = screen.getByRole("status", { name: "טוען מסמכים…" });
    const spinner = container.querySelector("svg");

    expect(status.textContent).toContain("טוען מסמכים…");
    expect(spinner?.getAttribute("class")).toContain("text-[#146C64]");
    expect(spinner?.getAttribute("class")).toContain("h-4");
  });
});
