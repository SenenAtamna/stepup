import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createSchoolClinicServer } from "../server.mjs";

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
});

test("keeps authenticated workspace routes out of search results", async () => {
  const response = await fetch(`${origin}/stepup-school-clinic/children`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(html, /name="robots" content="index, follow"/);
});