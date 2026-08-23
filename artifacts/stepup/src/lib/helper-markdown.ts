/**
 * Helper-library markdown is often extracted from slides, so a sentence is
 * stored as one short line per word. The viewer must unwrap those breaks
 * or Hebrew appears as a skinny right-hand column.
 */

function isHeadingOrRule(line: string): boolean {
  return /^(#{1,6}\s)|^(-{3,}|\*{3,}|_{3,})$/.test(line);
}

function isListOrQuoteOrTable(line: string): boolean {
  return /^([-*+]\s|\d+\.\s|>\s?|\|)/.test(line);
}

export function unwrapHelperMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    const prev = out[out.length - 1];
    const prevTrimmed = prev?.trim() ?? "";

    if (!trimmed) {
      if (prev !== "") out.push("");
      continue;
    }

    const currentIsBreak = isHeadingOrRule(trimmed);
    const prevIsHeading = isHeadingOrRule(prevTrimmed);
    const canJoin =
      Boolean(prev) &&
      prev !== "" &&
      !currentIsBreak &&
      !prevIsHeading &&
      (!isListOrQuoteOrTable(trimmed) || isListOrQuoteOrTable(prevTrimmed));

    if (canJoin && !isListOrQuoteOrTable(trimmed)) {
      out[out.length - 1] = `${prevTrimmed} ${trimmed}`;
      continue;
    }

    out.push(trimmed);
  }

  return out.join("\n");
}

export function helperMarkdownToHtml(markdown: string): string {
  const unwrapped = unwrapHelperMarkdown(markdown);
  const escaped = unwrapped
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const withHeadings = escaped
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1>$1</h1>")
    .replace(/^---$/gm, "<hr/>");
  const withEmphasis = withHeadings
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^[-*] (.+)$/gm, "<li>$1</li>");
  return withEmphasis
    .split(/\n{2,}/)
    .map((block) => {
      if (block.includes("<h1>") || block.includes("<h2>") || block.includes("<h3>") || block.includes("<hr/>")) {
        return block.replace(/\n/g, "");
      }
      if (block.includes("<li>")) {
        return `<ul>${block.replace(/\n/g, "")}</ul>`;
      }
      return `<p>${block.replace(/\n/g, "<br/>")}</p>`;
    })
    .join("");
}
