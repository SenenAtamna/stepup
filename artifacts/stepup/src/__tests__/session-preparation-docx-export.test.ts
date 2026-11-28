// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const getSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession } },
}));
vi.mock("@/lib/smartContent", () => ({
  invokeSmartContentAsync: vi.fn(),
}));

import { downloadSessionPreparationDocx } from "@/lib/session-preparations";

describe("session preparation DOCX export filename", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    getSession.mockReset();
    document.body.innerHTML = "";
  });

  it("uses a browser-local patient filename without including the name in the request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T22:30:00.000Z"));
    getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      headers: new Headers({ "content-disposition": 'attachment; filename="server-name.docx"' }),
      blob: async () => new Blob(["docx"]),
    } as Response);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    let clickedDownloadName = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
      clickedDownloadName = this.download;
    });

    await downloadSessionPreparationDocx("prep-1", "נועה כהן");

    expect(fetchMock.mock.calls[0][0]).toContain("/session-preparations/prep-1/docx");
    expect(fetchMock.mock.calls[0][0]).not.toContain("נועה כהן");
    expect(clickedDownloadName).toBe("הכנת מפגש - נועה כהן - 28-11-2026.docx");
    expect(click).toHaveBeenCalledOnce();
  });
});
