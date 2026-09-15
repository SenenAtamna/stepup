import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import process from "node:process";

const defaultTimeoutMs = 30_000;
const sourceFiles = [
  "artifacts/stepup/src/lib/analytics.ts",
  "artifacts/stepup/src/pages/Index.tsx",
  "artifacts/stepup/src/pages/Join.tsx",
  "artifacts/stepup/src/pages/Auth.tsx",
];

const routeChecks = [
  {
    name: "landing CTA",
    path: "/",
    readyExpression:
      'document.querySelector("button") && document.body.innerText.includes("פתיחת חשבון חינמי")',
    actionExpression: `(() => {
      const button = [...document.querySelectorAll("button")].find((candidate) =>
        candidate.textContent?.includes("פתיחת חשבון חינמי"),
      );
      if (!button) throw new Error("Landing signup CTA was not found");
      button.click();
    })()`,
    event: {
      name: "landing_cta_click",
      data: { location: "hero", destination: "signup" },
    },
    expectedPath: "/join",
  },
  {
    name: "signup validation rejection",
    path: "/join",
    readyExpression: 'document.querySelector("#join-full-name")',
    actionExpression: `(() => {
      const setValue = (selector, value) => {
        const input = document.querySelector(selector);
        if (!input) throw new Error(\`Signup field not found: \${selector}\`);
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set;
        setter?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setValue("#join-full-name", "Analytics Smoke");
      setValue("#join-email", "analytics-smoke-invalid@example.invalid");
      setValue("#join-phone", "050-1234567");
      setValue("#join-password", "not-a-real-password");
      setValue("#join-password-confirmation", "not-a-real-password");
      const submit = document.querySelector('form button[type="submit"]');
      if (!submit) throw new Error("Signup submit button was not found");
      submit.click();
    })()`,
    event: {
      name: "signup_failed",
      data: { stage: "validation", reason: "missing_profession" },
    },
    expectedPath: "/join",
  },
  {
    name: "login rejected credentials",
    path: "/auth",
    readyExpression:
      'document.querySelector("#login-id") && document.querySelector("#login-password")',
    actionExpression: `(() => {
      const setValue = (selector, value) => {
        const input = document.querySelector(selector);
        if (!input) throw new Error(\`Login field not found: \${selector}\`);
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set;
        setter?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setValue("#login-id", "analytics-smoke-invalid@example.invalid");
      setValue("#login-password", "definitely-not-a-real-password");
      const submit = document.querySelector('form button[type="submit"]');
      if (!submit) throw new Error("Login submit button was not found");
      submit.click();
    })()`,
    events: [
      { name: "login_started", data: { location: "auth_form" } },
      { name: "login_failed", data: { reason: "invalid_or_rejected" } },
    ],
    expectedPath: "/auth",
  },
];

function renderUrl(baseUrl, pathname) {
  return new URL(pathname, `${baseUrl.replace(/\/+$/, "")}/`).toString();
}

function describeEvent(event) {
  return `${event.name} ${JSON.stringify(event.data)}`;
}

function observedEventNames(events) {
  return [
    ...new Set(
      events
        .map((event) => event?.name)
        .filter((name) => typeof name === "string" && name.length > 0),
    ),
  ];
}

function formatEvidence(check, events) {
  const eventNames = observedEventNames(events);
  return `[production-analytics-smoke] EVIDENCE route=${check.path} check="${check.name}" observed_events=${eventNames.join(",") || "none"}`;
}

export function staleBundleFailure(baseUrl, details) {
  return [
    `[production-analytics-smoke] REPUBLISH REQUIRED: the published StepUp bundle at ${baseUrl} did not record ${details}.`,
    "[production-analytics-smoke] The live deployment is serving a stale bundle or one without the current analytics instrumentation.",
    "[production-analytics-smoke] Publish the current StepUp build, then rerun the production analytics smoke check.",
  ].join("\n");
}

export function assertSourceInstrumentation(sourceText) {
  const required = [
    ['artifacts/stepup/src/pages/Index.tsx', 'trackEvent("landing_cta_click"'],
    ['artifacts/stepup/src/pages/Join.tsx', 'trackEvent("signup_failed"'],
    ['artifacts/stepup/src/pages/Auth.tsx', 'trackEvent("login_started"'],
    ['artifacts/stepup/src/pages/Auth.tsx', 'trackEvent("login_failed"'],
  ];

  const missing = required
    .filter(([, marker]) => !sourceText.includes(marker))
    .map(([file]) => file);
  if (missing.length > 0) {
    throw new Error(
      `Current source is missing the analytics instrumentation expected by the production smoke check: ${[
        ...new Set(missing),
      ].join(", ")}`,
    );
  }
}

function createPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else resolve(address.port);
      });
    });
  });
}

function waitForHttp(url, timeoutMs = defaultTimeoutMs) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        const response = await fetch(url);
        if (response.ok) {
          resolve(await response.json());
          return;
        }
      } catch {
        // Chromium has not opened its debugging endpoint yet.
      }
      if (Date.now() - startedAt >= timeoutMs) {
        reject(new Error(`Timed out waiting for ${url}`));
        return;
      }
      setTimeout(poll, 100);
    };
    void poll();
  });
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
      if (message.error) {
        pending.reject(new Error(message.error.message));
      } else {
        pending.resolve(message.result);
      }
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
      throw new Error(result.exceptionDetails.text || "Browser evaluation failed");
    }
    return result.result?.value;
  }

  close() {
    this.#socket.close();
  }
}

