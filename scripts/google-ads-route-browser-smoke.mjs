import { request as httpRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { get as httpsGet } from "node:https";
import { createServer as createNetServer } from "node:net";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const timeoutMs = 45_000;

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

function startProductionPreview(port) {
  const env = {
    ...process.env,
    PORT: String(port),
    BASE_PATH: "/",
    NODE_ENV: "production",
  };
  delete env.REPL_ID;
  const child = spawn(
    `${root}/artifacts/stepup/node_modules/.bin/vite`,
    ["preview", "--config", "vite.config.ts", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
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

async function stopProcessGroup(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 2_000);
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
      // The production preview server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}\n${child.logs()}`);
}

function startHttpsProxy(port, vitePort, certificate, key) {
  const server = createHttpsServer({ cert: certificate, key }, (request, response) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: vitePort,
      path: request.url,
      method: request.method,
      headers: { ...request.headers, host: `127.0.0.1:${vitePort}` },
    }, (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    });
    upstream.on("error", (error) => {
      response.writeHead(502, { "content-type": "text/plain" });
      response.end(`Local Vite proxy error: ${error.message}`);
    });
    request.pipe(upstream);
  });
  server.listen(port, "127.0.0.1");
  return server;
}

async function waitForHttps(port, server) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (server.exitCode !== null) {
      throw new Error(`StepUp Vite server exited:\n${server.logs()}`);
    }
    try {
      await new Promise((resolve, reject) => {
        const request = httpsGet({
          hostname: "127.0.0.1",
          servername: "stepupapp.co",
          port,
          path: "/",
          rejectUnauthorized: false,
        }, (response) => {
          response.resume();
          response.once("end", resolve);
        });
        request.once("error", reject);
      });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error(`Timed out waiting for local HTTPS app\n${server.logs()}`);
}

class CdpClient {
  #socket;
  #nextId = 1;
  #pending = new Map();
  requestUrls = [];

