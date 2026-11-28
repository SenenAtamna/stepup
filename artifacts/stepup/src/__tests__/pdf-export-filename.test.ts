// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/utils/toast", () => ({
  showSuccess: mocks.showSuccess,
  showError: mocks.showError,
}));

import { generatePDF } from "@/utils/pdf";

describe("PDF export filename privacy", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    mocks.invokeApi.mockReset();
    mocks.showSuccess.mockReset();
    mocks.showError.mockReset();
  });

  it("sends a document label to the renderer and builds the patient filename in the browser", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T22:30:00.000Z"));
    mocks.invokeApi.mockResolvedValue({
      data: { htmlPreview: "<p>[PATIENT_NAME]</p>" },
      error: null,
    });
    const printDocument = { write: vi.fn(), close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue({ document: printDocument } as unknown as Window);

    await generatePDF("iep", { childName: "נועה כהן" }, "תל״א", "נועה כהן");

    expect(mocks.invokeApi).toHaveBeenCalledWith("generate-pdf", {
      type: "iep",
      data: { childName: "נועה כהן" },
      filename: "תל״א",
    });
    const html = printDocument.write.mock.calls[0][0] as string;
    expect(html).toContain("<title>תל״א - נועה כהן - 28-11-2026.pdf</title>");
  });
});
