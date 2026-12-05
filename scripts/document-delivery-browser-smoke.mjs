import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { readdir, readFile, unlink } from "node:fs/promises";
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
const SESSION_SECRET = process.env.SESSION_SECRET ?? "";
const hasEnv = Boolean(
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    APPLICATION_SUPABASE_URL &&
    TEST_PROJECT_REF &&
    SESSION_SECRET,
);
const RUN_TAG = `document_browser_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const timeoutMs = 60_000;
const BUCKET = "child-documents";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const anonHeaders = { apikey: ANON_KEY, "Content-Type": "application/json" };

function requiredEnv() {
  if (!hasEnv) {
    throw new Error(
      "Document delivery browser smoke requires isolated SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY, SUPABASE_TEST_PROJECT_REF, the StepUp application URL, and SESSION_SECRET",
    );
  }
  assertIsolatedTestProject(
    SUPABASE_URL,
    APPLICATION_SUPABASE_URL,
    TEST_PROJECT_REF,
  );
}

function createPort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

function startService(label, command, args, env) {
  const child = spawn(command, args, {
    cwd: root,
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

function stopService(child) {
  if (!child || child.exitCode !== null) return Promise.resolve();
  const stopProcessGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      child.kill(signal);
    }
  };
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      stopProcessGroup("SIGKILL");
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    stopProcessGroup("SIGTERM");
  });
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
      const address = server.address();
      resolve({
        server,
        port: address.port,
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

async function createConfirmedUser() {
  const email = `${RUN_TAG}@stepupapp.co`;
  const password = `Pw_${RUN_TAG.slice(-30)}!`;
  const created = await requestJson(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!created.response.ok || !created.json?.id) {
    throw new Error(`Failed to create smoke user: ${created.response.status} ${JSON.stringify(created.json)}`);
  }
  const signedIn = await requestJson(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: anonHeaders,
    body: JSON.stringify({ email, password }),
  });
  if (!signedIn.response.ok || !signedIn.json?.access_token) {
    throw new Error(`Failed to sign in smoke user: ${signedIn.response.status} ${JSON.stringify(signedIn.json)}`);
  }
  return { id: created.json.id, email, password, token: signedIn.json.access_token };
}

async function patchProfile(userId) {
  const result = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      full_name: `בדיקת מסירת מסמך ${RUN_TAG}`,
      profession: "ריפוי בעיסוק",
      subscription_status: "active",
      payment_exempt: true,
      is_admin: false,
    }),
  });
  if (!result.ok) throw new Error(`Failed to activate smoke user: ${result.status} ${await result.text()}`);
}

async function insertRow(table, row) {
  const result = await requestJson(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!result.response.ok || !Array.isArray(result.json) || !result.json[0]) {
    throw new Error(`Failed to seed ${table}: ${result.response.status} ${JSON.stringify(result.json)}`);
  }
  return result.json[0];
}

async function deleteRows(table, filter) {
  await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  }).catch(() => undefined);
}

async function updateRow(table, filter, values) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify(values),
  });
  if (!response.ok) throw new Error(`Failed to update ${table}: ${response.status} ${await response.text()}`);
}

async function deleteStorageObject(storagePath) {
  await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${storagePath}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

async function deleteUser(userId) {
  await deleteRows("profiles", `id=eq.${userId}`);
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

function deriveToken(deliveryId, version) {
  return createHmac("sha256", SESSION_SECRET)
    .update(`document-delivery:${deliveryId}:${version}`)
    .digest("base64url");
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function seedDelivery({ reportId, childId, therapistId, email, storagePath, fileName, expired = false }) {
  const id = randomUUID();
  // retryDocumentDelivery treats a missing/zero version as version 1 before
  // incrementing it, so a failed delivery receives version 2 on retry.
  const tokenVersion = expired ? 1 : 2;
  const token = deriveToken(id, tokenVersion);
  await insertRow("document_deliveries", {
    id,
    report_id: reportId,
    child_id: childId,
    therapist_id: therapistId,
    recipient_email: email,
    storage_path: storagePath,
    file_name: fileName,
    token_version: expired ? 1 : 1,
    token_hash: expired ? hashToken(token) : hashToken("not-the-retry-token"),
    token_expires_at: new Date(expired ? Date.now() - 60_000 : Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    status: expired ? "sent" : "failed",
    attempts: expired ? 1 : 3,
    sent_at: new Date().toISOString(),
    redeemed_at: null,
  });
  return { id, token };
}

async function callDocx(baseUrl, reportId, token) {
  const result = await requestJson(`${baseUrl}/api/iep-docx`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ reportId }),
  });
  if (!result.response.ok || !result.json?.signedUrl) {
    throw new Error(`Failed to create the smoke DOCX: ${result.response.status} ${JSON.stringify(result.json)}`);
  }
  return result.json;
}

async function waitForFile(path) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      await readFile(path, "utf8");
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`Timed out waiting for captured email at ${path}`);
}

class CdpClient {
  #socket;
  #nextId = 1;
  #pending = new Map();
  #listeners = new Map();

  constructor(url) {
    this.#socket = new WebSocket(url);
    this.#socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (!message.id) {
        for (const listener of this.#listeners.get(message.method) ?? []) listener(message.params);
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

  on(method, listener) {
    const listeners = this.#listeners.get(method) ?? [];
    listeners.push(listener);
    this.#listeners.set(method, listeners);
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
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Browser evaluation failed");
    return result.result?.value;
  }

  close() {
    this.#socket.close();
  }
}

async function launchChromium(downloadPath) {
  const port = await createPort();
  const userDataDir = `/tmp/stepup-document-browser-${process.pid}`;
  const browser = spawn("/repl/tools/bin/chromium", [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
  ], { stdio: ["ignore", "ignore", "pipe"] });
  browser.stderr.on("data", () => {});
  const startedAt = Date.now();
  let targets = [];
  while (Date.now() - startedAt < timeoutMs) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const pageTarget = targets.find((target) => target.type === "page");
  if (!pageTarget?.webSocketDebuggerUrl) {
    browser.kill("SIGTERM");
    throw new Error("Chromium did not expose a page target");
  }
  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Browser.setDownloadBehavior", {
    behavior: "allow",
    downloadPath,
  }).catch(() => client.send("Page.setDownloadBehavior", {
    behavior: "allow",
    downloadPath,
  }));
  return {
    browser,
    client,
    close: () => {
      client.close();
      browser.kill("SIGTERM");
    },
  };
}

async function waitForExpression(client, expression, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      if (await client.evaluate(expression)) return;
    } catch {
      // React may be between route transitions.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: window.location.href, text: document.body?.innerText?.slice(0, 1200) || '' })",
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

async function waitForDownload(downloadPath) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const files = await readdir(downloadPath).catch(() => []);
    const completed = files.filter((file) => !file.endsWith(".crdownload"));
    if (completed.length > 0) return `${downloadPath}/${completed[0]}`;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for the Word download");
}

async function runSmoke() {
  requiredEnv();
  const captureFile = `/tmp/stepup-document-delivery-email-${RUN_TAG}.json`;
  const downloadPath = `/tmp/stepup-document-delivery-download-${process.pid}`;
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
      EMAIL_DELIVERY_TEST_MODE: "1",
      EMAIL_DELIVERY_CAPTURE_FILE: captureFile,
      DISABLE_DOCUMENT_DELIVERY_RECOVERY: "1",
      MAIL_FROM: "StepUp Browser Smoke <smoke@stepupapp.co>",
    },
  );

  let fixture;
  let browser;
  let storagePath;
  try {
    await waitForHttp(`${baseUrl}/`, vite, "StepUp Vite");
    await waitForHttp(`${baseUrl}/api/healthz`, api, "StepUp API");
    fixture = await createConfirmedUser();
    await patchProfile(fixture.id);
    const child = await insertRow("children", {
      therapist_id: fixture.id,
      name: `ילד בדיקת מסירה ${RUN_TAG}`,
      gender: "זכר",
      age: 8,
      diagnosis: "בדיקת מסמך",
      background: "נוצר על ידי בדיקת דפדפן ויימחק בסיומה",
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "דורש חיזוק",
      social_status: "תקין",
      cognitive_status: "תקין",
      adl_status: "תקין",
    });
    fixture.childId = child.id;
    const report = await insertRow("ai_reports", {
      child_id: child.id,
      therapist_id: fixture.id,
      type: "iep",
      title: `תל"א בדיקת מסירה ${RUN_TAG}`,
      content: {
        school_year: "2026-2027",
        summary: "תוכנית בדיקה למסירה מאובטחת.",
        strengths_and_successes: ["שיתוף פעולה"],
        present_level: "מתפקד היטב בסביבה מוכרת.",
        goals: [{
          description: "חיזוק מוטוריקה עדינה",
          category: "מוטוריקה",
          indicators: ["ישתמש בכלי כתיבה"],
          strategies: ["תרגול מודרך"],
          timeline: "במהלך שנת הלימודים",
        }],
        recommendations: ["להמשיך תרגול קצר ועקבי"],
        parent_recommendations: ["לתרגל בבית במשחק"],
      },
    });
    fixture.reportId = report.id;
    const docx = await callDocx(baseUrl, report.id, fixture.token);
    storagePath = docx.storagePath;
    if (!storagePath || docx.fileName === undefined) throw new Error("DOCX response did not include storage metadata");
    const storedDocument = await fetch(docx.signedUrl);
    if (!storedDocument.ok || !(storedDocument.headers.get("content-type") ?? "").includes("application/vnd.openxmlformats")) {
      throw new Error("The generated smoke document was not a Word file");
    }
    const documentBytes = new Uint8Array(await storedDocument.arrayBuffer());
    if (documentBytes[0] !== 0x50 || documentBytes[1] !== 0x4b) throw new Error("The generated smoke document was not a DOCX archive");

    const delivery = await seedDelivery({
      reportId: report.id,
      childId: child.id,
      therapistId: fixture.id,
      email: fixture.email,
      storagePath,
      fileName: docx.fileName,
    });
    const retry = await requestJson(`${baseUrl}/api/document-deliveries/${report.id}/retry`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fixture.token}` },
    });
    if (!retry.response.ok) throw new Error(`Failed to queue the smoke email: ${retry.response.status} ${JSON.stringify(retry.json)}`);
    await waitForFile(captureFile);
    const captured = JSON.parse(await readFile(captureFile, "utf8"));
    const recipients = Array.isArray(captured.body?.to)
      ? captured.body.to.map((recipient) => String(recipient).trim().toLowerCase())
      : [];
    if (!recipients.includes(fixture.email.toLowerCase())) {
      throw new Error("The captured email did not belong to the browser-smoke fixture");
    }
    const emailText = String(captured.body?.text ?? "");
    const linkMatch = emailText.match(/https?:\/\/\S+\/document-download\?token=\S+/);
    if (!linkMatch) throw new Error("The captured email did not contain a document link");
    const emailUrl = new URL(linkMatch[0]);
    if (emailUrl.origin !== new URL(baseUrl).origin || emailUrl.pathname !== "/document-download") {
      throw new Error(`The email link did not point to the current StepUp origin: ${emailUrl.origin}${emailUrl.pathname}`);
    }
    if (emailUrl.hostname.endsWith(".replit.dev") || emailUrl.hostname.endsWith(".replit.app")) {
      throw new Error("The document email link pointed to a Replit preview host");
    }
    if (emailUrl.searchParams.get("token") !== delivery.token) throw new Error("The email link token did not match the issued delivery token");

    browser = await launchChromium(downloadPath);
    await browser.client.send("Page.navigate", { url: emailUrl.toString() });
    await waitForExpression(
      browser.client,
      'window.location.pathname === "/auth" && Boolean(document.querySelector("#login-id") && document.querySelector("#login-password"))',
      "the login page opened from the email link",
    );
    const returnTo = await browser.client.evaluate("new URLSearchParams(window.location.search).get('returnTo') || ''");
    const returnToHasTokenMarker = await browser.client.evaluate(
      "(() => { const value = new URLSearchParams(window.location.search).get('returnTo') || ''; return { keys: [...new URLSearchParams(window.location.search).keys()], length: value.length, hasTokenMarker: value.includes('token=') }; })()",
    );
    let returnToUrl;
    try {
      returnToUrl = new URL(returnTo, baseUrl);
    } catch {
      returnToUrl = null;
    }
    if (
      returnToUrl?.pathname !== "/document-download" ||
      hashToken(returnToUrl.searchParams.get("token") || "") !== hashToken(delivery.token)
    ) {
      throw new Error(
        `The unauthenticated email flow did not preserve the document token (authQueryKeys=${returnToHasTokenMarker.keys.join(",")}, returnToLength=${returnToHasTokenMarker.length}, returnToHasTokenMarker=${returnToHasTokenMarker.hasTokenMarker}, returnToPath=${returnToUrl?.pathname ?? "missing"}, tokenPresent=${Boolean(returnToUrl?.searchParams.get("token"))}, tokenMatches=${hashToken(returnToUrl?.searchParams.get("token") || "") === hashToken(delivery.token)})`,
      );
    }
    await browser.client.evaluate(setInputExpression("#login-id", fixture.email));
    await browser.client.evaluate(setInputExpression("#login-password", fixture.password));
    await browser.client.evaluate('document.querySelector("form button[type=\\"submit\\"]")?.click()');
    await waitForExpression(
      browser.client,
      'window.location.pathname === "/document-download" && document.body.innerText.includes("המסמך מוכן")',
      "the authenticated document preview",
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector("article")) && document.body.innerText.includes("תוכנית בדיקה")',
      "the rendered Word preview",
    );
    const downloadButton = await browser.client.evaluate(
      'Boolean([...document.querySelectorAll("button")].find((button) => button.innerText.includes("הורדת קובץ Word")))',
    );
    if (!downloadButton) throw new Error("The authenticated document page did not show an explicit download button");
    await browser.client.evaluate(
      '([...document.querySelectorAll("button")].find((button) => button.innerText.includes("הורדת קובץ Word")))?.click()',
    );
    const downloadedFile = await waitForDownload(downloadPath);
    const downloadedBytes = await readFile(downloadedFile);
    if (downloadedBytes[0] !== 0x50 || downloadedBytes[1] !== 0x4b) throw new Error("The download was not a Word document");
    console.log("[document-delivery-browser-smoke] PASS email link opened StepUp and requested authentication");
    console.log("[document-delivery-browser-smoke] PASS authenticated browser rendered the document and showed an explicit download button");
    console.log("[document-delivery-browser-smoke] PASS explicit download produced a DOCX file");

    await browser.client.send("Page.navigate", { url: emailUrl.toString() });
    await waitForExpression(
      browser.client,
      'document.body.innerText.includes("לא ניתן לפתוח את המסמך") && document.body.innerText.includes("הקישור אינו תקף או שפג תוקפו")',
      "the already-redeemed recovery message",
    );
    console.log("[document-delivery-browser-smoke] PASS an already-used token showed a clear recovery message");

    const expiredToken = deriveToken(delivery.id, 1);
    await updateRow("document_deliveries", `id=eq.${delivery.id}`, {
      token_version: 1,
      token_hash: hashToken(expiredToken),
      token_expires_at: new Date(Date.now() - 60_000).toISOString(),
      status: "sent",
      redeemed_at: null,
    });
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/document-download?token=${encodeURIComponent(expiredToken)}`,
    });
    await waitForExpression(
      browser.client,
      'document.body.innerText.includes("לא ניתן לפתוח את המסמך") && document.body.innerText.includes("הקישור אינו תקף או שפג תוקפו")',
      "the expired-token recovery message",
    );
    console.log("[document-delivery-browser-smoke] PASS an expired token showed a clear recovery message");
  } finally {
    browser?.close();
    await stopService(api);
    await stopService(vite);
    await proxy.close();
    if (fixture) {
      if (fixture.childId) {
        await deleteRows("document_deliveries", `child_id=eq.${fixture.childId}`);
        await deleteRows("child_files", `child_id=eq.${fixture.childId}`);
        await deleteRows("ai_reports", `child_id=eq.${fixture.childId}`);
        await deleteRows("children", `id=eq.${fixture.childId}`);
      }
      if (storagePath) await deleteStorageObject(storagePath);
      await deleteUser(fixture.id);
    }
    await unlink(captureFile).catch(() => undefined);
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  try {
    await runSmoke();
    console.log("[document-delivery-browser-smoke] PASS secure document delivery browser flow");
  } catch (error) {
    console.error(`[document-delivery-browser-smoke] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}