  constructor(url) {
    this.#socket = new WebSocket(url);
    this.#socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (!message.id) {
        if (message.method === "Network.requestWillBeSent") {
          this.requestUrls.push(message.params.request.url);
        }
        return;
      }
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
        result.result?.description
          || result.exceptionDetails.exception?.description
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

async function launchChromium(userDataDir) {
  const port = await createPort();
  const browser = spawn("/repl/tools/bin/chromium", [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--ignore-certificate-errors",
    "--host-resolver-rules=MAP stepupapp.co 127.0.0.1",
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
    throw new Error(`Chromium did not expose a page target:\n${browserLogs.join("").slice(-2_000)}`);
  }
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const browserClient = new CdpClient(version.webSocketDebuggerUrl);
  await browserClient.connect();

  async function connectPage(target) {
    const page = new CdpClient(target.webSocketDebuggerUrl);
    await page.connect();
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Network.enable");
    // The smoke test inspects the app's queued Google tag events without
    // contacting Google's tag, analytics, or advertising endpoints.
    await page.send("Network.setBlockedURLs", {
      urls: [
        "*googletagmanager.com/*",
        "*google-analytics.com/*",
        "*google.com/*",
        "*googleadservices.com/*",
        "*doubleclick.net/*",
      ],
    });
    return page;
  }

  const client = await connectPage(pageTarget);
  return {
    client,
    async newPage() {
      const { targetId } = await browserClient.send("Target.createTarget", { url: "about:blank" });
      const targetStartedAt = Date.now();
      let target;
      while (Date.now() - targetStartedAt < timeoutMs) {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = targets.find((candidate) => candidate.id === targetId);
        if (target?.webSocketDebuggerUrl) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!target?.webSocketDebuggerUrl) {
        throw new Error("Chromium did not expose the second tab");
      }
      return connectPage(target);
    },
    close: async () => {
      client.close();
      browserClient.close();
      await stopProcessGroup(browser);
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
    "JSON.stringify({ url: location.href, text: document.body?.innerText?.slice(0, 800) || '' })",
  ).catch(() => "{}");
  throw new Error(`Timed out waiting for ${label}; browser=${diagnostics}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function getApprovedPublicRoutes() {
  const source = await readFile(
    join(root, "artifacts/stepup/src/lib/google-ads.ts"),
    "utf8",
  );
  const allowlist = source.match(
    /const GOOGLE_ADS_TRACKING_ROUTES = new Set\(\[([\s\S]*?)\]\);/,
  );
  assert(allowlist, "Could not read the Google Ads public-route allowlist");

  const routes = [...allowlist[1].matchAll(/["'](\/[^"']*)["']/g)].map(
    ([, pathname]) => pathname,
  );
  assert(routes.length > 0, "The Google Ads public-route allowlist is empty");
  assert(
    new Set(routes).size === routes.length,
    "The Google Ads route allowlist contains duplicates",
  );
  assert(routes.includes("/"), "The Google Ads route allowlist must include the homepage");
  return routes;
}

function isGoogleMeasurementRequest(requestUrl) {
  try {
    const hostname = new URL(requestUrl).hostname.toLowerCase();
    return [
      "google.com",
      "google-analytics.com",
      "googleadservices.com",
      "doubleclick.net",
      "googletagmanager.com",
    ].some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function includesPrivateRouteData(requestUrl) {
  let decoded = requestUrl;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  return /private-google-ads-probe|clinical-google-ads-probe|\/dashboard|\/child\//i.test(decoded);
}

async function navigateSpa(client, pathname, label) {
  await client.evaluate(`(() => {
    history.pushState({}, "", ${JSON.stringify(pathname)});
    window.dispatchEvent(new PopStateEvent("popstate"));
  })()`);
  await waitForExpression(
    client,
    `location.pathname === ${JSON.stringify(new URL(pathname, "https://stepupapp.co").pathname)} || location.pathname === "/auth"`,
    `${label} route`,
  );
  // Let route effects and auth redirects settle before inspecting tag calls.
  await new Promise((resolve) => setTimeout(resolve, 250));
}

async function navigateDocument(client, baseUrl, pathname, label) {
  await client.send("Page.navigate", { url: `${baseUrl}${pathname}` });
  const expectedPath = new URL(pathname, baseUrl).pathname;
  await waitForExpression(
    client,
    `location.pathname === ${JSON.stringify(expectedPath)} || location.pathname === "/auth"`,
    `${label} production document route`,
  );
  await new Promise((resolve) => setTimeout(resolve, 350));
}

async function submitSuccessfulSignup(client, label) {
  await navigateSpa(client, "/join", `${label} signup page`);
  await waitForExpression(
    client,
    'Boolean(document.querySelector("#join-full-name") && document.querySelector("#join-email") && document.querySelector("#join-password"))',
    `${label} signup form`,
  );
  await client.evaluate(`(() => {
    const setValue = (selector, value) => {
      const input = document.querySelector(selector);
      if (!input) throw new Error("Signup input was not found: " + selector);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    setValue("#join-full-name", "Browser Smoke");
    setValue("#join-email", "ads-signup-smoke@example.invalid");
    setValue("#join-password", "browser-smoke-not-a-real-password");
    document.querySelector('[data-testid="select-profession"]')?.click();
  })()`);
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[role="listbox"][data-state="open"] [role="option"]\'))',
    `${label} profession options`,
  );
  await client.evaluate(`(() => {
    const option = [...document.querySelectorAll('[role="listbox"][data-state="open"] [role="option"]')]
      .find((node) => node.textContent?.trim() === "קלינאות תקשורת");
    if (!option) throw new Error("Signup profession option was not found");
    option.click();
  })()`);
  await waitForExpression(
    client,
    'document.querySelector(\'[data-testid="select-profession"]\')?.textContent?.includes("קלינאות תקשורת")',
    `${label} selected profession`,
  );
  await client.evaluate('document.querySelector(\'[data-testid="button-submit"]\')?.click()');
  await waitForExpression(
    client,
    'document.body.innerText.includes("בדקו את תיבת הדואר")',
    `${label} signup success`,
  );
}

async function getAdsCalls(client) {
  return client.evaluate(`(() => ({
    url: location.href,
    consent: localStorage.getItem("stepup_google_ads_consent_v1"),
    hasTagScript: Boolean(document.getElementById("stepup-google-ads-script")),
    calls: window.dataLayer || [],
  }))()`);
}

async function installSignupApiMock(client) {
  await client.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__googleAdsSignupRequestCount = 0;
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (input, init = {}) => {
        const url = typeof input === "string" ? input : input?.url || "";
        if (new URL(url, location.href).pathname === "/api/join-request") {
          window.__googleAdsSignupRequestCount += 1;
          return new Response(JSON.stringify({ emailConfirmationRequired: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return originalFetch(input, init);
      };
    })();`,
  });
}

function getPageViews(calls) {
  return calls.filter((call) => call[0] === "event" && call[1] === "page_view");
}

function privateProbePresent(calls) {
  const serialized = JSON.stringify(calls);
  return serialized.includes("private-google-ads-probe")
    || serialized.includes("clinical-google-ads-probe")
    || serialized.includes("/dashboard")
    || serialized.includes("/child/");
}

function expectedPageView(pathname) {
  return [
    "event",
    "page_view",
    {
      page_location: `https://stepupapp.co${pathname}`,
      page_path: pathname,
    },
  ];
}

async function run() {
  const approvedPublicRoutes = await getApprovedPublicRoutes();
  const workDirectory = await mkdtemp(join(tmpdir(), "stepup-google-ads-browser-"));
  const certificatePath = join(workDirectory, "cert.pem");
  const keyPath = join(workDirectory, "key.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath,
    "-out", certificatePath,
    "-days", "1",
    "-subj", "/CN=stepupapp.co",
    "-addext", "subjectAltName=DNS:stepupapp.co",
  ], { stdio: "ignore" });
  const certificate = await readFile(certificatePath);
  const key = await readFile(keyPath);
  const vitePort = await createPort();
  const httpsPort = await createPort();
  const server = startProductionPreview(vitePort);
  const proxy = startHttpsProxy(httpsPort, vitePort, certificate, key);
  let browser;
  try {
    await waitForHttp(`http://127.0.0.1:${vitePort}/`, server, "StepUp production preview");
    await waitForHttps(httpsPort, server);
    browser = await launchChromium(join(workDirectory, "chromium-profile"));

    const baseUrl = `https://stepupapp.co:${httpsPort}`;
    await installSignupApiMock(browser.client);
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/?email=private-google-ads-probe%40example.test#clinical-google-ads-probe`,
    });
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'aside[aria-labelledby="google-ads-consent-heading"] button\'))',
      "Google Ads consent on the public homepage",
    );

