import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const artifactRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(artifactRoot, "dist", "public");
const homeHtml = await readFile(path.join(outputRoot, "index.html"), "utf8");

const homeTitle = "StepUp - פלטפורמה לצוות פרא-רפואי";
const homeDescription = "ניהול טיפולים, מעקב התקדמות והפקת תל״א חכמה לצוות פרא-רפואי";
const joinTitle = "הצטרפות ל-StepUp | חשבון חינמי לצוות פרא-רפואי";
const joinDescription =
  "פותחים חשבון StepUp חינמי וקבוע לצוות פרא-רפואי, מתחילים לנהל מטופל פעיל אחד ללא תשלום וללא צורך בכרטיס אשראי.";

const replacements = [
  [`<title>${homeTitle}</title>`, `<title>${joinTitle}</title>`],
  ['<link rel="canonical" href="https://stepupapp.co/" />', '<link rel="canonical" href="https://stepupapp.co/join" />'],
  ['<meta property="og:url" content="https://stepupapp.co/" />', '<meta property="og:url" content="https://stepupapp.co/join" />'],
  [`<meta property="og:title" content="${homeTitle}" />`, `<meta property="og:title" content="${joinTitle}" />`],
  [`<meta property="og:description" content="${homeDescription}" />`, `<meta property="og:description" content="${joinDescription}" />`],
  [`<meta name="twitter:title" content="${homeTitle}" />`, `<meta name="twitter:title" content="${joinTitle}" />`],
  [`<meta name="twitter:description" content="${homeDescription}" />`, `<meta name="twitter:description" content="${joinDescription}" />`],
  [`<meta name="description" content="${homeDescription}" />`, `<meta name="description" content="${joinDescription}" />`],
];

const joinHtml = replacements.reduce((html, [from, to]) => {
  if (!html.includes(from)) {
    throw new Error(`Unable to generate /join metadata: missing ${from}`);
  }
  return html.replace(from, to);
}, homeHtml);

const joinOutput = path.join(outputRoot, "join");
await mkdir(joinOutput, { recursive: true });
await writeFile(path.join(joinOutput, "index.html"), joinHtml);