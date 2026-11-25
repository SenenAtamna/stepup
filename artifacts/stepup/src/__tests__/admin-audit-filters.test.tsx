// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const { fixture } = vi.hoisted(() => ({
  fixture: { entries: [] as Array<Record<string, unknown>> },
}));

vi.mock("@/hooks/use-audit-log", () => ({
  useAuditLog: () => ({
    entries: fixture.entries,
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/components/AdminDataError", () => ({
  AdminDataError: () => null,
}));

import AdminAudit from "@/pages/admin/AdminAudit";

describe("admin audit filtering and pagination", () => {
  afterEach(() => {
    cleanup();
    fixture.entries = [];
  });

  it("filters by action and target and paginates matching records", () => {
    fixture.entries = Array.from({ length: 27 }, (_, index) => ({
      id: `audit-${index + 1}`,
      admin_id: "admin-1",
      admin_name: "מנהלת",
      action: index % 2 === 0 ? "עדכון משתמש" : "מחיקת משתמש",
      target_type: index % 3 === 0 ? "profile" : "organization",
      target_id: `target-${index + 1}`,
      details: { index },
      created_at: `2026-10-${String((index % 28) + 1).padStart(2, "0")}T12:00:00.000Z`,
    }));

    render(<AdminAudit />);
    expect(screen.getByText("עמוד 1 מתוך 3")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(13);

    fireEvent.click(screen.getByRole("button", { name: "לעמוד הבא" }));
    expect(screen.getByText("עמוד 2 מתוך 3")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("סינון לפי פעולה"), {
      target: { value: "עדכון משתמש" },
    });
    fireEvent.change(screen.getByLabelText("סינון לפי סוג יעד"), {
      target: { value: "profile" },
    });

    expect(screen.queryByText(/עמוד \d+ מתוך 3/)).toBeNull();
    expect(screen.getAllByRole("row").length).toBeGreaterThan(1);
    expect(screen.getByText("מוצגות 5 מתוך 5 רשומות")).toBeTruthy();
    const visibleRows = screen.getAllByRole("row").slice(1);
    expect(visibleRows).toHaveLength(5);
    expect(
      visibleRows.every((row) => row.textContent?.includes("עדכון משתמש")),
    ).toBe(true);
    expect(
      visibleRows.every((row) => !row.textContent?.includes("מחיקת משתמש")),
    ).toBe(true);
  });

  it("searches target IDs and preserves filtered CSV export", async () => {
    fixture.entries = [
      {
        id: "audit-one",
        admin_id: "admin-1",
        admin_name: "מנהלת",
        action: "עדכון משתמש",
        target_type: "profile",
        target_id: "target-unique-42",
        details: { note: "matched detail" },
        created_at: "2026-10-25T12:00:00.000Z",
      },
      {
        id: "audit-two",
        admin_id: "admin-1",
        admin_name: "מנהלת",
        action: "מחיקת משתמש",
        target_type: "organization",
        target_id: "other-target",
        details: { note: "unmatched detail" },
        created_at: "2026-10-24T12:00:00.000Z",
      },
    ];
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:test");
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    render(<AdminAudit />);
    fireEvent.change(screen.getByPlaceholderText("חיפוש ביומן..."), {
      target: { value: "TARGET-UNIQUE-42" },
    });
    expect(screen.getByText("מוצגות 1 מתוך 1 רשומות")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "ייצוא CSV" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);

    const csvBlob = createObjectURL.mock.calls[0][0] as Blob;
    const csv = await csvBlob.text();
    expect(csv).toContain("עדכון משתמש");
    expect(csv).toContain("matched detail");
    expect(csv).not.toContain("unmatched detail");
    createObjectURL.mockRestore();
    click.mockRestore();
  });
});
