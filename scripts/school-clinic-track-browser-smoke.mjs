import process from "node:process";
import {
  cleanupManagedBrowserFixture,
  createPort,
  createManagedBrowserFixture,
  launchChromium,
  recoverInterruptedRuns,
  requiredEnv,
  stopService,
  startProxy,
  startService,
  waitForExpression,
  waitForHttp,
} from "./organization-browser-smoke.mjs";

const testUrl = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const testProjectRef = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const basePath = "/stepup-school-clinic/";

async function signInTestUser(account) {
  const response = await fetch(`${testUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  if (!response.ok) {
    throw new Error(`Disposable organization user sign-in failed: HTTP ${response.status}`);
  }
  return response.json();
}

async function main() {
  requiredEnv();
  await recoverInterruptedRuns();
  const fixture = await createManagedBrowserFixture();
  let api;
  let vite;
  let proxy;
  let browser;
  try {
    const apiPort = await createPort();
    const vitePort = await createPort();
    api = startService(
      "school-clinic-track-api",
      "pnpm",
      ["--filter", "@workspace/api-server", "run", "dev"],
      {
        ...process.env,
        VITE_SUPABASE_URL: testUrl,
        VITE_SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceKey,
        SUPABASE_PRODUCTION_URL: process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL,
        PORT: String(apiPort),
        NODE_ENV: "development",
        EMAIL_DELIVERY_DISABLED: "1",
        DISABLE_AUTH_BAN_SYNC: "1",
      },
    );
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/healthz`, api, "the test API server");
    vite = startService(
      "school-clinic-track-web",
      "pnpm",
      ["--filter", "@workspace/stepup-school-clinic", "run", "dev"],
      {
        ...process.env,
        VITE_SUPABASE_URL: testUrl,
        VITE_SUPABASE_ANON_KEY: anonKey,
        PORT: String(vitePort),
        BASE_PATH: basePath,
      },
    );
    await waitForHttp(`http://127.0.0.1:${vitePort}${basePath}`, vite, "the school/clinic test app");
    proxy = await startProxy(vitePort, apiPort, { enabled: false });
    const baseUrl = `http://127.0.0.1:${proxy.port}`;
    await waitForHttp(`${baseUrl}${basePath}`, null, "the authenticated test proxy");

    const session = await signInTestUser(fixture.user);
    const storageSession = {
      ...session,
      expires_at: session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600),
    };
    browser = await launchChromium();
    await browser.client.send("Page.enable");
    await browser.client.send("Runtime.enable");
    await browser.client.send("Network.enable");
    await browser.client.send("Page.navigate", { url: `${baseUrl}${basePath}` });
    await waitForExpression(browser.client, "Boolean(document.querySelector('#root'))", "the school/clinic app shell");
    const storageKey = `sb-${testProjectRef}-auth-token`;
    await browser.client.evaluate(
      `localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(JSON.stringify(storageSession))})`,
    );

    const childrenPath = `${basePath}org/${fixture.organization.id}/children`;
    await browser.client.send("Page.navigate", { url: `${baseUrl}${childrenPath}` });
    const childRow = `[data-testid="row-child-${fixture.child.id}"]`;
    const ecologyFilter = '[data-testid="button-track-filter-ecological_tala"]';
    const tachiFilter = '[data-testid="button-track-filter-tachi"]';
    await waitForExpression(
      browser.client,
      `window.location.pathname === ${JSON.stringify(childrenPath)}`
        + ` && Boolean(document.querySelector(${JSON.stringify(childRow)}))`
        + ` && Boolean(document.querySelector(${JSON.stringify(ecologyFilter)}))`
        + ` && Boolean(document.querySelector(${JSON.stringify(tachiFilter)}))`,
      "signed-in organization list with both track filters",
    );
    await browser.client.evaluate(`document.querySelector(${JSON.stringify(tachiFilter)})?.click()`);
    await waitForExpression(browser.client, `!document.querySelector(${JSON.stringify(childRow)})`, "TACHI filter excluding the ecological child");
    await browser.client.evaluate(`document.querySelector(${JSON.stringify(ecologyFilter)})?.click()`);
    await waitForExpression(browser.client, `Boolean(document.querySelector(${JSON.stringify(childRow)}))`, "ecological filter restoring the child");

    const childPath = `${basePath}org/${fixture.organization.id}/children/${fixture.child.id}`;
    await browser.client.send("Page.navigate", { url: `${baseUrl}${childPath}` });
    await waitForExpression(
      browser.client,
      `window.location.pathname === ${JSON.stringify(childPath)}`
        + ` && document.querySelector('[data-testid="child-active-track"]')?.textContent?.includes("תל״א משותפת")`,
      "the signed-in child's active-track badge",
    );
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="button-new-plan-document"]')?.textContent?.includes("יצירת תל״א אישית שלי")`,
      "the therapist's independent discipline-plan action",
    );
    console.log("[school-clinic-track-browser-smoke] PASS signed-in organization filters, child track badge, and therapist plan action");
  } finally {
    await browser?.close();
    if (proxy) {
      await proxy.close();
    }
    await Promise.allSettled([stopService(api), stopService(vite)]);
    await cleanupManagedBrowserFixture(fixture);
  }
}

main().catch((error) => {
  console.error(`[school-clinic-track-browser-smoke] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