    const initialDeclinedHomepage = await getAdsCalls(browser.client);
    assert(
      !initialDeclinedHomepage.hasTagScript,
      "The Google Ads tag script loaded before consent was chosen",
    );
    assert(
      initialDeclinedHomepage.calls.length === 0,
      `Google Ads calls were queued before consent was chosen: ${JSON.stringify(initialDeclinedHomepage.calls)}`,
    );
    assert(
      !browser.client.requestUrls.some(isGoogleMeasurementRequest),
      "A Google Ads endpoint was requested before consent was chosen",
    );

    await browser.client.evaluate(`(() => {
      const button = [...document.querySelectorAll("button")]
        .find((candidate) => candidate.textContent?.includes("לדחות Google Ads"));
      if (!button) throw new Error("Google Ads decline button was not found");
      button.click();
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const declinedHomepage = await getAdsCalls(browser.client);
    assert(
      declinedHomepage.consent === "rejected",
      "Declining Google Ads did not persist the rejected choice",
    );
    assert(
      !declinedHomepage.hasTagScript,
      "The Google Ads tag script loaded after consent was declined",
    );
    assert(
      declinedHomepage.calls.length === 0,
      `Google Ads calls were queued after consent was declined: ${JSON.stringify(declinedHomepage.calls)}`,
    );
    assert(
      !browser.client.requestUrls.some(isGoogleMeasurementRequest),
      "A Google Ads endpoint was requested after consent was declined",
    );

    await browser.close();
    browser = await launchChromium(join(workDirectory, "chromium-accepted-profile"));
    await installSignupApiMock(browser.client);
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/?email=private-google-ads-probe%40example.test#clinical-google-ads-probe`,
    });
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'aside[aria-labelledby="google-ads-consent-heading"] button\'))',
      "Google Ads consent in a fresh accepted-consent browser profile",
    );

    await browser.client.evaluate(`(() => {
      const button = [...document.querySelectorAll("button")]
        .find((candidate) => candidate.textContent?.includes("לאשר Google Ads"));
      if (!button) throw new Error("Google Ads consent button was not found");
      button.click();
    })()`);
    await waitForExpression(
      browser.client,
      '(window.dataLayer || []).filter((call) => call[0] === "event" && call[1] === "page_view").length === 1',
      "the sanitized public homepage page view",
    );
    const initialHomepage = await getAdsCalls(browser.client);
    const initialHomepagePageViews = getPageViews(initialHomepage.calls);
    assert(
      initialHomepagePageViews.length === 1,
      "Consent should produce exactly one homepage page view",
    );
    assert(
      JSON.stringify(initialHomepagePageViews[0]) === JSON.stringify(expectedPageView("/")),
      `Homepage page view was not sanitized: ${JSON.stringify(initialHomepagePageViews[0])}`,
    );
    assert(
      !privateProbePresent(initialHomepage.calls),
      "The homepage query or fragment was included in Google Ads calls",
    );

    const privateRoutes = [
      [
        "/dashboard?therapist=private-google-ads-probe%40example.test#clinical-google-ads-probe",
        "authenticated therapist dashboard",
      ],
      [
        "/child/clinical-google-ads-probe?patient=private-google-ads-probe%40example.test#clinical-notes",
        "clinical child record",
      ],
      [
        "/auth?returnTo=%2Fdashboard%3Femail%3Dprivate-google-ads-probe%2540example.test",
        "authentication page with a private return path",
      ],
    ];
    for (const [pathname, label] of privateRoutes) {
      await navigateDocument(browser.client, baseUrl, pathname, label);
      const state = await getAdsCalls(browser.client);
      const events = state.calls.filter((call) => call[0] === "event");
      assert(
        events.length === 0,
        `Google Ads received an event after loading the ${label} directly from the production server: ${JSON.stringify(events)}`,
      );
      assert(
        !privateProbePresent(state.calls),
        `A private route or its URL data was included in Google Ads calls after loading the ${label} directly`,
      );
    }

    const noisyPublicSuffix =
      "?email=private-google-ads-probe%40example.test&search=clinical-google-ads-probe#private";
    for (const pathname of approvedPublicRoutes) {
      const label = `approved public route ${pathname}`;
      const directPath = `${pathname}${noisyPublicSuffix}`;
      await navigateDocument(browser.client, baseUrl, directPath, label);
      const state = await getAdsCalls(browser.client);
      const events = state.calls.filter((call) => call[0] === "event");
      assert(
        JSON.stringify(events) === JSON.stringify([expectedPageView(pathname)]),
        `Direct ${label} did not send exactly its canonical page view: ${JSON.stringify(events)}`,
      );
      assert(
        !privateProbePresent(state.calls),
        `A query string, fragment, or private route appeared in Google Ads calls for direct ${label}`,
      );
    }

    await navigateDocument(
      browser.client,
      baseUrl,
      `/${noisyPublicSuffix}`,
      "public homepage after private production routes",
    );
    const homepage = await getAdsCalls(browser.client);
    const homepagePageViews = getPageViews(homepage.calls);
    assert(
      JSON.stringify(homepagePageViews) === JSON.stringify([expectedPageView("/")]),
      `The homepage page view was not sanitized after direct production route loads: ${JSON.stringify(homepagePageViews)}`,
    );

    for (const [pathname, label] of privateRoutes) {
      await navigateSpa(browser.client, pathname, label);
      const state = await getAdsCalls(browser.client);
      const events = state.calls.filter((call) => call[0] === "event");
      assert(
        JSON.stringify(events) === JSON.stringify(homepagePageViews),
        `Google Ads received an event while navigating to the ${label}: ${JSON.stringify(events)}`,
      );
      assert(
        !privateProbePresent(state.calls),
        `A private route or its URL data was included in Google Ads calls on the ${label}`,
      );
    }

    const spaPageViews = [...homepagePageViews];
    for (const pathname of approvedPublicRoutes) {
      const label = `approved public route ${pathname}`;
      await navigateSpa(browser.client, `${pathname}${noisyPublicSuffix}`, label);
      spaPageViews.push(expectedPageView(pathname));
      await waitForExpression(
        browser.client,
        `(window.dataLayer || []).filter((call) => call[0] === "event" && call[1] === "page_view").length === ${spaPageViews.length}`,
        `the sanitized ${label} page view`,
      );
      const state = await getAdsCalls(browser.client);
      const events = state.calls.filter((call) => call[0] === "event");
      assert(
        JSON.stringify(events) === JSON.stringify(spaPageViews),
        `In-app navigation to ${label} did not send only canonical public page views: ${JSON.stringify(events)}`,
      );
      assert(
        !privateProbePresent(state.calls),
        `A query string, fragment, or private route appeared in Google Ads calls after in-app navigation to ${label}`,
      );
    }

    assert(
      !browser.client.requestUrls.some((url) =>
        isGoogleMeasurementRequest(url) && includesPrivateRouteData(url),
      ),
      "A browser request sent private route data to a Google Ads endpoint",
    );

    const finalEvents = (await getAdsCalls(browser.client)).calls.filter(
      (call) => call[0] === "event",
    );
    const finalPageViews = getPageViews(finalEvents);
    const secondTab = await browser.newPage();
    try {
      await secondTab.send("Page.navigate", { url: `${baseUrl}/privacy` });
      await waitForExpression(
        secondTab,
        'Boolean(document.querySelector(\'button[aria-label="לכבות Google Ads"]\'))',
        "Google Ads consent controls in the second tab",
      );
      await secondTab.evaluate(`(() => {
        const button = document.querySelector('button[aria-label="לכבות Google Ads"]');
        if (!button) throw new Error("Google Ads revoke button was not found in the second tab");
        button.click();
      })()`);

      await waitForExpression(
        browser.client,
        '(window.dataLayer || []).some((call) => call[0] === "consent" && call[1] === "update" && call[2]?.ad_storage === "denied")',
        "the original tab to apply the cross-tab revocation",
      );
      const revokedState = await getAdsCalls(browser.client);
      const revokedEvents = revokedState.calls.filter((call) => call[0] === "event");
      assert(
        JSON.stringify(revokedEvents) === JSON.stringify(finalEvents),
        `The original tab queued an event after consent was revoked in the second tab: ${JSON.stringify(revokedEvents)}`,
      );

      await navigateSpa(browser.client, "/join?email=private-google-ads-probe%40example.test", "public join page after revocation");
      const afterRevokedNavigation = await getAdsCalls(browser.client);
      const eventsAfterRevocation = afterRevokedNavigation.calls.filter((call) => call[0] === "event");
      assert(
        JSON.stringify(eventsAfterRevocation) === JSON.stringify(finalEvents),
        `A public route restarted Google Ads measurement without renewed consent: ${JSON.stringify(eventsAfterRevocation)}`,
      );

      await submitSuccessfulSignup(browser.client, "revoked-consent");
      const signupAfterRevocation = await getAdsCalls(browser.client);
      const conversionsAfterRevocation = signupAfterRevocation.calls.filter(
        (call) => call[0] === "event" && call[1] === "conversion",
      );
      assert(
        conversionsAfterRevocation.length === 0,
        `A successful signup queued a Google Ads conversion after cross-tab revocation: ${JSON.stringify(conversionsAfterRevocation)}`,
      );
      assert(
        await browser.client.evaluate("window.__googleAdsSignupRequestCount") === 1,
        "The signup after revocation did not reach the local success response",
      );

      await secondTab.evaluate(`(() => {
        const button = document.querySelector('button[aria-label="לאפשר Google Ads"]');
        if (!button) throw new Error("Google Ads accept button was not found in the second tab");
        button.click();
      })()`);
      await waitForExpression(
        browser.client,
        `(window.dataLayer || []).filter((call) => call[0] === "event" && call[1] === "page_view").length === ${finalPageViews.length + 1}`,
        "the original tab to resume measurement only after consent is accepted again",
      );
      const restoredState = await getAdsCalls(browser.client);
      const restoredEvents = restoredState.calls.filter((call) => call[0] === "event");
      assert(
        JSON.stringify(restoredEvents) === JSON.stringify([
          ...finalEvents,
          expectedPageView("/join"),
        ]),
        `The original tab did not resume with only the sanitized public page view after renewed consent: ${JSON.stringify(restoredEvents)}`,
      );

      await navigateSpa(browser.client, "/pricing", "leave the completed signup page");
      await submitSuccessfulSignup(browser.client, "renewed-consent");
      const signupAfterRenewal = await getAdsCalls(browser.client);
      const conversionsAfterRenewal = signupAfterRenewal.calls.filter(
        (call) => call[0] === "event" && call[1] === "conversion",
      );
      assert(
        JSON.stringify(conversionsAfterRenewal) === JSON.stringify([
          ["event", "conversion", {
            send_to: "AW-17767558143/SU5BCiepjr8dEP_Xn2hC",
          }],
        ]),
        `Renewed consent did not allow only the configured signup conversion: ${JSON.stringify(conversionsAfterRenewal)}`,
      );
      assert(
        await browser.client.evaluate("window.__googleAdsSignupRequestCount") === 2,
        "The signup after renewed consent did not reach the local success response",
      );
    } finally {
      secondTab.close();
    }

    console.log(
      `[google-ads-route-browser-smoke] PASS build=production consent=declined_no_tracking,accepted approved_routes=${approvedPublicRoutes.length} cross_tab_revoke=blocked_signup_conversion cross_tab_reaccept=one_signup_conversion private_routes=${privateRoutes.length} private_url_leak=false`,
    );
  } finally {
    browser?.close && await browser.close();
    await new Promise((resolve) => proxy.close(resolve));
    await stopProcessGroup(server);
    await rm(workDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
}

run().catch((error) => {
  console.error(`[google-ads-route-browser-smoke] FAIL ${error.stack || error}`);
  process.exitCode = 1;
});
