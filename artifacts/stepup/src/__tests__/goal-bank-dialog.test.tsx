// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GoalBankDialog from "@/components/GoalBankDialog";

afterEach(cleanup);

describe("GoalBankDialog search", () => {
  it("finds goals in other categories and shows their category", () => {
    render(<GoalBankDialog onSelect={vi.fn()} profession="קלינאית תקשורת" />);

    fireEvent.click(screen.getByRole("button", { name: /בנק מטרות מקצועי/ }));
    fireEvent.change(screen.getByPlaceholderText("חיפוש מטרה..."), {
      target: { value: "מובנות הדיבור" },
    });

    const result = screen.getByTestId("goal-bank-search-result");
    expect(result.textContent).toContain("שיפור מובנות הדיבור בשיח ספונטני");
    expect(result.textContent).toContain("דיבור ומבנה");
  });

  it("selects a search result directly", () => {
    const onSelect = vi.fn();
    render(<GoalBankDialog onSelect={onSelect} profession="קלינאית תקשורת" />);

    fireEvent.click(screen.getByRole("button", { name: /בנק מטרות מקצועי/ }));
    fireEvent.change(screen.getByPlaceholderText("חיפוש מטרה..."), {
      target: { value: "מובנות הדיבור" },
    });
    fireEvent.click(screen.getByTestId("goal-bank-search-result"));

    expect(onSelect).toHaveBeenCalledWith("שיפור מובנות הדיבור בשיח ספונטני");
  });

  it("restores category browsing when the search is cleared", () => {
    render(<GoalBankDialog onSelect={vi.fn()} profession="קלינאית תקשורת" />);

    fireEvent.click(screen.getByRole("button", { name: /בנק מטרות מקצועי/ }));
    const search = screen.getByPlaceholderText("חיפוש מטרה...");
    fireEvent.change(search, { target: { value: "מובנות הדיבור" } });
    expect(screen.queryByRole("tablist")).toBeNull();

    fireEvent.change(search, { target: { value: "" } });

    expect(screen.getByRole("tablist")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "שפה ביטויית" }).getAttribute("data-state"))
      .toBe("active");
    expect(
      screen.getByText("שיפור הפקת משפטים מורכבים במבנה דקדוקי תקין"),
    ).not.toBeNull();
  });
});
