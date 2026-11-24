import { createServer as createNetServer } from "node:net";
import { rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import process from "node:process";

const timeoutMs = 45_000;
const root = process.cwd();

function hasExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

async function waitForExit(child, timeoutMs) {
  if (hasExited(child)) return;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function stopProcessGroup(child) {
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    if (!hasExited(child)) child.kill("SIGTERM");
  }
  await waitForExit(child, 2_000);
  if (!hasExited(child)) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
    await waitForExit(child, 2_000);
  }
  await new Promise((resolve) => setTimeout(resolve, 100));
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

async function waitForHttp(url, child, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`${label} exited before becoming ready:\n${child.logs()}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The development server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}\n${child.logs()}`);
}

function startDevServer(port) {
  const env = {
    ...process.env,
    PORT: String(port),
    BASE_PATH: "/",
    VITE_SUPABASE_URL: "https://browser-smoke.invalid",
    VITE_SUPABASE_ANON_KEY: "browser-smoke-placeholder",
  };
  delete env.REPL_ID;
  const child = spawn(
    "pnpm",
    ["exec", "vite", "--config", "vite.config.ts", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: `${root}/artifacts/stepup`,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  );
  const output = [];
  const collect = (chunk) => {
    output.push(String(chunk));
    if (output.length > 80) output.shift();
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  child.logs = () => output.join("").slice(-6_000);
  return child;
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
  }

  async connect() {
    if (this.#socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (event) => {
        cleanup();
        reject(new Error(`Could not connect to Chromium: ${event.message || "unknown error"}`));
      };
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
      this.#pending.set(id, { resolve, reject });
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
      throw new Error(
        result.exceptionDetails.exception?.description
          || result.exceptionDetails.text
          || "Browser evaluation failed",
      );
    }
    return result.result?.value;
  }

  close() {
    this.#socket.close();
  }
}

