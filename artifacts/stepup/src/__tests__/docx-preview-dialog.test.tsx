// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const convertToHtml = vi.hoisted(() => vi.fn());
vi.mock("mammoth", () => ({
  default: { convertToHtml },
}));

import { DocxPreviewDialog } from "@/components/DocxPreviewDialog";

const originalShareDescriptor = Object.getOwnPropertyDescriptor(navigator, "share");
const originalCanShareDescriptor = Object.getOwnPropertyDescriptor(navigator, "canShare");
const testBlob = () => ({
  arrayBuffer: async () => new ArrayBuffer(0),
}) as Blob;

describe("DOCX preview handoff", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    if (originalShareDescriptor) Object.defineProperty(navigator, "share", originalShareDescriptor);
    else Reflect.deleteProperty(navigator, "share");
    if (originalCanShareDescriptor) Object.defineProperty(navigator, "canShare", originalCanShareDescriptor);
    else Reflect.deleteProperty(navigator, "canShare");
  });

  it("lazy-loads Mammoth and sanitizes the rendered document", async () => {
    convertToHtml.mockResolvedValue({
      value: '<p onclick="bad()">מסמך לבדיקה</p><script>bad()</script><img src="https://example.test/x.png">',
      messages: [],
    });
    const documentFile = {
      blob: testBlob(),
      fileName: "מסמך.docx",
      title: "תל״א",
    };

    render(<DocxPreviewDialog document={documentFile} onClose={vi.fn()} />);

    await waitFor(() => expect(convertToHtml).toHaveBeenCalledOnce());
    expect(await screen.findByText("מסמך לבדיקה")).toBeTruthy();
    expect(screen.getByTestId("docx-preview-content").innerHTML).not.toContain("onclick");
    expect(screen.getByTestId("docx-preview-content").innerHTML).not.toContain("<script");
    expect(screen.getByTestId("docx-preview-content").innerHTML).not.toContain("https://example.test");
  });

  it("shares the DOCX file through the native file share sheet when supported", async () => {
    convertToHtml.mockResolvedValue({ value: "<p>מסמך</p>", messages: [] });
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: vi.fn(({ files }: { files?: File[] }) => Boolean(files?.length)),
    });

    render(
      <DocxPreviewDialog
        document={{ blob: testBlob(), fileName: "מסמך.docx", title: "סיכום טיפול" }}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "שיתוף / שמירה בקבצים" }));

    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    const shareData = share.mock.calls[0][0] as ShareData;
    expect(shareData.title).toBe("סיכום טיפול");
    expect(shareData.files?.[0].name).toBe("מסמך.docx");
  });

  it("delays revoking the fallback download URL", async () => {
    convertToHtml.mockResolvedValue({ value: "<p>מסמך</p>", messages: [] });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:docx-preview");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(
      <DocxPreviewDialog
        document={{ blob: testBlob(), fileName: "מסמך.docx", title: "מסמך" }}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("docx-preview-content").textContent).toContain("מסמך"));
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "הורדת קובץ Word" }));

    expect(revoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(revoke).toHaveBeenCalledWith("blob:docx-preview");
  });
});
