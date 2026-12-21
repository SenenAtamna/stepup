// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const convertToHtml = vi.hoisted(() => vi.fn());
const supabaseMock = vi.hoisted(() => ({
  auth: { getSession: vi.fn() },
  from: vi.fn(),
  storage: { from: vi.fn() },
}));

vi.mock("mammoth", () => ({
  default: { convertToHtml },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: supabaseMock,
}));

import { DocxPreviewProvider } from "@/components/DocxPreviewProvider";
import ChildFiles from "@/components/ChildFiles";
import { deliverDocxDocument, getDocxPlatformInfo } from "@/lib/docx-delivery";

const navigatorPropertyNames = ["userAgent", "platform", "maxTouchPoints", "standalone"] as const;
const originalNavigatorProperties = new Map(
  navigatorPropertyNames.map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)]),
);
const documentDownloadPage = readFileSync(
  resolve(__dirname, "../pages/DocumentDownload.tsx"),
  "utf8",
);

function setNavigatorValues(values: Record<string, string | number | boolean>) {
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(navigator, name, { configurable: true, value });
  }
}

function restoreNavigatorValues() {
  for (const name of navigatorPropertyNames) {
    const descriptor = originalNavigatorProperties.get(name);
    if (descriptor) Object.defineProperty(navigator, name, descriptor);
    else Reflect.deleteProperty(navigator, name);
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  convertToHtml.mockReset();
  supabaseMock.auth.getSession.mockReset();
  supabaseMock.from.mockReset();
  restoreNavigatorValues();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

describe("iOS Word document handoff", () => {
  it("keeps a visible in-app return path and safe-area padding on the secure download page", () => {
    expect(documentDownloadPage).toContain('navigate("/dashboard")');
    expect(documentDownloadPage).toContain('data-testid="button-back-to-workboard"');
    expect(documentDownloadPage).toContain("env(safe-area-inset-top,0px)");
    expect(documentDownloadPage).toContain("env(safe-area-inset-bottom,0px)");
  });

  it("detects iPhone PWA and iPadOS desktop-mode devices", () => {
    expect(getDocxPlatformInfo({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
      standalone: true,
    })).toEqual({ isIOS: true, isStandalone: true });

    expect(getDocxPlatformInfo({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)",
      platform: "MacIntel",
      maxTouchPoints: 5,
      standalone: false,
    }).isIOS).toBe(true);

    expect(getDocxPlatformInfo({
      userAgent: "Mozilla/5.0 (X11; Linux x86_64)",
      platform: "Linux x86_64",
      maxTouchPoints: 0,
      standalone: true,
    }).isIOS).toBe(false);
  });

  it("opens the shared in-app preview and shares the ready DOCX without an anchor download", async () => {
    setNavigatorValues({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
      standalone: true,
    });
    convertToHtml.mockResolvedValue({ value: "<p>תוכנית מוכנה</p>", messages: [] });
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: vi.fn(({ files }: { files?: File[] }) => Boolean(files?.length)),
    });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click");
    const documentFile = {
      blob: new Blob(["docx-content"]),
      fileName: "תוכנית עבודה שנתית - 05-12-2026.docx",
      title: "תוכנית עבודה שנתית",
    };

    render(
      <DocxPreviewProvider>
        <button type="button" onClick={() => deliverDocxDocument(documentFile)}>פתיחת מסמך</button>
      </DocxPreviewProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "פתיחת מסמך" }));

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(await screen.findByText("תוכנית מוכנה")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "הורדת קובץ Word" })).toBeNull();
    expect(anchorClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "שיתוף / שמירה בקבצים" }));
    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    const shareData = share.mock.calls[0][0] as ShareData;
    expect(shareData.title).toBe(documentFile.fileName);
    expect(shareData.files?.[0].name).toBe(documentFile.fileName);
  });

  it("keeps desktop DOCX delivery as a direct file download", () => {
    setNavigatorValues({
      userAgent: "Mozilla/5.0 (X11; Linux x86_64)",
      platform: "Linux x86_64",
      maxTouchPoints: 0,
      standalone: false,
    });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:desktop-docx");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.useFakeTimers();

    expect(deliverDocxDocument({
      blob: new Blob(["docx-content"]),
      fileName: "סיכום טיפול.docx",
      title: "סיכום טיפול",
    })).toBe("download");
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledWith("blob:desktop-docx");
  });

  it("routes a child-file DOCX through the preview on iOS instead of opening a storage URL", async () => {
    setNavigatorValues({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
      standalone: true,
    });
    convertToHtml.mockResolvedValue({ value: "<p>מסמך המטופל</p>", messages: [] });
    supabaseMock.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "test-session-token" } },
    });
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: [{
          id: "child-file-1",
          file_name: "סיכום.docx",
          file_url: "private-file-path",
          file_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          storage_path: "private-file-path",
          created_at: "2026-12-05T08:00:00.000Z",
        }],
        error: null,
      }),
    };
    supabaseMock.from.mockReturnValue(query);
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ signedUrl: "https://storage.example.test/signed-docx" }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        blob: async () => new Blob(["docx-content"]),
      } as Response);
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click");

    render(
      <DocxPreviewProvider>
        <ChildFiles childId="child-1" />
      </DocxPreviewProvider>,
    );
    await screen.findByText("סיכום.docx");
    fireEvent.click(screen.getByTitle("הורדה"));

    expect(await screen.findByText("מסמך המטופל")).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
    expect(anchorClick).not.toHaveBeenCalled();
  });
});
