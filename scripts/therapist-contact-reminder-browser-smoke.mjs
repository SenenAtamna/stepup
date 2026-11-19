import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { spawn } from "node:child_process";
import process from "node:process";
import { assertIsolatedTestProject } from "./sync-test-supabase-schema.mjs";

const root = process.cwd();
const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const APPLICATION_SUPABASE_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const hasEnv = Boolean(
  SUPABASE_URL && ANON_KEY && SERVICE_KEY && APPLICATION_SUPABASE_URL && TEST_PROJECT_REF,
);
const RUN_TAG = `phone_reminder_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const timeoutMs = 45_000;
const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const anonHeaders = { apikey: ANON_KEY, "Content-Type": "application/json" };
const users = [];
let browserSequence = 0;

function requiredEnv() {
  if (!hasEnv) {
    throw new Error(
      "Phone reminder browser smoke requires isolated SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY, SUPABASE_TEST_PROJECT_REF, and the StepUp application URL",
    );
  }
  assertIsolatedTestProject(SUPABASE_URL, APPLICATION_SUPABASE_URL, TEST_PROJECT_REF);
}

function createPort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function startService(label, command, args, env, cwd = root) {
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const output = [];
  const collect = (chunk) => {
    output.push(String(chunk));
    if (output.length > 100) output.shift();
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  child.logs = () => `[${label}]\n${output.join("").slice(-10_000)}`;
  return child;
}

async function stopService(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 4_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

function startProxy(vitePort, apiPort) {
  const server = createServer((request, response) => {
    const targetPort = request.url?.startsWith("/api") ? apiPort : vitePort;
    fetch(`http://127.0.0.1:${targetPort}${request.url ?? "/"}`, {
      method: request.method,
      headers: request.headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request,
      duplex: "half",
    }).then(async (upstream) => {
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      if (upstream.body) {
        for await (const chunk of upstream.body) response.write(chunk);
      }
      response.end();
    }).catch((error) => {
      response.statusCode = 502;
      response.end(`Smoke proxy error: ${error instanceof Error ? error.message : String(error)}`);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        close: () => new Promise((done) => {
          server.closeAllConnections();
          server.close(() => done());
        }),
      });
    });
  });
}

async function waitForHttp(url, child, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error(`${label} exited before becoming ready:\n${child.logs()}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // The service is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}\n${child?.logs() ?? ""}`);
}

async function requestJson(url, init = {}) {
  const response = await fetch(url, init);
  let json = null;
  try {
    json = await response.json();
  } catch {
    // Keep the status and raw response available to the caller.
  }
  return { response, json };
}

async function createUser(label, phone = null) {
  const safeLabel = label.slice(0, 12);
  const email = `${RUN_TAG}_${safeLabel}@stepupapp.co`;
  const password = `Pw_${RUN_TAG.slice(-28)}_${safeLabel}!`;
  const created = await requestJson(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `מטפל בדיקת תזכורת ${safeLabel}` },
    }),
  });
  if (!created.response.ok || !created.json?.id) {
    throw new Error(`Failed to create disposable therapist: ${created.response.status} ${JSON.stringify(created.json)}`);
  }
  const user = { id: created.json.id, email, password };
  users.push(user);

  const profile = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      full_name: `מטפל בדיקת תזכורת ${safeLabel}`,
      id_number: `9${RUN_TAG.slice(-8)}${safeLabel.length}`,
      profession: "ריפוי בעיסוק",
      phone,
      service_updates_consent: false,
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    }),
  });
  if (!profile.ok) {
    throw new Error(`Failed to configure disposable therapist profile: ${profile.status} ${await profile.text()}`);
  }
  return user;
}

async function readProfile(userId) {
  const rows = await requestJson(
    `${SUPABASE_URL}/rest/v1/profiles?select=id,phone,service_updates_consent&id=eq.${userId}`,
    { headers: serviceHeaders },
  );
  if (!rows.response.ok || !rows.json?.[0]) {
    throw new Error(`Failed to verify therapist profile persistence: ${rows.response.status} ${JSON.stringify(rows.json)}`);
  }
  return rows.json[0];
}

