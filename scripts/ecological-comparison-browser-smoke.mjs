import { createServer as createNetServer } from "node:net";
import { rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import process from "node:process";

const root = process.cwd();
const timeoutMs = 45_000;

function assert(condition, message) {
  if (!condition) throw new Error(message);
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

function hasExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

async function stopProcessGroup(child) {
  if (!child || hasExited(child)) return;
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
  if (!hasExited(child)) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

function startDevServer(port) {
  const env = {
    ...process.env,
    PORT: String(port),
    BASE_PATH: "/",
    VITE_SUPABASE_URL: "https://ecological-comparison.invalid",
    VITE_SUPABASE_ANON_KEY: "fixture-only-key",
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

async function waitForHttp(url, child) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (hasExited(child)) throw new Error(`StepUp dev server exited:\n${child.logs()}`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for StepUp dev server:\n${child.logs()}`);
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
      this.#socket.addEventListener("open", resolve, { once: true });
      this.#socket.addEventListener("error", reject, { once: true });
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

async function launchChromium() {
  const port = await createPort();
  const userDataDir = `/tmp/stepup-ecological-comparison-${process.pid}`;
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
  const logs = [];
  browser.stderr.on("data", (chunk) => {
    logs.push(String(chunk));
    if (logs.length > 30) logs.shift();
  });

  const startedAt = Date.now();
  let target;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = targets.find((item) => item.type === "page");
      if (target?.webSocketDebuggerUrl) break;
    } catch {
      // Chromium is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!target?.webSocketDebuggerUrl) {
    await stopProcessGroup(browser);
    await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
    throw new Error(`Chromium did not expose a page target:\n${logs.join("").slice(-2_000)}`);
  }

  const client = new CdpClient(target.webSocketDebuggerUrl);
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
      // The page may be navigating or React may still be mounting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: location.href, text: document.body?.innerText?.slice(0, 1200) || '' })",
  ).catch(() => "{}");
  throw new Error(`Timed out waiting for ${label}; browser=${diagnostics}`);
}

async function selectOption(client, selector, value) {
  const expression = `(() => {
    const select = document.querySelector(${JSON.stringify(selector)});
    if (!(select instanceof HTMLSelectElement)) throw new Error("Select not found: " + ${JSON.stringify(selector)});
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`;
  await client.evaluate(expression);
}

async function expectFreshComparison(client, marker) {
  await waitForExpression(
    client,
    `document.querySelector('[data-testid="eco-plan-comparison"]')?.textContent.includes(${JSON.stringify(marker)})`,
    `comparison for ${marker}`,
  );
  const selection = await client.evaluate(`(() => ({
    before: document.querySelector('[data-testid="select-comparison-before"]')?.value,
    after: document.querySelector('[data-testid="select-comparison-after"]')?.value,
    marker: document.querySelector('[data-testid="eco-plan-comparison"]')?.textContent.includes(${JSON.stringify(marker)})
  }))()`);
  assert(selection.marker, `Comparison did not show the new context ${marker}`);
  assert(selection.before.includes(`${marker}-middle`), `Base version was not reset for ${marker}: ${selection.before}`);
  assert(selection.after.includes(`${marker}-new`), `Compared version was not reset for ${marker}: ${selection.after}`);
}

async function run() {
  const port = await createPort();
  const server = startDevServer(port);
  let browser;
  try {
    const url = `http://127.0.0.1:${port}/src/__tests__/fixtures/ecological-comparison-browser.html`;
    await waitForHttp(url, server);
    browser = await launchChromium();
    await browser.client.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await browser.client.send("Page.navigate", { url });
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="eco-panel"]\')) && Boolean(document.querySelector(\'[data-testid="tab-eco-history"]\'))',
      "isolated ecological history fixture",
    );

    await browser.client.evaluate(`document.querySelector('[data-testid="tab-eco-history"]').click()`);
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="eco-plan-history"]\'))',
      "version history",
    );
    await browser.client.evaluate(`document.querySelector('[data-testid="eco-plan-history"] button[aria-expanded]').click()`);
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="eco-plan-comparison"]\'))',
      "initial version comparison",
    );
    const schoolYear = await browser.client.evaluate('document.querySelector(\'[data-testid="select-eco-year"]\').value');
    const initialContext = `browser-org-a-browser-child-a-${schoolYear}-beginning`;
    await selectOption(browser.client, '[data-testid="select-comparison-before"]', `${initialContext}-old`);
    await selectOption(browser.client, '[data-testid="select-comparison-after"]', `${initialContext}-new`);
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="eco-plan-comparison"]')?.textContent.includes(${JSON.stringify(initialContext)})`,
      "selected saved version pair",
    );

    const layout = await browser.client.evaluate(`(() => {
      const root = document.querySelector('[data-testid="eco-panel"]');
      const region = document.querySelector('[data-testid="eco-comparison-scroll-region"]');
      const table = region?.querySelector('table');
      const labels = [...document.querySelectorAll('label')].map((label) => label.innerText);
      return {
        viewportWidth: innerWidth,
        rootWidth: root?.getBoundingClientRect().width,
        rootScrollWidth: root?.scrollWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        regionWidth: region?.clientWidth,
        regionScrollWidth: region?.scrollWidth,
        regionTabIndex: region?.tabIndex,
        regionRole: region?.getAttribute('role'),
        regionLabel: region?.getAttribute('aria-label'),
        tableDirection: getComputedStyle(table).direction,
        tableMinimumWidth: table?.getBoundingClientRect().width,
        labels,
      };
    })()`);
    assert(layout.viewportWidth === 390, `Expected a 390px mobile viewport, got ${layout.viewportWidth}`);
    assert(layout.rootWidth <= layout.viewportWidth, `Ecological panel exceeds the mobile viewport: ${JSON.stringify(layout)}`);
    assert(layout.rootScrollWidth <= layout.viewportWidth, `Page content overflows the mobile viewport: ${JSON.stringify(layout)}`);
    assert(layout.documentScrollWidth <= layout.viewportWidth, `Document exceeds the mobile viewport: ${JSON.stringify(layout)}`);
    assert(layout.regionScrollWidth > layout.regionWidth, `Comparison table does not have a horizontal scroll area: ${JSON.stringify(layout)}`);
    assert(layout.regionTabIndex === 0, "Comparison scroll region is not keyboard focusable");
    assert(layout.regionRole === "region" && layout.regionLabel, "Comparison scroll region is missing an accessible role or name");
    assert(layout.tableDirection === "rtl", `Comparison table is not RTL: ${layout.tableDirection}`);
    assert(layout.labels.includes("הצגת שינויים בלבד"), "The changes-only filter is not visibly labeled");

    await browser.client.evaluate(`document.querySelector('[data-testid="eco-comparison-scroll-region"]').focus()`);
    const scrollBefore = await browser.client.evaluate(`document.querySelector('[data-testid="eco-comparison-scroll-region"]').scrollLeft`);
    await browser.client.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "ArrowLeft",
      code: "ArrowLeft",
      windowsVirtualKeyCode: 37,
    });
    await browser.client.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "ArrowLeft",
      code: "ArrowLeft",
      windowsVirtualKeyCode: 37,
    });
    const scrollAfter = await browser.client.evaluate(`document.querySelector('[data-testid="eco-comparison-scroll-region"]').scrollLeft`);
    assert(scrollAfter !== scrollBefore, `Keyboard arrow did not scroll the comparison table (scrollLeft ${scrollBefore} -> ${scrollAfter})`);

    await browser.client.evaluate(`(() => {
      const checkbox = document.querySelector('[data-testid="eco-plan-comparison"] input[type="checkbox"]');
      if (!checkbox) throw new Error("Changes-only checkbox not found");
      checkbox.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.querySelectorAll(\'[data-testid="eco-plan-comparison"] tr[data-change="unchanged"]\').length === 0',
      "changes-only table filter",
    );

    await browser.client.evaluate(`document.querySelector('[data-testid="switch-fixture-child"]').click()`);
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="plan-browser-org-a-browser-child-b-${schoolYear}-beginning-new"]'))`,
      "child context change",
    );
    assert(
      await browser.client.evaluate('!document.querySelector(\'[data-testid="eco-plan-comparison"]\')'),
      "Changing child left a stale comparison open",
    );
    await browser.client.evaluate(`document.querySelector('[data-testid="eco-plan-history"] button[aria-expanded]').click()`);
    await expectFreshComparison(browser.client, `browser-org-a-browser-child-b-${schoolYear}-beginning`);

    await browser.client.evaluate(`document.querySelector('[data-testid="switch-fixture-organization"]').click()`);
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="plan-browser-org-b-browser-child-b-${schoolYear}-beginning-new"]'))`,
      "organization context change",
    );
    assert(
      await browser.client.evaluate('!document.querySelector(\'[data-testid="eco-plan-comparison"]\')'),
      "Changing organization left a stale comparison open",
    );
    await browser.client.evaluate(`document.querySelector('[data-testid="eco-plan-history"] button[aria-expanded]').click()`);
    await expectFreshComparison(browser.client, `browser-org-b-browser-child-b-${schoolYear}-beginning`);

    await selectOption(browser.client, '[data-testid="select-eco-period"]', "end");
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="plan-browser-org-b-browser-child-b-${schoolYear}-end-new"]'))`,
      "school-term context change",
    );
    assert(
      await browser.client.evaluate('!document.querySelector(\'[data-testid="eco-plan-comparison"]\')'),
      "Changing school term left a stale comparison open",
    );
    await browser.client.evaluate(`document.querySelector('[data-testid="eco-plan-history"] button[aria-expanded]').click()`);
    await expectFreshComparison(browser.client, `browser-org-b-browser-child-b-${schoolYear}-end`);
    console.log("Ecological comparison browser smoke passed (390px viewport, keyboard, filtering, and context resets).");
  } finally {
    if (browser) await browser.close();
    await stopProcessGroup(server);
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