async function waitForExpression(client, expression, label, timeoutMs = defaultTimeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      if (await client.evaluate(expression)) return;
    } catch {
      // The page can be between route transitions while React is mounting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function readEvents(client) {
  return client.evaluate(
    "JSON.parse(JSON.stringify(window.__stepupAnalyticsSmokeEvents || []))",
  );
}

function eventMatches(actual, expected) {
  return (
    actual?.name === expected.name &&
    Object.entries(expected.data).every(([key, value]) => actual.data?.[key] === value)
  );
}

function assertEvents(actual, expected, routeName, baseUrl) {
  let cursor = 0;
  for (const expectedEvent of expected) {
    const index = actual.findIndex(
      (candidate, candidateIndex) =>
        candidateIndex >= cursor && eventMatches(candidate, expectedEvent),
    );
    if (index === -1) {
      throw new Error(
        staleBundleFailure(
          baseUrl,
          `${describeEvent(expectedEvent)} during ${routeName}`,
        ),
      );
    }
    cursor = index + 1;
  }
}

async function launchChromium() {
  const port = await createPort();
  const userDataDir = `/tmp/stepup-analytics-smoke-${process.pid}`;
  const browser = spawn(
    "/repl/tools/bin/chromium",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${port}`,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  browser.stderr.on("data", () => {});

  try {
    const targets = await waitForHttp(
      `http://127.0.0.1:${port}/json/list`,
    );
    const pageTarget = targets.find((target) => target.type === "page");
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("Chromium did not expose a page target");
    }
    const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.connect();
    return {
      browser,
      client,
      close: () => {
        client.close();
        browser.kill("SIGTERM");
      },
    };
  } catch (error) {
    browser.kill("SIGTERM");
    throw error;
  }
}

async function installSmokeHooks(client) {
  await client.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const events = [];
      Object.defineProperty(window, "__stepupAnalyticsSmokeEvents", {
        configurable: false,
        value: events,
      });
      let tracker = {
        track(name, data) {
          events.push({ name, data: data || {} });
        },
      };
      Object.defineProperty(window, "umami", {
        configurable: true,
        get() {
          return tracker;
        },
        set(nextTracker) {
          if (nextTracker && typeof nextTracker.track === "function") {
            const originalTrack = nextTracker.track.bind(nextTracker);
            nextTracker.track = (name, data) => {
              events.push({ name, data: data || {} });
              return originalTrack(name, data);
            };
          }
          tracker = nextTracker;
        },
      });
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = typeof input === "string" ? input : input?.url || "";
        if (url.includes("/auth/v1/token")) {
          return Promise.resolve(new Response(
            JSON.stringify({ error: "invalid_credentials", error_description: "Invalid login credentials" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          ));
        }
        return originalFetch(input, init);
      };
    })();`,
  });
  await client.send("Page.enable");
  await client.send("Runtime.enable");
}

async function runSmoke(baseUrl) {
  const sourceText = (
    await Promise.all(sourceFiles.map((file) => readFile(file, "utf8")))
  ).join("\n");
  assertSourceInstrumentation(sourceText);

  const browser = await launchChromium();
  const evidence = [];
  try {
    await installSmokeHooks(browser.client);

    for (const check of routeChecks) {
      try {
        await browser.client.send("Page.navigate", {
          url: renderUrl(baseUrl, check.path),
        });
        await waitForExpression(
          browser.client,
          check.readyExpression,
          `${check.name} page`,
        );
        const eventsBeforeAction = await readEvents(browser.client);
        await browser.client.evaluate(check.actionExpression);

        if (check.expectedPath) {
          await waitForExpression(
            browser.client,
            `window.location.pathname === ${JSON.stringify(check.expectedPath)}`,
            `${check.name} navigation`,
          );
        }

        if (check.name === "login rejected credentials") {
          await waitForExpression(
            browser.client,
            'document.body.innerText.includes("פרטי הכניסה שגויים") || document.body.innerText.includes("Invalid login credentials")',
            "login rejection",
          );
        }

        const actualEvents = await readEvents(browser.client);
        const expectedEvents = check.events || [check.event];
        assertEvents(actualEvents, expectedEvents, check.name, baseUrl);
        const checkEvidence = formatEvidence(
          check,
          actualEvents.slice(eventsBeforeAction.length),
        );
        evidence.push(checkEvidence);
        console.log(checkEvidence);
        console.log(`[production-analytics-smoke] PASS ${check.name}`);
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes("REPUBLISH REQUIRED")
        ) {
          throw error;
        }
        throw new Error(
          staleBundleFailure(
            baseUrl,
            `the ${check.path} route did not complete the current ${check.name} check (${error instanceof Error ? error.message : String(error)})`,
          ),
        );
      }
    }
  } finally {
    browser.close();
  }
  return evidence;
}

const baseUrl = process.env.STEPUP_PRODUCTION_URL;
if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (!baseUrl) {
    console.error(
      "[production-analytics-smoke] BLOCKED: STEPUP_PRODUCTION_URL is required; refusing to guess a published URL.",
    );
    process.exitCode = 2;
  } else {
    try {
      new URL(baseUrl);
      await runSmoke(baseUrl);
      console.log("[production-analytics-smoke] PASS published StepUp analytics");
    } catch (error) {
      console.error(
        error instanceof Error ? error.message : String(error),
      );
      process.exitCode = 1;
    }
  }
}