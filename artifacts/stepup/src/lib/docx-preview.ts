export type DocxPreviewDocument = {
  blob: Blob;
  fileName: string;
  title: string;
  onEditGoals?: () => void;
};

const ALLOWED_ELEMENTS = new Set([
  "A",
  "B",
  "BLOCKQUOTE",
  "BR",
  "CAPTION",
  "DD",
  "DIV",
  "DL",
  "DT",
  "EM",
  "H1",
  "H2",
  "H3",
  "H4",
  "HR",
  "I",
  "IMG",
  "LI",
  "OL",
  "P",
  "SPAN",
  "STRONG",
  "SUB",
  "SUP",
  "TABLE",
  "TBODY",
  "TD",
  "TH",
  "THEAD",
  "TR",
  "U",
  "UL",
]);

export function sanitizeDocxPreviewHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  parsed.body.querySelectorAll("*").forEach((element) => {
    if (!ALLOWED_ELEMENTS.has(element.tagName)) {
      element.remove();
      return;
    }

    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name === "href") {
        if (!/^(https?:|mailto:)/i.test(attribute.value)) element.removeAttribute(attribute.name);
        continue;
      }
      if (name === "src") {
        if (element.tagName !== "IMG" || !/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(attribute.value)) {
          element.removeAttribute(attribute.name);
        }
        continue;
      }
      if (["alt", "class", "colspan", "dir", "lang", "rowspan", "title"].includes(name)) continue;
      element.removeAttribute(attribute.name);
    }
  });
  return parsed.body.innerHTML;
}
