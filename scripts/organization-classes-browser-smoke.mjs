import { createServer } from "node:http";
import process from "node:process";
import {
  cleanupManagedBrowserFixture,
  createManagedBrowserFixture,
  createPort,
  launchChromium,
  requiredEnv,
  startService,
  stopService,
  waitForHttp,
  waitForExpression,
} from "./organization-browser-smoke.mjs";

const supabaseUrl = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const testProjectRef = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const basePath = "/stepup-school-clinic/";

function failUnless(condition, message) {
  if (!condition) throw new Error(message);
}

function setInputExpression(selector, value, tag = "input") {
  const nativeSetter = tag === "select"
    ? "HTMLSelectElement.prototype"
    : "HTMLInputElement.prototype";
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Missing form control: ${selector}");
    Object.getOwnPropertyDescriptor(${nativeSetter}, "value").set.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  })()`;
}

async function signIn(email, password) {
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token || !payload.refresh_token) {
    throw new Error(`Could not create a test browser session (${response.status})`);
  }
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    token_type: payload.token_type ?? "bearer",
    expires_in: payload.expires_in,
    expires_at: payload.expires_at,
    user: payload.user,
  };
}

function createProxy(vitePort, apiPort) {
  const server = createServer(async (request, response) => {
    const targetPort = request.url?.startsWith("/api/") ? apiPort : vitePort;
    try {
      const upstream = await fetch(`http://127.0.0.1:${targetPort}${request.url ?? "/"}`, {
        method: request.method,
        headers: request.headers,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : request,
        duplex: "half",
      });
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      if (upstream.body) {
        for await (const chunk of upstream.body) response.write(chunk);
      }
      response.end();
    } catch (error) {
      response.statusCode = 502;
      response.end(`Smoke proxy error: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => {
          server.closeAllConnections();
          server.close(() => done());
        }),
      });
    });
  });
}

async function readRows(table, query) {
  const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?${query}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  if (!response.ok) throw new Error(`Could not verify test rows in ${table} (${response.status})`);
  return response.json();
}

async function assertClassNameMirror(childId, classId, expectedName) {
  const rows = await readRows(
    "school_clinic_children",
    `id=eq.${childId}&select=id,class_id,class_name`,
  );
  failUnless(
    rows.length === 1
      && rows[0].class_id === classId
      && rows[0].class_name === expectedName,
    "The child’s managed class link and legacy class_name mirror did not match",
  );
}

async function run() {
  requiredEnv();
  failUnless(
    supabaseUrl && anonKey && process.env.SUPABASE_TEST_SERVICE_ROLE_KEY && testProjectRef,
    "The designated isolated test Supabase environment is incomplete",
  );

  let fixture;
  let api;
  let vite;
  let proxy;
  let browser;
  const shutdownErrors = [];
  try {
    fixture = await createManagedBrowserFixture();
    const apiPort = await createPort();
    const vitePort = await createPort();
    const serverEnv = {
      ...process.env,
      VITE_SUPABASE_URL: supabaseUrl,
      VITE_SUPABASE_ANON_KEY: anonKey,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY,
      PORT: String(apiPort),
      NODE_ENV: "development",
      EMAIL_DELIVERY_DISABLED: "1",
      DISABLE_AUTH_BAN_SYNC: "1",
    };
    api = startService(
      "school-clinic-api",
      "pnpm",
      ["--filter", "@workspace/api-server", "run", "dev"],
      serverEnv,
    );
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/healthz`, api, "the API server");
    vite = startService(
      "school-clinic",
      "pnpm",
      ["--filter", "@workspace/stepup-school-clinic", "run", "dev"],
      {
        ...serverEnv,
        PORT: String(vitePort),
        BASE_PATH: basePath,
      },
    );
    await waitForHttp(`${`http://127.0.0.1:${vitePort}`}${basePath}`, vite, "the school/clinic app");
    proxy = await createProxy(vitePort, apiPort);
    await waitForHttp(`${proxy.url}${basePath}`, null, "the browser smoke proxy");
    browser = await launchChromium();
    await browser.client.send("Page.enable");
    await browser.client.send("Runtime.enable");

    const managerSession = await signIn(fixture.managerUser.email, fixture.managerUser.password);
    await browser.client.send("Page.navigate", { url: `${proxy.url}${basePath}` });
    await waitForExpression(browser.client, "document.readyState === 'complete'", "the clinic app page");
    const storageKey = `sb-${testProjectRef}-auth-token`;
    await browser.client.evaluate(
      `localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(JSON.stringify(managerSession))})`,
    );
    const managerPath = `${basePath}org/${fixture.organization.id}/children`;
    await browser.client.send("Page.navigate", { url: `${proxy.url}${managerPath}` });
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-classes-panel"]') && document.querySelector('[data-testid="row-child-${fixture.child.id}"]'))`,
      "the manager’s class panel and assigned child",
    );
    failUnless(
      await browser.client.evaluate("Boolean(document.querySelector('[data-testid=\"button-add-organization-class\"]'))"),
      "The manager could not open class management",
    );

    const runLabel = `בדיקת כיתה ${Date.now()}`;
    const linkedClassName = `${runLabel} משויכת`;
    const emptyClassName = `${runLabel} ריקה`;
    const renamedClassName = `${runLabel} מעודכנת`;

    await browser.client.evaluate("document.querySelector('[data-testid=\"button-add-organization-class\"]')?.click()");
    await waitForExpression(browser.client, "Boolean(document.querySelector('[data-testid=\"form-create-organization-class\"]'))", "the class creation form");
    await browser.client.evaluate(setInputExpression("[data-testid='form-create-organization-class-name']", linkedClassName));
    await browser.client.evaluate("document.querySelector('[data-testid=\"form-create-organization-class-save\"]')?.click()");
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="organization-classes-panel"]')?.innerText.includes(${JSON.stringify(linkedClassName)})`,
      "the first class created from the manager UI",
    );

    await browser.client.evaluate("document.querySelector('[data-testid=\"button-add-organization-class\"]')?.click()");
    await browser.client.evaluate(setInputExpression("[data-testid='form-create-organization-class-name']", emptyClassName));
    await browser.client.evaluate("document.querySelector('[data-testid=\"form-create-organization-class-save\"]')?.click()");
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="organization-classes-panel"]')?.innerText.includes(${JSON.stringify(emptyClassName)})`,
      "the unassigned class created from the manager UI",
    );

    const classRows = await readRows(
      "organization_classes",
      `organization_id=eq.${fixture.organization.id}&select=id,name,is_active`,
    );
    const linkedClass = classRows.find((item) => item.name === linkedClassName);
    const emptyClass = classRows.find((item) => item.name === emptyClassName);
    failUnless(linkedClass?.id && emptyClass?.id, "The two classes were not persisted");

    await browser.client.evaluate(`document.querySelector('[data-testid="button-edit-child-${fixture.child.id}"]')?.click()`);
    await waitForExpression(browser.client, "Boolean(document.querySelector('[data-testid=\"select-child-class\"]'))", "the child class selector");
    await browser.client.evaluate(setInputExpression("[data-testid='select-child-class']", linkedClass.id, "select"));
    await browser.client.evaluate("document.querySelector('[data-testid=\"button-save-child\"]')?.click()");
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="row-child-${fixture.child.id}"]')?.innerText.includes(${JSON.stringify(linkedClassName)})`,
      "the child assigned to the new class",
    );
    await assertClassNameMirror(fixture.child.id, linkedClass.id, linkedClassName);

    await browser.client.evaluate(`document.querySelector('[data-testid="button-edit-organization-class-${linkedClass.id}"]')?.click()`);
    await waitForExpression(browser.client, `Boolean(document.querySelector('[data-testid="form-edit-organization-class-${linkedClass.id}-name"]'))`, "the class rename form");
    await browser.client.evaluate(setInputExpression(`[data-testid='form-edit-organization-class-${linkedClass.id}-name']`, renamedClassName));
    await browser.client.evaluate(`document.querySelector('[data-testid="form-edit-organization-class-${linkedClass.id}-save"]')?.click()`);
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="organization-classes-panel"]')?.innerText.includes(${JSON.stringify(renamedClassName)})`,
      "the renamed class",
    );
    await assertClassNameMirror(fixture.child.id, linkedClass.id, renamedClassName);

    await browser.client.evaluate(`document.querySelector('[data-testid="button-toggle-organization-class-${emptyClass.id}"]')?.click()`);
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="row-organization-class-${emptyClass.id}"]')?.innerText.includes("מאורכבת")`,
      "the archived class",
    );
    const archivedRows = await readRows(
      "organization_classes",
      `id=eq.${emptyClass.id}&select=id,is_active`,
    );
    failUnless(archivedRows.length === 1 && archivedRows[0].is_active === false, "Archiving the class was not persisted");
    console.log("[organization-classes-browser-smoke] PASS manager created, renamed, and archived classes in the UI");
    console.log("[organization-classes-browser-smoke] PASS child class_id and legacy class_name remained synchronized after rename");

    const therapistSession = await signIn(fixture.user.email, fixture.user.password);
    await browser.client.evaluate("localStorage.clear(); sessionStorage.clear()");
    await browser.client.evaluate(
      `localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(JSON.stringify(therapistSession))})`,
    );
    await browser.client.send("Page.navigate", { url: `${proxy.url}${managerPath}` });
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="row-child-${fixture.child.id}"]') && document.querySelector('[data-testid="select-child-class-filter"]'))`,
      "the assigned therapist’s children page",
    );
    const therapistView = await browser.client.evaluate(`(() => {
      const select = document.querySelector('[data-testid="select-child-class-filter"]');
      return {
        classOptions: [...(select?.options ?? [])].map((option) => option.textContent?.trim() ?? ""),
        hasManagementPanel: Boolean(document.querySelector('[data-testid="organization-classes-panel"]')),
      };
    })()`);
    failUnless(
      therapistView.classOptions.some((name) => name.includes(renamedClassName))
        && !therapistView.classOptions.some((name) => name.includes(emptyClassName))
        && !therapistView.hasManagementPanel,
      "The therapist could see an unrelated class or class management controls",
    );

    const deniedManagement = await browser.client.evaluate(`(async () => {
      const headers = {
        Authorization: 'Bearer ' + JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})).access_token,
        'Content-Type': 'application/json',
        'X-Organization-Id': ${JSON.stringify(fixture.organization.id)},
      };
      const create = await fetch('/api/school-clinic/classes', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'לא מורשית ${Date.now()}', kind: 'class' }),
      });
      const update = await fetch('/api/school-clinic/classes/${linkedClass.id}', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ name: 'עדכון לא מורשה' }),
      });
      return { create: create.status, update: update.status };
    })()`);
    failUnless(
      deniedManagement.create === 403 && deniedManagement.update === 403,
      "The API did not reject therapist class creation and editing",
    );
    console.log("[organization-classes-browser-smoke] PASS therapist saw only the assigned child’s class and no management UI");
    console.log("[organization-classes-browser-smoke] PASS API rejected therapist class creation and editing with 403");
  } finally {
    if (browser) await browser.close().catch((error) => shutdownErrors.push(`browser shutdown: ${error.message}`));
    if (proxy) await proxy.close().catch((error) => shutdownErrors.push(`proxy shutdown: ${error.message}`));
    for (const service of [api, vite]) {
      if (service) await stopService(service).catch((error) => shutdownErrors.push(`service shutdown: ${error.message}`));
    }
    if (fixture) {
      await cleanupManagedBrowserFixture(fixture).catch((error) => shutdownErrors.push(`test-data cleanup: ${error.message}`));
    }
  }
  if (shutdownErrors.length) {
    throw new Error(`Browser-smoke cleanup failed:\n${shutdownErrors.join("\n")}`);
  }
}

run().catch((error) => {
  console.error(`[organization-classes-browser-smoke] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