async function launchChromium() {
  const port = await createPort();
  const userDataDir = `/tmp/stepup-join-browser-${process.pid}`;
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
  ], { stdio: ["ignore", "ignore", "pipe"], detached: true });
  const browserLogs = [];
  browser.stderr.on("data", (chunk) => {
    browserLogs.push(String(chunk));
    if (browserLogs.length > 30) browserLogs.shift();
  });
  const startedAt = Date.now();
  let pageTarget;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      pageTarget = targets.find((target) => target.type === "page");
      if (pageTarget?.webSocketDebuggerUrl) break;
    } catch {
      // Chromium is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!pageTarget?.webSocketDebuggerUrl) {
    await stopProcessGroup(browser);
    await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
    throw new Error(`Chromium did not expose a page target:\n${browserLogs.join("").slice(-2_000)}`);
  }
  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  return {
    client,
    close: async () => {
      client.close();
      await stopProcessGroup(browser);
      await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

async function waitForExpression(client, expression, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      if (await client.evaluate(expression)) return;
    } catch {
      // The page may be between navigation and React mounting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: location.href, text: document.body?.innerText?.slice(0, 1000) || '' })",
  ).catch(() => "{}");
  throw new Error(`Timed out waiting for ${label}; browser=${diagnostics}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function checkViewport(client, baseUrl, viewport) {
  await client.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.mobile,
  });
  await client.send("Page.navigate", { url: `${baseUrl}/join` });
  await waitForExpression(
    client,
    'Boolean(document.querySelector("#join-full-name") && document.querySelector(\'aside[aria-labelledby="google-ads-consent-heading"]\'))',
    `${viewport.name} signup page and consent notice`,
  );

  const initialLayout = await client.evaluate(`(() => {
    const banner = document.querySelector('aside[aria-labelledby="google-ads-consent-heading"]');
    const form = document.querySelector(".join-form-card");
    const bannerRect = banner.getBoundingClientRect();
    const formRect = form.getBoundingClientRect();
    return {
      bannerPosition: getComputedStyle(banner).position,
      bannerBottom: bannerRect.bottom,
      bannerTop: bannerRect.top,
      formTop: formRect.top,
      formBottom: formRect.bottom,
      overlaps: bannerRect.left < formRect.right
        && bannerRect.right > formRect.left
        && bannerRect.top < formRect.bottom
        && bannerRect.bottom > formRect.top,
    };
  })()`);
  assert(!initialLayout.overlaps, `${viewport.name}: consent notice overlaps signup card: ${JSON.stringify(initialLayout)}`);
  assert(
    initialLayout.bannerPosition === "relative" && initialLayout.bannerBottom <= initialLayout.formTop,
    `${viewport.name}: consent notice should stay in document flow above the form: ${JSON.stringify(initialLayout)}`,
  );

  await client.evaluate('document.querySelector(\'button[data-testid="button-submit"]\').focus(); document.querySelector("form").requestSubmit()');
  await waitForExpression(
    client,
    'document.querySelectorAll(".join-field-error[role=alert]").length === 4 && document.activeElement?.id === "join-full-name"',
    `${viewport.name} required-field errors and first-invalid focus`,
  );
  const validation = await client.evaluate(`({
    messages: [...document.querySelectorAll(".join-field-error[role=alert]")].map((node) => node.textContent?.trim()),
    focusedField: document.activeElement?.id,
    apiRequests: window.__joinSignupSmokeRequestCount,
  })`);
  assert(
    JSON.stringify(validation.messages) === JSON.stringify([
      "יש להזין שם מלא",
      "יש להזין כתובת אימייל",
      "יש לבחור מקצוע",
      "יש להזין סיסמה",
    ]),
    `${viewport.name}: missing fields did not show the expected inline errors: ${JSON.stringify(validation.messages)}`,
  );
  assert(validation.focusedField === "join-full-name", `${viewport.name}: focus did not move to the first invalid field`);
  assert(validation.apiRequests === 0, `${viewport.name}: invalid submit unexpectedly reached the mocked signup API`);
  const validationLayout = await client.evaluate(`(() => {
    const banner = document.querySelector('aside[aria-labelledby="google-ads-consent-heading"]');
    const form = document.querySelector(".join-form-card");
    const bannerRect = banner.getBoundingClientRect();
    const formRect = form.getBoundingClientRect();
    return {
      bannerBottom: bannerRect.bottom,
      formTop: formRect.top,
      overlaps: bannerRect.left < formRect.right
        && bannerRect.right > formRect.left
        && bannerRect.top < formRect.bottom
        && bannerRect.bottom > formRect.top,
    };
  })()`);
  assert(
    !validationLayout.overlaps && validationLayout.bannerBottom <= validationLayout.formTop,
    `${viewport.name}: consent notice overlapped the expanded form with validation errors: ${JSON.stringify(validationLayout)}`,
  );

  await client.evaluate(`(() => {
    const setValue = (selector, value) => {
      const input = document.querySelector(selector);
      if (!input) throw new Error("Signup input not found: " + selector);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    setValue("#join-full-name", "Browser Smoke");
    setValue("#join-email", "join-smoke@example.invalid");
    setValue("#join-password", "browser-smoke-not-a-real-password");
    document.querySelector('[data-testid="select-profession"]').click();
  })()`);
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[role="listbox"][data-state="open"] [role="option"]\'))',
    `${viewport.name} profession options`,
  );
  await client.evaluate(`(() => {
    const option = [...document.querySelectorAll('[role="listbox"][data-state="open"] [role="option"]')]
      .find((node) => node.textContent?.trim() === "קלינאות תקשורת");
    if (!option) throw new Error("Signup profession option was not found");
    option.click();
  })()`);
  await client.evaluate('document.querySelector(\'button[data-testid="button-submit"]\').click()');
  await waitForExpression(
    client,
    'document.body.innerText.includes("הרשמה זמנית אינה זמינה. נסו שוב בעוד כמה דקות.")',
    `${viewport.name} mocked temporary signup failure`,
  );
  const failure = await client.evaluate(`(() => ({
    apiRequests: window.__joinSignupSmokeRequestCount,
    messageVisible: [...document.querySelectorAll('[data-sonner-toast]')]
      .some((node) => node.textContent?.includes("הרשמה זמנית אינה זמינה. נסו שוב בעוד כמה דקות.")),
    fullName: document.querySelector("#join-full-name")?.value,
    email: document.querySelector("#join-email")?.value,
    password: document.querySelector("#join-password")?.value,
    profession: document.querySelector('[data-testid="select-profession"]')?.textContent?.trim(),
    submitDisabled: document.querySelector('[data-testid="button-submit"]')?.disabled,
  }))()`);
  assert(failure.apiRequests === 1, `${viewport.name}: first signup request was not intercepted by the mock`);
  assert(failure.messageVisible, `${viewport.name}: temporary failure was not visible in the browser`);
  assert(failure.fullName === "Browser Smoke", `${viewport.name}: full name was lost after the temporary failure`);
  assert(failure.email === "join-smoke@example.invalid", `${viewport.name}: email was lost after the temporary failure`);
  assert(failure.password === "browser-smoke-not-a-real-password", `${viewport.name}: password was lost after the temporary failure`);
  assert(failure.profession === "קלינאות תקשורת", `${viewport.name}: profession was lost after the temporary failure`);
  assert(!failure.submitDisabled, `${viewport.name}: retry stayed disabled after the temporary failure`);

  await client.evaluate('document.querySelector(\'button[data-testid="button-submit"]\').click()');
  await waitForExpression(
    client,
    'document.body.innerText.includes("בדקו את תיבת הדואר")',
    `${viewport.name} mocked signup success state`,
  );
  const success = await client.evaluate(`({
    apiRequests: window.__joinSignupSmokeRequestCount,
    title: [...document.querySelectorAll("h2")].map((node) => node.textContent?.trim()),
  })`);
  assert(success.apiRequests === 2, `${viewport.name}: both signup requests should be intercepted by the local mock`);
  assert(success.title.includes("בדקו את תיבת הדואר"), `${viewport.name}: mocked success state was not rendered`);

  console.log(`[join-signup-browser-smoke] PASS viewport=${viewport.name} errors=4 focus=join-full-name consent_overlap=false mocked_signup_requests=2 failure_visible=true retry_preserved_values=true`);
}

async function run() {
  const port = await createPort();
  const server = startDevServer(port);
  let browser;
  try {
    await waitForHttp(`http://127.0.0.1:${port}/join`, server, "StepUp Vite server");
    browser = await launchChromium();
    await browser.client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        window.__joinSignupSmokeRequestCount = 0;
        const originalFetch = window.fetch.bind(window);
        window.fetch = async (input, init = {}) => {
          const url = typeof input === "string" ? input : input?.url || "";
          if (new URL(url, location.href).pathname.endsWith("/api/join-request")) {
            window.__joinSignupSmokeRequestCount += 1;
            if (window.__joinSignupSmokeRequestCount === 1) {
              return new Response(JSON.stringify({
                error: "הרשמה זמנית אינה זמינה. נסו שוב בעוד כמה דקות.",
              }), {
                status: 503,
                headers: { "Content-Type": "application/json" },
              });
            }
            return new Response(JSON.stringify({ emailConfirmationRequired: true }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          return originalFetch(input, init);
        };
      })();`,
    });
    await checkViewport(browser.client, `http://127.0.0.1:${port}`, {
      name: "phone-390x844",
      width: 390,
      height: 844,
      mobile: true,
    });
    await checkViewport(browser.client, `http://127.0.0.1:${port}`, {
      name: "desktop-1440x1000",
      width: 1440,
      height: 1000,
      mobile: false,
    });
  } finally {
    await browser?.close();
    await stopProcessGroup(server);
  }
}

run().catch((error) => {
  console.error(`[join-signup-browser-smoke] FAIL ${error.stack || error}`);
  process.exitCode = 1;
});
