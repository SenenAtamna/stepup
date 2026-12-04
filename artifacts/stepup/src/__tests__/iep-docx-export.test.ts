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

  it("loads the protected DOCX for in-app preview without sending a child name", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T22:30:00.000Z"));
    getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
    const docxBlob = new Blob(["docx-content"], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ signedUrl: "https://files.example.test/docx", fileName: "server-name.docx" }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        blob: async () => docxBlob,
      } as Response);

    const preview = await openReportDocx("report-id", "שם בדיקה", "תל״א");

    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ reportId: "report-id" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(preview).toMatchObject({
      blob: docxBlob,
      fileName: "תל״א - שם בדיקה - 28-11-2026.docx",
      title: "תל״א",
    });
  });
});
