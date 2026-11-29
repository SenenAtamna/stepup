import { describe, expect, it } from "vitest";
import { buildAdaptiveSessionPrintHtml } from "@/lib/adaptive-session-print";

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
});
