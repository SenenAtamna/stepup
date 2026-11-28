// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const getSession = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession } },
}));
vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

import { openReportDocx } from "@/utils/iepDocx";

describe("stored patient DOCX export filename", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    getSession.mockReset();
    document.body.innerHTML = "";
  });

  it("ignores server filenames and sends no patient name in the request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T22:30:00.000Z"));
    getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ signedUrl: "https://files.example.test/docx", fileName: "server-name.docx" }),
    } as Response);
    let clickedDownloadName = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
      clickedDownloadName = this.download;
    });

    expect(await openReportDocx("report-id", "נועה כהן", "תל״א")).toBe(true);

    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ reportId: "report-id" });
    expect(click).toHaveBeenCalledOnce();
    expect(clickedDownloadName).toBe("תל״א - נועה כהן - 28-11-2026.docx");
  });
});
