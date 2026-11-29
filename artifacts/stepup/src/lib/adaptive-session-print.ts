export function buildAdaptiveSessionPrintHtml(input: {
  sessionHtml: string;
  worksheetHtml: string;
  stylesheets?: string[];
}): string {
  const worksheetIncluded = input.worksheetHtml.trim().length > 0;
  const worksheetPage = worksheetIncluded
    ? `<section class="adaptive-print-page adaptive-print-page-worksheet" dir="rtl">${input.worksheetHtml}</section>`
    : "";
  const pageBreak = worksheetIncluded ? "page-break-after: always; break-after: page;" : "";

  return `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>מערך מפגש ודף עבודה</title>
    ${(input.stylesheets || []).join("\n")}
    <style>
      @page { size: A4 portrait; margin: 14mm; }
      html, body { width: 100%; max-width: 100%; margin: 0 !important; padding: 0 !important; overflow-x: hidden; background: #fff !important; direction: rtl; }
      body { color: #0f172a; font-family: Arial, sans-serif; text-align: right; }
       #stepup-print-document { position: static !important; inset: auto !important; box-sizing: border-box; width: 100% !important; max-width: 100% !important; min-width: 0; color: #0f172a !important; }
       .adaptive-print-controls { position: static; display: flex; justify-content: flex-start; padding: 0 0 8mm; }
       .adaptive-print-controls button { min-height: 44px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #0f172a; padding: 8px 14px; font: inherit; cursor: pointer; }
      .adaptive-print-layout { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; }
      .adaptive-print-page {
        box-sizing: border-box;
          width: 100%;
          max-width: 100%;
          min-width: 0;
          height: auto;
          max-height: none;
         overflow: visible;
         overflow-wrap: anywhere;
        direction: rtl;
        text-align: right;
        page-break-inside: avoid;
        break-inside: avoid;
         padding: 1rem;
      }
       .adaptive-print-page svg, .adaptive-print-page img { max-width: 100%; height: auto; }
       .adaptive-print-page table { width: 100%; max-width: 100%; table-layout: fixed; overflow-wrap: anywhere; }
      .adaptive-print-page-session { ${pageBreak} }
      .adaptive-print-page-session header { margin-bottom: 5mm !important; padding-bottom: 3mm !important; }
      .adaptive-print-page-session h1 { font-size: 19pt !important; margin-top: 2mm !important; }
      .adaptive-print-page-session h2 { font-size: 14pt !important; margin-top: 2mm !important; }
      .adaptive-print-page-session section { display: block !important; }
      .adaptive-print-page-session section > div { margin-top: 4mm !important; }
      .adaptive-print-page-session h3 { font-size: 11pt !important; margin-bottom: 1mm !important; }
      .adaptive-print-page-session p { font-size: 10pt !important; line-height: 1.35 !important; margin-top: 1mm !important; }
      .adaptive-print-page-worksheet { position: relative; padding-top: 0 !important; }
      .adaptive-print-page-worksheet .visual-worksheet {
        box-sizing: border-box;
        max-height: 260mm;
        overflow: hidden;
        padding: 0 !important;
        border: 0 !important;
      }
      .adaptive-print-page-worksheet .visual-worksheet > div:first-child { margin-bottom: 3mm !important; padding-bottom: 2mm !important; }
      .adaptive-print-page-worksheet .visual-worksheet h2 { font-size: 16pt !important; }
      .adaptive-print-page-worksheet .visual-worksheet > p { margin-bottom: 3mm !important; font-size: 10pt !important; line-height: 1.3 !important; }
      .adaptive-print-page-worksheet .visual-worksheet svg { max-height: 120mm; width: auto; max-width: 100%; }
      .adaptive-print-page-worksheet .visual-worksheet > div:nth-last-child(2) { margin-top: 2mm !important; padding-top: 2mm !important; }
      .adaptive-print-page-worksheet > div:last-child { margin-top: 4mm !important; direction: rtl; text-align: right; }
      @media print {
          html, body { width: 182mm; height: auto; overflow: visible; }
         .adaptive-print-controls { display: none !important; }
         #stepup-print-document { visibility: visible !important; }
         #stepup-print-document, #stepup-print-document * { visibility: visible !important; }
         .adaptive-print-layout { width: 182mm; max-width: none; }
         .adaptive-print-page { width: 182mm; max-width: none; height: 269mm; max-height: 269mm; overflow: hidden; margin: 0; padding: 0; }
      }
    </style>
  </head>
  <body>
    <div id="stepup-print-document" dir="rtl">
      <nav class="adaptive-print-controls" aria-label="אפשרויות הדפסה">
        <button type="button" onclick="window.print()">הדפסה</button>
      </nav>
      <main class="adaptive-print-layout" dir="rtl">
        <section class="adaptive-print-page adaptive-print-page-session" dir="rtl">${input.sessionHtml}</section>
        ${worksheetPage}
      </main>
    </div>
  </body>
</html>`;
}
