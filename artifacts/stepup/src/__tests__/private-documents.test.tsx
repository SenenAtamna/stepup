// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Documents from "@/pages/Documents";
import type { PrivateDocument } from "@/hooks/use-ai-reports";

const mocks = vi.hoisted(() => ({
  usePrivateDocuments: vi.fn(),
  openReportDocx: vi.fn(),
  convertToHtml: vi.fn(),
}));

vi.mock("@/hooks/use-ai-reports", () => ({
  usePrivateDocuments: mocks.usePrivateDocuments,
}));

vi.mock("@/utils/iepDocx", () => ({
  openReportDocx: mocks.openReportDocx,
}));

vi.mock("mammoth", () => ({
  default: { convertToHtml: mocks.convertToHtml },
}));

const fixtures: PrivateDocument[] = [
  {
    report: {
      id: "iep-report",
      child_id: "child-one",
      therapist_id: "therapist-one",
      type: "iep",
      title: "תוכנית שנתית",
      content: {},
      ai_model: "model",
      created_at: "2026-05-10T10:00:00.000Z",
      is_read: true,
    },
    child: { id: "child-one", name: "נועה לוי" },
  },
  {
    report: {
      id: "summary-report",
      child_id: "child-two",
      therapist_id: "therapist-one",
      type: "summary",
      title: "סיכום התקדמות",
      content: {},
      ai_model: "model",
      created_at: "2026-04-10T10:00:00.000Z",
      is_read: true,
    },
    child: { id: "child-two", name: "אורי כהן" },
  },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <Documents />
    </MemoryRouter>,
  );
}

describe("private documents page", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    mocks.usePrivateDocuments.mockReturnValue({
      data: fixtures,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      fetchNextPage: vi.fn(),
    });
    mocks.openReportDocx.mockResolvedValue({
      blob: new Blob(["docx"]),
      fileName: "תל״א.docx",
      title: "תל״א",
    });
    mocks.convertToHtml.mockResolvedValue({ value: "<p>תצוגה</p>", messages: [] });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("searches document titles and patient names", () => {
    renderPage();
    expect(screen.getByTestId("private-document-iep-report")).toBeTruthy();
    expect(screen.getByTestId("private-document-summary-report")).toBeTruthy();

    fireEvent.change(screen.getByTestId("documents-search"), { target: { value: "נועה" } });
    expect(screen.getByTestId("private-document-iep-report")).toBeTruthy();
    expect(screen.queryByTestId("private-document-summary-report")).toBeNull();

    fireEvent.change(screen.getByTestId("documents-search"), { target: { value: "התקדמות" } });
    expect(screen.getByTestId("private-document-summary-report")).toBeTruthy();
    expect(screen.queryByTestId("private-document-iep-report")).toBeNull();
  });

  it("filters by document type and creation-date range", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("combobox", { name: "סינון לפי סוג מסמך" }));
    fireEvent.click(await screen.findByRole("option", { name: "תל״א" }));
    expect(screen.getByTestId("private-document-iep-report")).toBeTruthy();
    expect(screen.queryByTestId("private-document-summary-report")).toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: "סינון לפי סוג מסמך" }));
    fireEvent.click(await screen.findByRole("option", { name: "כל סוגי המסמכים" }));
    fireEvent.change(screen.getByLabelText("מסמכים מתאריך"), {
      target: { value: "2026-05-01" },
    });
    expect(screen.getByTestId("private-document-iep-report")).toBeTruthy();
    expect(screen.queryByTestId("private-document-summary-report")).toBeNull();
  });

  it("links to the selected document in its patient chart and uses secure download", async () => {
    renderPage();
    const reportRow = screen.getByTestId("private-document-iep-report");
    const openLink = within(reportRow).getByRole("link", { name: "פתיחה בתיק" });
    expect(openLink.getAttribute("href")).toBe("/child/child-one?report=iep-report");

    fireEvent.click(screen.getAllByRole("button", { name: "הורדת Word" })[0]);
    await waitFor(() => expect(mocks.openReportDocx).toHaveBeenCalledWith(
      "iep-report",
      "נועה לוי",
      "תל\"א",
    ));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("loads another page when more documents are available", () => {
    const fetchNextPage = vi.fn();
    mocks.usePrivateDocuments.mockReturnValue({
      data: fixtures,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      hasNextPage: true,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      fetchNextPage,
    });

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "טעינת מסמכים נוספים" }));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("private-document-iep-report")).toBeTruthy();
    expect(screen.getByTestId("private-document-summary-report")).toBeTruthy();
  });

  it("shows loading and access-error states clearly", () => {
    mocks.usePrivateDocuments.mockReturnValue({
      data: [],
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    });
    const { rerender } = renderPage();
    expect(screen.getByRole("status").textContent).toContain("טוען מסמכים");

    mocks.usePrivateDocuments.mockReturnValue({
      data: [],
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });
    rerender(
      <MemoryRouter>
        <Documents />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert").textContent).toContain("לא ניתן לטעון");
  });
});
