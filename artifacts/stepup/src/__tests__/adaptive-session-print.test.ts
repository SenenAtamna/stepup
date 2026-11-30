// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  buildAdaptiveSessionPrintHtml,
  buildStandalonePrintHtml,
  collectStandalonePrintStylesheets,
  createPrintablePdfFile,
  isIosPwaStandalone,
  shareOrDownloadPrintablePdf,
} from "@/lib/adaptive-session-print";

vi.mock("html2pdf.js", () => ({
  default: () => ({
    set: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    outputPdf: vi.fn().mockResolvedValue(new Blob(["%PDF-test"], { type: "application/pdf" })),
  }),
}));

describe("adaptive session isolated print document", () => {
  it("creates an RTL A4 document with exactly the session and matching worksheet pages", () => {
    const html = buildAdaptiveSessionPrintHtml({
      stylesheets: ['<link rel="stylesheet" href="/assets/app.css">'],
      sessionHtml: '<h1>מה עושים במפגש</h1><p>פתיחה</p><p>פעילות</p><p>סגירה</p>',
      worksheetHtml: '<section class="visual-worksheet" data-template-id="tracing-curves"><h2>עוקבים אחרי הגלים</h2><svg></svg></section><div>שם: ______ תאריך: ______</div>',
    });

    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain("@page { size: A4 portrait; margin: 14mm; }");
    expect(html).toContain("text-align: right");
    expect(html).toContain("page-break-after: always; break-after: page;");
    expect(html).toContain('id="stepup-print-document"');
    expect(html).toContain('onclick="window.print()"');
    expect(html).toContain(".adaptive-print-controls { position: static");
    expect(html.indexOf('class="adaptive-print-controls"')).toBeLessThan(
      html.indexOf('<main class="adaptive-print-layout"'),
    );
    expect(html).toContain(".adaptive-print-controls { display: none !important; }");
    expect(html).toContain("width: 100%;");
    expect(html).toContain("max-width: 100%;");
    const printRulesStart = html.indexOf("@media print");
    expect(printRulesStart).toBeGreaterThan(-1);
    expect(html.indexOf("width: 182mm", printRulesStart)).toBeGreaterThan(printRulesStart);
    expect(html.indexOf("height: 269mm", printRulesStart)).toBeGreaterThan(printRulesStart);
    expect(html.match(/class="adaptive-print-page(?: adaptive-print-page-session| adaptive-print-page-worksheet)"/g))
      .toHaveLength(2);
    expect(html).toContain('data-template-id="tracing-curves"');
    expect(html).toContain("שם: ______ תאריך: ______");
    expect(html).toContain('<link rel="stylesheet" href="/assets/app.css">');
    expect(html).not.toContain("child-private");
  });

  it("keeps a session without a worksheet to one clean page", () => {
    const html = buildAdaptiveSessionPrintHtml({
      sessionHtml: "<p>מערך מפגש</p>",
      worksheetHtml: "",
    });

    expect(html.match(/class="adaptive-print-page/g)).toHaveLength(1);
    expect(html).not.toContain("page-break-after: always");
  });

  it("wraps the standalone worksheet content as an RTL A4 document", () => {
    const html = buildStandalonePrintHtml({
      title: "דף עבודה",
      contentHtml: '<section class="worksheet-print-card"><h1>פעילות</h1></section>',
      stylesheets: ['<link rel="stylesheet" href="https://stepup.example/app.css">'],
    });

    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain("@page { size: A4 portrait; margin: 12mm; }");
    expect(html).toContain('<section class="worksheet-print-card"><h1>פעילות</h1></section>');
    expect(html).toContain("https://stepup.example/app.css");
    expect(html).toContain("<title>דף עבודה</title>");
  });

  it("embeds same-origin styles and preserves linked cross-origin styles", () => {
    const head = document.createElement("head");
    const localStyles = document.createElement("style");
    localStyles.textContent = ".worksheet-print-card { direction: rtl; }";
    head.append(localStyles);

    const localLink = document.createElement("link");
    localLink.rel = "stylesheet";
    const appOrigin = new URL(document.baseURI).origin;
    localLink.href = `${appOrigin}/assets/app.css`;
    Object.defineProperty(localLink, "sheet", {
      configurable: true,
      value: {
        cssRules: [
          { cssText: ".worksheet-print-card{direction:rtl}" },
          { cssText: ".visual-worksheet{background-image:url(../images/grid.svg)}" },
        ],
      },
    });
    head.append(localLink);

    const remoteLink = document.createElement("link");
    remoteLink.rel = "stylesheet";
    remoteLink.href = "https://fonts.example/cairo.css";
    head.append(remoteLink);

    const stylesheets = collectStandalonePrintStylesheets(head);
    const html = buildStandalonePrintHtml({
      title: "דף עבודה",
      contentHtml: '<section class="worksheet-print-card" dir="rtl"><h1>פעילות בעברית</h1><svg aria-label="איור"></svg></section>',
      stylesheets,
    });

    expect(stylesheets[0]).toContain(".worksheet-print-card { direction: rtl; }");
    expect(stylesheets[1]).toContain("<style>");
    expect(stylesheets[1]).toContain(".worksheet-print-card{direction:rtl}");
    expect(stylesheets[1]).toContain(`${appOrigin}/images/grid.svg`);
    expect(stylesheets[1]).not.toContain(`href="${appOrigin}/assets/app.css"`);
    expect(stylesheets[2]).toContain('href="https://fonts.example/cairo.css"');
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain("@page { size: A4 portrait; margin: 12mm; }");
    expect(html).toContain(".worksheet-print-card{direction:rtl}");
    expect(html).toContain('<svg aria-label="איור"></svg>');
    expect(html).not.toContain(`href="${appOrigin}/assets/app.css"`);
  });

  it("detects iOS standalone mode but not regular browser mode", () => {
    const standaloneNavigator = {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 1,
      standalone: true,
    } as Navigator & { standalone: boolean };
    const regularNavigator = { ...standaloneNavigator, standalone: false } as Navigator & { standalone: boolean };

    expect(isIosPwaStandalone(standaloneNavigator)).toBe(true);
    expect(isIosPwaStandalone(regularNavigator)).toBe(false);
  });

  it("renders a real A4 PDF file from the RTL worksheet HTML", async () => {
    const file = await createPrintablePdfFile({
      filename: "stepup-worksheet-print.pdf",
      html: buildStandalonePrintHtml({
        title: "דף עבודה",
        contentHtml: '<section class="visual-worksheet" dir="rtl"><h1>פעילות בעברית</h1><svg><circle cx="5" cy="5" r="4" /></svg></section>',
      }),
    });

    expect(file.name).toBe("stepup-worksheet-print.pdf");
    expect(file.type).toBe("application/pdf");
    expect(file.size).toBeGreaterThan(0);
    expect(document.querySelector("[style*='left:-10000px']")).toBeNull();
  });

  it("shares an application/pdf file when supported and otherwise downloads that PDF", async () => {
    const descriptors = ["canShare", "share"].map((key) => [key, Object.getOwnPropertyDescriptor(navigator, key)] as const);
    const urlDescriptors = ["createObjectURL", "revokeObjectURL"]
      .map((key) => [key, Object.getOwnPropertyDescriptor(URL, key)] as const);
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperties(navigator, {
      canShare: { configurable: true, value: vi.fn(() => true) },
      share: { configurable: true, value: share },
    });
    const file = new File(["%PDF-test"], "stepup-session-print.pdf", { type: "application/pdf" });
    try {
      expect(await shareOrDownloadPrintablePdf({ file, title: "הדפסה" })).toBe("shared");
      expect(share).toHaveBeenCalledWith({ files: [file], title: "הדפסה" });

      Object.defineProperty(navigator, "canShare", { configurable: true, value: vi.fn(() => false) });
      Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:pdf-download") });
      Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
      expect(await shareOrDownloadPrintablePdf({ file, title: "הדפסה" })).toBe("downloaded");
      expect(click).toHaveBeenCalledOnce();
      expect(click.mock.instances[0]?.getAttribute("download")).toBe("stepup-session-print.pdf");
      click.mockRestore();
    } finally {
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(navigator, key, descriptor);
        else delete (navigator as unknown as Record<string, unknown>)[key];
      }
      for (const [key, descriptor] of urlDescriptors) {
        if (descriptor) Object.defineProperty(URL, key, descriptor);
        else delete (URL as unknown as Record<string, unknown>)[key];
      }
    }
  });
});
