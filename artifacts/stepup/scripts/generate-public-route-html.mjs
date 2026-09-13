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
const privacyTitle = "פרטיות ואבטחת מידע | StepUp";
const privacyDescription =
  "מידע על פרטיות, אבטחת מידע, זכויות משתמשים ואופן הטיפול במידע במערכת StepUp לצוותים פרא-רפואיים.";
const pricingTitle = "מסלולים ומחירים | StepUp";
const pricingDescription =
  "השוו בין מסלולי StepUp לניהול טיפול, מעקב התקדמות, מסמכים ותל״א ובחרו את המסלול המתאים לצוות שלכם.";
const joinFallback = `<main id="crawler-fallback" lang="he" dir="rtl">
        <h1>הצטרפות ל-StepUp</h1>
        <p>
          פותחים חשבון StepUp חינמי וקבוע לצוות פרא-רפואי, מתחילים לנהל מטופל
          פעיל אחד ללא תשלום וללא צורך בכרטיס אשראי.
        </p>
        <nav aria-label="קישורים ראשיים">
          <a href="/">דף הבית</a>
          <a href="/auth">כניסה למערכת</a>
          <a href="/privacy">מרכז הפרטיות</a>
        </nav>
      </main>`;

const publicRoutes = [
  {
    path: "join",
    url: "https://stepupapp.co/join",
    title: joinTitle,
    description: joinDescription,
    fallback: joinFallback,
  },
  {
    path: "privacy",
    url: "https://stepupapp.co/privacy",
    title: privacyTitle,
    description: privacyDescription,
    fallback: `<main id="crawler-fallback" lang="he" dir="rtl">
        <h1>פרטיות ואבטחת מידע ב-StepUp</h1>
        <p>StepUp מחויבת לשמירה על פרטיות המשתמשים והמטופלים, לאבטחת מידע ולמתן שליטה ברורה על המידע הנשמר במערכת.</p>
        <nav aria-label="קישורים ראשיים"><a href="/">דף הבית</a><a href="/join">פתיחת חשבון חינמי</a><a href="/auth">כניסה למערכת</a></nav>
      </main>`,
  },
  {
    path: "pricing",
    url: "https://stepupapp.co/pricing",
    title: pricingTitle,
    description: pricingDescription,
    fallback: `<main id="crawler-fallback" lang="he" dir="rtl">
        <h1>מסלולים ומחירים של StepUp</h1>
        <p>בחרו מסלול לניהול מטופלים, פגישות, מעקב התקדמות, מסמכים ותל״א בהתאם לצורכי הצוות הטיפולי שלכם.</p>
        <nav aria-label="קישורים ראשיים"><a href="/">דף הבית</a><a href="/join">פתיחת חשבון חינמי</a><a href="/auth">כניסה למערכת</a></nav>
      </main>`,
  },
];

for (const route of publicRoutes) {
  const replacements = [
    [`<title>${homeTitle}</title>`, `<title>${route.title}</title>`],
    ['<link rel="canonical" href="https://stepupapp.co/" />', `<link rel="canonical" href="${route.url}" />`],
    ['<meta property="og:url" content="https://stepupapp.co/" />', `<meta property="og:url" content="${route.url}" />`],
    [`<meta property="og:title" content="${homeTitle}" />`, `<meta property="og:title" content="${route.title}" />`],
    [`<meta property="og:description" content="${homeDescription}" />`, `<meta property="og:description" content="${route.description}" />`],
    [`<meta name="twitter:title" content="${homeTitle}" />`, `<meta name="twitter:title" content="${route.title}" />`],
    [`<meta name="twitter:description" content="${homeDescription}" />`, `<meta name="twitter:description" content="${route.description}" />`],
    [`<meta name="description" content="${homeDescription}" />`, `<meta name="description" content="${route.description}" />`],
  ];

  const routeHtml = replacements.reduce((html, [from, to]) => {
    if (!html.includes(from)) {
      throw new Error(`Unable to generate /${route.path} metadata: missing ${from}`);
    }
    return html.replace(from, to);
  }, homeHtml);
  const routeHtmlWithFallback = routeHtml.replace(
    /<main id="crawler-fallback"[\s\S]*?<\/main>/,
    route.fallback,
  );

  if (routeHtmlWithFallback === routeHtml) {
    throw new Error(`Unable to generate /${route.path} crawler content: missing fallback`);
  }

  const routeOutput = path.join(outputRoot, route.path);
  await mkdir(routeOutput, { recursive: true });
  await writeFile(path.join(routeOutput, "index.html"), routeHtmlWithFallback);
}