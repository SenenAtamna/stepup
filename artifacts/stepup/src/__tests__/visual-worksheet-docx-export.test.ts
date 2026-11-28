// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  downloadStandaloneVisualWorksheetDocx: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: mocks.getSession } },
}));
vi.mock("@workspace/api-client-react", () => ({
  downloadStandaloneVisualWorksheetDocx: mocks.downloadStandaloneVisualWorksheetDocx,
  emailStandaloneVisualWorksheetDocx: vi.fn(),
}));

import { downloadVisualWorksheetDocx } from "@/utils/visual-worksheet-docx";

describe("visual worksheet DOCX export filename", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    mocks.getSession.mockReset();
    mocks.downloadStandaloneVisualWorksheetDocx.mockReset();
  });

  it("adds the patient name only to the browser download name", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T22:30:00.000Z"));
    mocks.getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
    mocks.downloadStandaloneVisualWorksheetDocx.mockResolvedValue(new Blob(["docx"]));
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    let clickedDownloadName = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
      clickedDownloadName = this.download;
    });

    await downloadVisualWorksheetDocx({
      childId: "child-id",
      templateId: "tracing-curves",
      difficulty: "easy",
    } as never, "נועה כהן");

    expect(mocks.downloadStandaloneVisualWorksheetDocx).toHaveBeenCalledWith(
      { childId: "child-id", templateId: "tracing-curves", difficulty: "easy" },
      { headers: { Authorization: "Bearer test-token" } },
    );
    expect(click).toHaveBeenCalledOnce();
    expect(clickedDownloadName).toBe("דף עבודה - נועה כהן - 28-11-2026.docx");
  });
});
