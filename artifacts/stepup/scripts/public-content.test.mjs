import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { once } from "node:events";
import { JSDOM } from "jsdom";
import { createStepUpServer } from "../server.mjs";
import { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog/free-limits";

test("loading fallback uses the current StepUp app logo", async () => {
  const indexHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(indexHtml, /class="stepup-fallback-mark"[\s\S]*?src="\/favicon-512\.png\?v=stepup-heart-v5"/);
  assert.doesNotMatch(indexHtml, /class="stepup-fallback-mark"[^>]*>♥/);
});

test("public /install route serves the guide and PWA screenshot assets without login", async (t) => {
  const server = createStepUpServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const page = await fetch(`${origin}/install`);
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes("כך מוסיפים את StepUp למסך הבית"));

  const screenshot = await fetch(`${origin}/pwa-guide/ios-step-1.webp`);
  assert.equal(screenshot.status, 200);
  assert.equal(screenshot.headers.get("content-type"), "image/webp");
  assert.ok(Number(screenshot.headers.get("content-length")) > 0);

  const androidGuide = await fetch(`${origin}/pwa-guide/android-step-1.svg`);
  assert.equal(androidGuide.status, 200);
  assert.equal(androidGuide.headers.get("content-type"), "image/svg+xml");
  assert.ok((await androidGuide.text()).includes("stepupapp.co"));
});

// Run after the production build so these assertions exercise actual served SSG,
// not a second hand-written rendering of the public copy.
test("production public HTML is substantive, current, and indexable without JavaScript", async (t) => {
  const server = createStepUpServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = async (route) => {
    const response = await fetch(`${origin}${route}`, { redirect: "manual" });
    assert.equal(response.status, 200, route);
    assert.equal(response.headers.get("location"), null);
    return new JSDOM(await response.text()).window.document;
  };
  for (const route of ["/", "/pricing", "/privacy", "/join", "/install"]) {
    const doc = await get(route);
    assert.equal(doc.querySelectorAll("h1").length, 1, route);
    assert.equal(doc.querySelector('meta[name="robots"]').content, "index,follow", route);
    assert.equal(doc.querySelector('link[rel="canonical"]').href, `https://stepupapp.co${route}`);
    assert.ok(doc.querySelector("#public-content"), route);
    assert.equal(doc.querySelectorAll('script[type="module"]').length, 1);
  }
  const home = await get("/");
  for (const text of [
    "קלינאות תקשורת", "פיזיותרפיה", "ריפוי בעיסוק", "חינוך מיוחד",
    "ניתוח התנהגות", "טיפול רגשי", "גננת", "דפי עזר בעברית",
    "תל״א אקולוגית משותפת", "תח״י — תוכנית חינוכית יחידנית",
    "תוכנית תחומית עצמאית", "שלושה מסלולי עבודה", "מותאם לכל איש צוות",
    "מורת שילוב וצוות חינוך מיוחד", "צוות פרא־רפואי וטיפולי",
    "גננת בגן רגיל וגננת שילוב", "גננת חינוך מיוחד תורמת לתל״א האקולוגית",
    "גן רגיל ובגן משלב",
    "שלושה יעדים מדידים", "מסמכי Word ומעקב התקדמות",
    "טבלאות הערכה המותאמות לשלב התוכנית",
    "גישה לפי הרשאות", "שם בדוי כשאפשר", "שיתוף בשליטתכם",
    "גן חובה (גיל 5) · ריפוי בעיסוק",
    `עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים`, "ללא כרטיס אשראי",
  ]) assert.ok(home.body.textContent.includes(text), text);
  assert.ok(home.querySelector('a[href="/auth"]'));
  assert.ok(home.querySelector('a[href="/pricing"]'));
  assert.ok(home.querySelector('a[href="/join"]'));
  assert.ok(home.querySelector('a[href="#planning-paths"]'));
  const whatsAppContact = home.querySelector('a[data-testid="link-whatsapp-help"]');
  assert.ok(whatsAppContact);
  assert.ok(whatsAppContact.href.startsWith("https://wa.me/"));
  const homeDescription = home.querySelector('meta[name="description"]').content;
  assert.ok(homeDescription.includes("תל״א אקולוגית משותפת"));
  assert.ok(homeDescription.includes("תח״י"));

  const privacy = await get("/privacy");
  for (const text of [
    "מי יכול לראות את המידע?", "איך משתמשים בשם בדוי?", "שיתוף מידע",
    "הורדה וייצוא", "מחיקה", "גיבויים ושחזור", "מה המערכת החכמה עושה עם המידע?",
    "לא ייצוא מלא של כל נתוני החשבון", "אין כרגע כפתור למחיקת חשבון מלא",
    "אינה מקור סמכות", "מצמצם ומחליף פרטים מזהים",
  ]) assert.ok(privacy.body.textContent.includes(text), text);

  const pricing = await get("/pricing");
  for (const text of ["₪0", `עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים`, "חודשי או שנתי", "ללא חיוב אוטומטי"]) {
    assert.ok(pricing.body.textContent.includes(text), text);
  }
  assert.ok(!pricing.body.textContent.includes("הבקשה האחרונה שלך"));
  assert.equal(pricing.querySelectorAll("button").length, 0);

  const join = await get("/join");
  for (const text of [
    join.body.textContent,
    join.querySelector('meta[name="description"]').content,
    join.querySelector('meta[property="og:description"]').content,
    join.querySelector('meta[name="twitter:description"]').content,
  ]) {
    assert.ok(text.includes(`עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים`));
    assert.ok(!/מטופל\s+פעיל\s+אחד/.test(text));
  }
  const install = await get("/install");
  assert.ok(install.body.textContent.includes("כך מוסיפים את StepUp למסך הבית"));
  assert.equal(install.querySelector('img[src="/pwa-guide/ios-step-1.webp"]')?.alt, "דף StepUp ב-Safari, עם תפריט הדפדפן בסרגל התחתון");
  assert.ok(install.querySelector('a[href="/auth"]'));
  assert.ok(install.querySelector('a[href="/join"]'));
  const sitemap = await (await fetch(`${origin}/sitemap.xml`)).text();
  for (const route of ["/pricing", "/privacy", "/join", "/install"]) assert.ok(sitemap.includes(`https://stepupapp.co${route}`));
  for (const route of ["/auth", "/dashboard", "/child/example-child", "/admin"]) {
    const doc = await get(route);
    assert.equal(doc.querySelector('meta[name="robots"]').content, "noindex,nofollow");
    assert.equal(doc.querySelector("#public-content"), null, route);
  }
});
