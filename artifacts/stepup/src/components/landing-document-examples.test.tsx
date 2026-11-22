// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingDocumentExamples } from "./landing-document-examples";
import { SELF_SIGNUP_PROFESSION_LABELS } from "@/utils/profession-form-config";

afterEach(cleanup);

describe("landing document examples", () => {
  it("shows exactly the three requested RTL document modes and an in-page CTA", () => {
    const onSignup = vi.fn();
    render(<LandingDocumentExamples onSignup={onSignup} />);

    const section = screen.getByTestId("landing-document-examples");
    expect(section.getAttribute("dir")).toBe("rtl");
    expect(screen.getByTestId("landing-case-study").textContent)
      .toContain("גן אופק — גן חובה משלב (דוגמה)");
    expect(screen.getByTestId("landing-case-study").textContent)
      .toContain("מגלה סקרנות ומשתתף/ת במשחק");
    expect(screen.getByTestId("individual-plan-example")).toBeTruthy();
    expect(screen.getByRole("button", { name: "תל״א אישית לפי מקצוע" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "תל״א משותפת (אקולוגית)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "תח״י — תוכנית חינוכית יחידנית" })).toBeTruthy();
    expect(screen.getByTestId("button-download-example-docx").getAttribute("href"))
      .toBe("/api/public/document-examples/individual?profession=speech_language_pathologist");

    fireEvent.click(screen.getByTestId("button-example-signup"));
    expect(onSignup).toHaveBeenCalledTimes(1);
  });

  it("uses every profession configured for signup in the personal TALA selector", () => {
    render(<LandingDocumentExamples onSignup={vi.fn()} />);

    const professionSelect = screen.getByRole("combobox", { name: "בחירת מקצוע מתוך 7 מקצועות" }) as HTMLSelectElement;
    expect(Array.from(professionSelect.options).map((option) => option.textContent))
      .toEqual(SELF_SIGNUP_PROFESSION_LABELS);
    expect(SELF_SIGNUP_PROFESSION_LABELS).toHaveLength(7);

    fireEvent.change(professionSelect, { target: { value: "גננת" } });
    expect(screen.getByTestId("button-download-example-docx").getAttribute("href"))
      .toBe("/api/public/document-examples/individual?profession=kindergarten_teacher");
    expect(screen.getByText("גננת · מוקדי הערכה")).toBeTruthy();
    expect(screen.getByText("יעדי SMART לדוגמה")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("switches to the ecological example in the same region", () => {
    render(<LandingDocumentExamples onSignup={vi.fn()} />);

    fireEvent.click(screen.getByTestId("button-example-ecological"));
    expect(screen.getByTestId("ecological-plan-example")).toBeTruthy();
    expect(screen.getByTestId("button-download-example-docx").getAttribute("href"))
      .toBe("/api/public/document-examples/ecological");
    expect(screen.getByText("מפגש קבוצתי")).toBeTruthy();
    expect(screen.getByText("סדנה ויצירה")).toBeTruthy();
    expect(screen.getByText("מעברים ושגרות")).toBeTruthy();
    expect(screen.queryByTestId("individual-plan-example")).toBeNull();
  });

  it("shows three measurable TACHI objectives and aide guidance without opening a modal", () => {
    render(<LandingDocumentExamples onSignup={vi.fn()} />);

    fireEvent.click(screen.getByTestId("button-example-tachi"));
    expect(screen.getByTestId("tachi-plan-example")).toBeTruthy();
    expect(screen.getByTestId("button-download-example-docx").getAttribute("href"))
      .toBe("/api/public/document-examples/tachi");
    expect(screen.getByText(/זיקה לתוכנית הגנית/)).toBeTruthy();
    expect(screen.getByText("הנחיית סייעת לדוגמה")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the same fictional child, setting, and school year across all document modes", () => {
    render(<LandingDocumentExamples onSignup={vi.fn()} />);
    const caseStudy = screen.getByTestId("landing-case-study");
    const sharedIdentity = ["א׳ ל׳", "גן אופק", "תשפ״ז"];

    for (const marker of sharedIdentity) expect(caseStudy.textContent).toContain(marker);
    expect(screen.getByText(/א׳ ל׳ · נתון בדוי/)).toBeTruthy();

    fireEvent.click(screen.getByTestId("button-example-ecological"));
    expect(screen.getByText(/א׳ ל׳ · נתון בדוי/)).toBeTruthy();
    expect(screen.getByTestId("ecological-plan-example").textContent).toContain("גננת מובילה");

    fireEvent.click(screen.getByTestId("button-example-tachi"));
    expect(screen.getByText(/א׳ ל׳ · נתון בדוי/)).toBeTruthy();
    expect(screen.getByTestId("tachi-plan-example").textContent)
      .toContain("מגלה סקרנות ומשתתף/ת במשחק");
  });
});