async function cleanupUsers() {
  const errors = [];
  for (const user of [...users].reverse()) {
    const profile = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}`, {
      method: "DELETE",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
    }).catch((error) => ({ ok: false, status: 0, text: async () => String(error) }));
    if (!profile.ok) errors.push(`profile cleanup ${user.id}: ${profile.status} ${await profile.text()}`);

    const auth = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
      method: "DELETE",
      headers: serviceHeaders,
    }).catch((error) => ({ ok: false, status: 0, text: async () => String(error) }));
    if (!auth.ok && auth.status !== 404) {
      errors.push(`auth cleanup ${user.id}: ${auth.status} ${await auth.text()}`);
    }
  }
  if (errors.length) throw new Error(`Disposable therapist cleanup failed:\n${errors.join("\n")}`);
}

class CdpClient {
  #socket;
  #nextId = 1;
  #pending = new Map();

  constructor(url) {
    this.#socket = new WebSocket(url);
    this.#socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
    this.#socket.addEventListener("close", () => this.#rejectPending("Chromium closed the CDP connection"));
    this.#socket.addEventListener("error", () => this.#rejectPending("Chromium CDP connection failed"));
  }

  #rejectPending(message) {
    for (const pending of this.#pending.values()) pending.reject(new Error(message));
    this.#pending.clear();
  }

  async connect() {
    if (this.#socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      const onOpen = () => { cleanup(); resolve(); };
      const onError = () => { cleanup(); reject(new Error("Could not connect to Chromium")); };
      const cleanup = () => {
        this.#socket.removeEventListener("open", onOpen);
        this.#socket.removeEventListener("error", onError);
      };
      this.#socket.addEventListener("open", onOpen);
      this.#socket.addEventListener("error", onError);
    });
  }

  send(method, params = {}) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, timeoutMs);
      this.#pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed");
    }
    return result.result?.value;
  }

  close() {
    this.#socket.close();
  }
}

async function launchChromium() {
  const port = await createPort();
  const userDataDir = `/tmp/stepup-phone-reminder-browser-${process.pid}-${++browserSequence}`;
  const browser = spawn("/repl/tools/bin/chromium", [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
    "about:blank",
  ], { stdio: ["ignore", "ignore", "ignore"], detached: true });
  const startedAt = Date.now();
  let pageTarget;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      pageTarget = targets.find((target) => target.type === "page");
      if (pageTarget?.webSocketDebuggerUrl) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  if (!pageTarget?.webSocketDebuggerUrl) {
    try { process.kill(-browser.pid, "SIGTERM"); } catch { browser.kill("SIGTERM"); }
    throw new Error("Chromium did not expose a page target");
  }
  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  return {
    client,
    close: async () => {
      client.close();
      try { process.kill(-browser.pid, "SIGTERM"); } catch { browser.kill("SIGTERM"); }
    },
  };
}

async function waitForExpression(client, expression, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      if (await client.evaluate(expression)) return;
    } catch {
      // React can be between route transitions while navigation settles.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: location.href, text: document.body?.innerText?.slice(0, 1200) || '' })",
  ).catch(() => "{}");
  throw new Error(`Timed out waiting for ${label}; browser=${diagnostics}`);
}

function setInputExpression(selector, value) {
  return `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) throw new Error("Input not found: " + ${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  })()`;
}

async function setViewport(client, width, height, mobile) {
  await client.send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile,
  });
}

async function signIn(client, baseUrl, user, label, expectReminder = true) {
  await client.send("Page.navigate", { url: `${baseUrl}/auth` });
  await waitForExpression(client, 'Boolean(document.querySelector("#login-id"))', `${label} sign-in form`);
  await client.evaluate(setInputExpression("#login-id", user.email));
  await client.evaluate(setInputExpression("#login-password", user.password));
  await client.evaluate('document.querySelector("form button[type=submit]")?.click()');
  await waitForExpression(
    client,
    `location.pathname === "/dashboard" && ${expectReminder
      ? 'Boolean(document.querySelector(\'[data-testid="therapist-contact-reminder"]\'))'
      : '!document.querySelector(\'[data-testid="therapist-contact-reminder"]\')'}`,
    `${label} dashboard${expectReminder ? " and phone reminder" : " without phone reminder"}`,
  );
}

async function checkReminderFitsViewport(client, label, width, height) {
  const bounds = await client.evaluate(`(() => {
    const reminder = document.querySelector('[data-testid="therapist-contact-reminder"]');
    if (!reminder) return null;
    const rect = reminder.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: innerWidth, height: innerHeight };
  })()`);
  if (!bounds || bounds.left < 0 || bounds.right > width || bounds.bottom > height + 1) {
    throw new Error(`${label}: reminder is not usable within viewport ${width}x${height}: ${JSON.stringify(bounds)}`);
  }
}

async function runSmoke() {
  requiredEnv();
  const vitePort = await createPort();
  const apiPort = await createPort();
  const proxy = await startProxy(vitePort, apiPort);
  const baseUrl = `http://127.0.0.1:${proxy.port}`;
  const commonEnv = {
    ...process.env,
    VITE_SUPABASE_URL: SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    SUPABASE_PRODUCTION_URL: APPLICATION_SUPABASE_URL,
  };
  const vite = startService(
    "StepUp Vite",
    "pnpm",
    ["--filter", "@workspace/stepup", "run", "dev"],
    { ...commonEnv, PORT: String(vitePort), BASE_PATH: "/" },
  );
  const api = startService(
    "StepUp API",
    "pnpm",
    ["--filter", "@workspace/api-server", "run", "dev"],
    {
      ...commonEnv,
      PORT: String(apiPort),
      NODE_ENV: "development",
      APP_PUBLIC_URL: baseUrl,
      DISABLE_AUTH_BAN_SYNC: "1",
    },
  );
  let browser;
  try {
    await waitForHttp(`${baseUrl}/`, vite, "StepUp Vite");
    await waitForHttp(`${baseUrl}/api/healthz`, api, "StepUp API");

    const noPhoneUser = await createUser("no_phone");
    const phoneUser = await createUser("has_phone", "0501234567");
    browser = await launchChromium();

    await setViewport(browser.client, 1440, 900, false);
    await signIn(browser.client, baseUrl, noPhoneUser, "therapist without a phone");
    await checkReminderFitsViewport(browser.client, "desktop", 1440, 900);

    await setViewport(browser.client, 390, 844, true);
    await checkReminderFitsViewport(browser.client, "mobile", 390, 844);
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-dismiss-phone-reminder"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      '!document.querySelector(\'[data-testid="therapist-contact-reminder"]\')',
      "the dismissed phone reminder",
    );
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/dashboard?reminder_reload=${encodeURIComponent(RUN_TAG)}`,
    });
    await waitForExpression(
      browser.client,
      'location.pathname === "/dashboard" && location.search.includes("reminder_reload=") && !document.querySelector(\'[data-testid="therapist-contact-reminder"]\')',
      "the account-specific dismissal after reload",
    );
    const dismissal = await browser.client.evaluate(
      `localStorage.getItem(${JSON.stringify(`stepup-phone-reminder-dismissed:${noPhoneUser.id}`)})`,
    );
    if (dismissal !== "true") throw new Error("The reminder dismissal was not saved for the signed-in account");

    await browser.client.evaluate(
      `localStorage.removeItem(${JSON.stringify(`stepup-phone-reminder-dismissed:${noPhoneUser.id}`)})`,
    );
    await setViewport(browser.client, 1440, 900, false);
    await browser.client.send("Page.navigate", { url: `${baseUrl}/dashboard` });
    await waitForExpression(
      browser.client,
      'location.pathname === "/dashboard" && Boolean(document.querySelector(\'[data-testid="therapist-contact-reminder"]\'))',
      "the reminder after clearing the test dismissal",
    );
    await checkReminderFitsViewport(browser.client, "desktop reminder reopened after reload", 1440, 900);
    await browser.client.evaluate('document.querySelector(\'[data-testid="button-add-phone-from-reminder"]\')?.click()');
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="input-reminder-phone"]\'))',
      "the desktop phone entry form",
    );
    await browser.client.evaluate(
      '([...document.querySelectorAll(\'[data-testid="therapist-contact-reminder"] button\')].find((button) => button.textContent?.includes("ביטול")))?.click()',
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="button-add-phone-from-reminder"]\'))',
      "the desktop reminder after closing the phone form",
    );
    await setViewport(browser.client, 390, 844, true);
    await browser.client.evaluate('document.querySelector(\'[data-testid="button-add-phone-from-reminder"]\')?.click()');
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="input-reminder-phone"]\'))',
      "the mobile phone entry form",
    );
    await browser.client.evaluate(setInputExpression('[data-testid="input-reminder-phone"]', "050-1234567"));
    const consentChecked = await browser.client.evaluate(
      'document.querySelector(\'[data-testid="checkbox-reminder-service-updates-consent"]\')?.getAttribute("aria-checked")',
    );
    if (consentChecked !== "false") throw new Error("Phone-update consent should remain opt-in by default");
    await browser.client.evaluate('document.querySelector(\'[data-testid="button-save-reminder-contact"]\')?.click()');
    await waitForExpression(
      browser.client,
      '!document.querySelector(\'[data-testid="therapist-contact-reminder"]\')',
      "the reminder after saving the phone",
    );
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/dashboard?profile_reload=${encodeURIComponent(RUN_TAG)}`,
    });
    await waitForExpression(
      browser.client,
      'location.pathname === "/dashboard" && location.search.includes("profile_reload=") && !document.querySelector(\'[data-testid="therapist-contact-reminder"]\')',
      "the reminder state after reloading the saved profile",
    );
    const updatedProfile = await readProfile(noPhoneUser.id);
    if (updatedProfile.phone !== "050-1234567" || updatedProfile.service_updates_consent !== false) {
      throw new Error(`The phone update was not persisted without consent: ${JSON.stringify(updatedProfile)}`);
    }
    console.log("[therapist-contact-reminder-browser-smoke] PASS sign-in, desktop/mobile visibility, account dismissal, and phone save without opt-in survived profile reload");

    await browser.client.evaluate('([...document.querySelectorAll("button")].find((button) => button.textContent?.includes("התנתקות")))?.click()');
    await waitForExpression(browser.client, 'location.pathname === "/auth"', "sign-out before checking another profile");
    await setViewport(browser.client, 1440, 900, false);
    await signIn(browser.client, baseUrl, phoneUser, "therapist with an existing phone", false);
    const reminderForPhoneUser = await browser.client.evaluate(
      'Boolean(document.querySelector(\'[data-testid="therapist-contact-reminder"]\'))',
    );
    if (reminderForPhoneUser) throw new Error("A therapist who already has a phone saw the reminder");
    await setViewport(browser.client, 390, 844, true);
    await browser.client.send("Page.navigate", { url: `${baseUrl}/dashboard?phone_profile_reload=${encodeURIComponent(RUN_TAG)}` });
    await waitForExpression(
      browser.client,
      'location.pathname === "/dashboard" && location.search.includes("phone_profile_reload=") && !document.querySelector(\'[data-testid="therapist-contact-reminder"]\')',
      "the existing-phone profile on mobile after reload",
    );
    console.log("[therapist-contact-reminder-browser-smoke] PASS profiles that already have a phone do not see the reminder");
  } finally {
    await browser?.close();
    await proxy.close();
    await Promise.all([stopService(vite), stopService(api)]);
    await cleanupUsers();
  }
}

runSmoke().catch((error) => {
  console.error(`[therapist-contact-reminder-browser-smoke] FAIL ${error.stack || error}`);
  process.exitCode = 1;
});
