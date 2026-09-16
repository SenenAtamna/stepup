import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createSchoolClinicServer, joinMetadataHtml } from "../server.mjs";

let server;
let origin;

before(async () => {
  server = createSchoolClinicServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve()),
  );
});

test("serves route-specific metadata to a non-JavaScript join crawler", async () => {
  const response = await fetch(`${origin}/stepup-school-clinic/join/STEP-ABC123`, {
    headers: { "user-agent": "facebookexternalhit/1.1" },
  });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /<title>הצטרפות למרחב ארגוני \| StepUp<\/title>/);
  assert.match(html, /name="robots" content="index, follow"/);
  assert.match(html, /rel="canonical" href="https:\/\/stepupapp\.co\/stepup-school-clinic\/join\/STEP-ABC123"/);
  assert.match(html, /property="og:url" content="https:\/\/stepupapp\.co\/stepup-school-clinic\/join\/STEP-ABC123"/);
  assert.match(html, /property="og:description" content="הוזמנתם להצטרף/);
  assert.match(html, /property="og:image" content="https:\/\/stepupapp\.co\/opengraph\.jpg"/);
  assert.match(html, /name="twitter:image" content="https:\/\/stepupapp\.co\/opengraph\.jpg"/);
  assert.match(html, /<main class="join-page" data-prerendered-route="join">/);
  assert.match(html, /<h1 class="page-title">הצטרפות למרחב ארגוני ב-StepUp<\/h1>/);
  assert.match(html, /<form class="card join-form" aria-label="בקשת הצטרפות למרחב ארגוני">/);
  assert.match(html, /קוד ההצטרפות שלכם: <strong dir="ltr">STEP-ABC123<\/strong>/);
});

test("keeps authenticated workspace routes out of search results", async () => {
  const response = await fetch(`${origin}/stepup-school-clinic/children`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(html, /name="robots" content="index, follow"/);
  assert.doesNotMatch(html, /data-prerendered-route="join"/);
  assert.match(html, /<div id="root"><\/div>/);
});

test("escapes join codes before adding them to crawlable HTML", () => {
  const source = '<div id="root"></div>';
  const html = joinMetadataHtml(source, `STEP-&quot;-<unsafe>`);

  assert.match(html, /STEP-&amp;quot;-/);
  assert.doesNotMatch(html, /<unsafe>/);
});
