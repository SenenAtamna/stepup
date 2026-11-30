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

export function buildStandalonePrintHtml(input: {
  title: string;
  contentHtml: string;
  stylesheets?: string[];
}): string {
  const title = input.title
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  return `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    ${(input.stylesheets || []).join("\n")}
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      html, body { margin: 0; padding: 0; background: #fff; direction: rtl; }
      body { color: #0f172a; font-family: Arial, sans-serif; text-align: right; }
      .worksheet-print-card { width: 100%; max-width: none; margin: 0; border: 0; border-radius: 0; box-shadow: none; }
      .visual-worksheet svg, .visual-worksheet img { max-width: 100%; height: auto; }
      .visual-worksheet { break-inside: avoid; page-break-inside: avoid; }
      @media print {
        html, body { width: 100%; }
        .worksheet-print-card { overflow: visible !important; }
      }
    </style>
  </head>
  <body><main dir="rtl">${input.contentHtml}</main></body>
</html>`;
}

export function collectStandalonePrintStylesheets(head: HTMLHeadElement = document.head): string[] {
  const pageUrl = new URL(document.baseURI);

  return Array.from(head.querySelectorAll('link[rel="stylesheet"], style')).map((element) => {
    if (element instanceof HTMLStyleElement) return element.outerHTML;

    const stylesheetLink = element as HTMLLinkElement;
    const stylesheetUrl = new URL(stylesheetLink.href, pageUrl);
    if (stylesheetUrl.origin !== pageUrl.origin || !stylesheetLink.sheet) {
      return stylesheetLink.outerHTML;
    }

    try {
      const cssText = Array.from(stylesheetLink.sheet.cssRules)
        .map((rule) => rule.cssText)
        .join("\n");
      if (!cssText.trim()) return stylesheetLink.outerHTML;

      const embeddedCss = cssText.replace(
        /url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi,
        (_match, quote: string | undefined, quotedUrl: string | undefined, unquotedUrl: string | undefined) => {
          const assetUrl = (quotedUrl ?? unquotedUrl ?? "").trim();
          if (!assetUrl || /^(?:data:|blob:|#)/i.test(assetUrl)) return `url("${assetUrl}")`;
          return `url("${new URL(assetUrl, stylesheetUrl).href}")`;
        },
      );
      const media = stylesheetLink.media ? ` media="${stylesheetLink.media}"` : "";
      return `<style${media}>${embeddedCss}</style>`;
    } catch {
      // Cross-origin or otherwise unreadable stylesheets remain linked rather than being dropped.
      return stylesheetLink.outerHTML;
    }
  });
}

type PrintNavigator = Navigator & {
  standalone?: boolean;
  canShare?: (data?: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
};

export function isIosPwaStandalone(navigatorLike: PrintNavigator = navigator as PrintNavigator): boolean {
  const isIos = /iPad|iPhone|iPod/i.test(navigatorLike.userAgent)
    || (navigatorLike.platform === "MacIntel" && navigatorLike.maxTouchPoints > 1);
  const standalone = navigatorLike.standalone === true
    || (typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches === true);
  return isIos && standalone;
}

export async function createPrintablePdfFile(input: {
  html: string;
  filename: string;
}): Promise<File> {
  const parsed = new DOMParser().parseFromString(input.html, "text/html");
  const renderRoot = document.createElement("div");
  renderRoot.lang = parsed.documentElement.lang || "he";
  renderRoot.dir = parsed.documentElement.dir || "rtl";
  renderRoot.style.cssText = [
    "position:fixed",
    "left:-10000px",
    "top:0",
    "width:794px",
    "max-width:none",
    "background:#fff",
    "color:#0f172a",
    "z-index:-1",
    "overflow:visible",
  ].join(";");
  renderRoot.innerHTML = parsed.body.innerHTML;
  renderRoot.querySelectorAll(".adaptive-print-controls, script").forEach((element) => element.remove());
  renderRoot.querySelectorAll("*").forEach((element) => {
    [...element.attributes].forEach((attribute) => {
      if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name);
    });
  });

  const temporaryStyles = [...parsed.head.querySelectorAll("style, link[rel='stylesheet']")]
    .map((source) => {
      const node = source.cloneNode(true) as HTMLElement;
      if (node instanceof HTMLLinkElement) {
        const href = node.getAttribute("href");
        if (href) node.href = new URL(href, document.baseURI).href;
      }
      document.head.appendChild(node);
      return node;
    });
  document.body.appendChild(renderRoot);

  try {
    await document.fonts?.ready;
    await Promise.all([...renderRoot.querySelectorAll("img")].map((image) => {
      if (image.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => resolve(), { once: true });
      });
    }));
    const { default: html2pdf } = await import("html2pdf.js");
    const blob = await html2pdf()
      .set({
        margin: 0,
        image: { type: "jpeg", quality: 0.98 },
        enableLinks: true,
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: "#ffffff",
          width: 794,
          windowWidth: 794,
        },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      })
      .from(renderRoot)
      .outputPdf("blob") as Blob;
    return new File([blob], input.filename, { type: "application/pdf" });
  } finally {
    renderRoot.remove();
    temporaryStyles.forEach((style) => style.remove());
  }
}

export async function shareOrDownloadPrintablePdf(input: {
  file: File;
  title: string;
}): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = input.file;
  const shareNavigator = navigator as PrintNavigator;
  let canShareFile = false;
  try {
    canShareFile = typeof shareNavigator.share === "function"
      && Boolean(shareNavigator.canShare?.({ files: [file] }));
  } catch {
    canShareFile = false;
  }
  if (canShareFile && typeof shareNavigator.share === "function") {
    try {
      await shareNavigator.share({ files: [file], title: input.title });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }

  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return "downloaded";
}
