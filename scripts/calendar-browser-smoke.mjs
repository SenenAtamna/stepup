import { createServer as createNetServer } from "node:net";
import { rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import process from "node:process";

const root = process.cwd();
const timeoutMs = 45_000;
const dbKey = "__stepupCalendarSmokeDb";
const userId = "calendar-smoke-therapist";
const childId = "calendar-smoke-child";
const occurrenceId = "calendar-smoke-occurrence";
const organizationId = "66666666-6666-4666-8666-666666666666";
const organizationChildId = "77777777-7777-4777-8777-777777777777";
const privateEventId = "88888888-8888-4888-8888-888888888888";
const organizationEventId = "99999999-9999-4999-8999-999999999999";
const privateUpdatedEventId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const organizationUpdatedEventId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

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
    VITE_SUPABASE_URL: "https://calendar-smoke.supabase.co",
    VITE_SUPABASE_ANON_KEY: "fixture-only-anon-key",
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

async function waitForHttp(url, child, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (hasExited(child)) throw new Error(`${label} exited:\n${child.logs()}`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${label}\n${child.logs()}`);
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
  const userDataDir = `/tmp/stepup-calendar-browser-${process.pid}`;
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
      // The page may be between navigation and React mounting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: location.href, text: document.body?.innerText?.slice(0, 5000) || '', dialog: document.querySelector('[role=dialog]')?.innerText || '' })",
  ).catch(() => "{}");
  throw new Error(`Timed out waiting for ${label}; browser=${diagnostics}`);
}

function fixtureBootstrap() {
  const seed = {
    userId,
    childId,
    occurrenceId,
    organizationId,
    organizationChildId,
    privateEventId,
    organizationEventId,
    privateUpdatedEventId,
    organizationUpdatedEventId,
    dbKey,
  };
  return `(() => {
    const seed = ${JSON.stringify(seed)};
    const dayLabels = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
    const dateKey = (date) => [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 3);
    const privateMeetingDate = new Date(pastDate);
    privateMeetingDate.setHours(11, 0, 0, 0);
    const organizationMeetingDate = new Date(pastDate);
    organizationMeetingDate.setHours(12, 0, 0, 0);
    const eventMetadata = (eventChildId, childType, eventOrganizationId) =>
      "__STEPUP_CALENDAR_EVENT_V1__:" + JSON.stringify({
        durationMinutes: 45,
        eventMode: "meeting",
        eventCategory: "family",
        childId: eventChildId,
        childType,
        organizationId: eventOrganizationId,
        participants: [],
        note: "",
      });
    const profile = {
      id: seed.userId,
      full_name: "מטפלת בדיקת יומן",
      profession: "ריפוי בעיסוק",
      subscription_status: "active",
      payment_exempt: false,
      is_admin: false,
      organization_id: seed.organizationId,
      organization_role: "therapist",
    };
    const child = {
      id: seed.childId,
      name: "ילד בדיקת יומן",
      gender: "זכר",
      age: 7,
      diagnosis: "בדיקת ממשק",
      therapist_id: seed.userId,
      created_at: new Date().toISOString(),
      organization_id: null,
      yearly_goals: [],
      schedule: [{
        day: dayLabels[pastDate.getDay()],
        startTime: "09:15",
        endTime: "10:00",
        occurrence_id: "calendar-smoke-slot",
      }],
    };
    const user = {
      id: seed.userId,
      aud: "authenticated",
      role: "authenticated",
      email: "calendar-smoke@example.invalid",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      created_at: new Date().toISOString(),
    };
    const storageKey = "sb-calendar-smoke-auth-token";
    if (!localStorage.getItem(storageKey)) {
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      localStorage.setItem(storageKey, JSON.stringify({
        access_token: "fixture-only-access-token",
        refresh_token: "fixture-only-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: expiresAt,
        user,
      }));
    }
    if (!localStorage.getItem(seed.dbKey)) {
      localStorage.setItem(seed.dbKey, JSON.stringify({
        profile,
        child,
        organizationChild: {
          id: seed.organizationChildId,
          name: "ילד ארגוני לבדיקת יומן",
          age: 6,
          created_at: new Date().toISOString(),
        },
        occurrenceDate: dateKey(pastDate),
        calendarEvents: [
          {
            id: seed.privateEventId,
            therapist_id: seed.userId,
            title: "פגישת בדיקה פרטית",
            type: "family",
            date: privateMeetingDate.toISOString(),
            description: eventMetadata(seed.childId, "private", null),
          },
          {
            id: seed.organizationEventId,
            therapist_id: seed.userId,
            title: "פגישת בדיקה ארגונית",
            type: "family",
            date: organizationMeetingDate.toISOString(),
            description: eventMetadata(
              seed.organizationChildId,
              "organization",
              seed.organizationId,
            ),
          },
          {
            id: seed.privateUpdatedEventId,
            therapist_id: seed.userId,
            title: "פגישה פרטית מעודכנת",
            type: "family",
            date: privateMeetingDate.toISOString(),
            description: eventMetadata(seed.childId, "private", null),
          },
          {
            id: seed.organizationUpdatedEventId,
            therapist_id: seed.userId,
            title: "פגישה ארגונית מעודכנת",
            type: "family",
            date: organizationMeetingDate.toISOString(),
            description: eventMetadata(
              seed.organizationChildId,
              "organization",
              seed.organizationId,
            ),
          },
        ],
        organizationLinkedCalendarEventIds: [seed.organizationEventId],
        occurrences: [],
        sessions: [{
          id: "calendar-smoke-linked-private-session",
          child_id: seed.childId,
          therapist_id: seed.userId,
          date: privateMeetingDate.toISOString(),
          observations: "תיעוד בדיקה",
          is_locked: false,
          calendar_event_id: seed.privateEventId,
          calendar_occurrence_id: null,
          children: { name: child.name },
        }],
        attendanceWrites: 0,
        sessionInsertCount: 0,
        sessionUpdateCount: 0,
      }));
    }
    window.__calendarSmokeRequests = [];
    const originalFetch = window.fetch.bind(window);
    window.__calendarSmokeOriginalFetch = originalFetch;
    const jsonResponse = (body, status = 200, headers = {}) => new Response(
      body === undefined ? null : JSON.stringify(body),
      { status, headers: { "Content-Type": "application/json", ...headers } },
    );
    window.fetch = async (input, init = {}) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(typeof input === "string" ? input : input.url, location.href);
      const method = (init.method || request?.method || "GET").toUpperCase();
      if (url.pathname === "/api/school-clinic/calendar-children" && method === "GET") {
        window.__calendarSmokeRequests.push({ method: "GET", path: url.pathname });
        const db = JSON.parse(localStorage.getItem(seed.dbKey));
        return jsonResponse({
          organization: { id: seed.organizationId, name: "מסגרת בדיקה" },
          children: [db.organizationChild],
          linkedCalendarEventIds: db.organizationLinkedCalendarEventIds,
        });
      }
      if (url.pathname === "/api/generate-smart-content" && method === "POST") {
        let bodyText = init.body;
        if (bodyText == null && request) bodyText = await request.clone().text();
        const payload = JSON.parse(bodyText || "{}");
        window.__calendarSmokeRequests.push({ method: "POST", path: url.pathname });
        return jsonResponse({ data: { note: payload.sessionDraft?.notes || "תיעוד בדיקת דפדפן" } });
      }
      if (url.hostname !== "calendar-smoke.supabase.co") {
        return globalThis.__calendarSmokeOriginalFetch(input, init);
      }
      let bodyText = init.body;
      if (bodyText == null && request) bodyText = await request.clone().text();
      window.__calendarSmokeRequests.push({ method, path: url.pathname });
      const db = JSON.parse(localStorage.getItem(seed.dbKey));
      const accept = new Headers(init.headers || request?.headers).get("Accept") || "";
      const singleOrList = (rows) => accept.includes("vnd.pgrst.object")
        ? jsonResponse(rows[0] || null)
        : jsonResponse(rows);
      const eqValue = (key) => {
        const value = url.searchParams.get(key);
        return value?.startsWith("eq.") ? value.slice(3) : value;
      };
      const persist = () => localStorage.setItem(seed.dbKey, JSON.stringify(db));

      if (url.pathname === "/auth/v1/user") return jsonResponse(user);
      if (url.pathname === "/auth/v1/settings") {
        return jsonResponse({ disable_signup: true, external: {} });
      }
      if (url.pathname === "/rest/v1/profiles") return singleOrList([db.profile]);
      if (url.pathname === "/rest/v1/organization_memberships") {
        return jsonResponse([{
          user_id: seed.userId,
          organization_id: seed.organizationId,
          organization_role: "therapist",
          status: "approved",
        }]);
      }
      if (url.pathname === "/rest/v1/children") {
        if (method === "GET") {
          const rows = eqValue("id") && eqValue("id") !== seed.childId ? [] : [db.child];
          return singleOrList(rows);
        }
        return jsonResponse([], 200);
      }
      if (url.pathname === "/rest/v1/calendar_events") return jsonResponse(db.calendarEvents);
      if (url.pathname === "/rest/v1/calendar_treatment_occurrences") {
        if (method === "GET") {
          const rows = db.occurrences.filter((row) =>
            (!eqValue("therapist_id") || row.therapist_id === eqValue("therapist_id")) &&
            (!eqValue("child_id") || row.child_id === eqValue("child_id")),
          );
          return jsonResponse(rows);
        }
        if (method === "POST") {
          const data = JSON.parse(bodyText || "[]");
          const candidate = Array.isArray(data) ? data[0] : data;
          let occurrence = db.occurrences.find((row) =>
            row.therapist_id === candidate.therapist_id &&
            row.child_id === candidate.child_id &&
            row.schedule_slot_id === candidate.schedule_slot_id &&
            row.occurrence_date === candidate.occurrence_date,
          );
          if (!occurrence) {
            occurrence = {
              ...candidate,
              id: seed.occurrenceId,
              attendance_status: "scheduled",
            };
            db.occurrences.push(occurrence);
            persist();
          }
          return singleOrList([occurrence]);
        }
      }
      if (url.pathname === "/rest/v1/sessions") {
        if (method === "HEAD") {
          const rows = db.sessions.filter((row) => !eqValue("child_id") || row.child_id === eqValue("child_id"));
          return jsonResponse(undefined, 200, {
            "Content-Range": "0-" + Math.max(0, rows.length - 1) + "/" + rows.length,
          });
        }
        if (method === "GET") {
          const rows = db.sessions
            .filter((row) => !eqValue("child_id") || row.child_id === eqValue("child_id"))
            .map((row) => ({ ...row, children: { name: db.child.name } }));
          return jsonResponse(rows);
        }
        if (method === "POST") {
          const data = JSON.parse(bodyText || "[]");
          const newRows = Array.isArray(data) ? data : [data];
          for (const row of newRows) {
            if (!db.sessions.some((existing) => existing.id === row.id)) {
              db.sessions.push({ ...row, is_locked: false, created_at: new Date().toISOString() });
              db.sessionInsertCount += 1;
            }
          }
          persist();
          return jsonResponse(undefined, 201);
        }
        if (method === "PATCH") {
          const session = db.sessions.find((row) => row.id === eqValue("id") && row.child_id === eqValue("child_id"));
          if (!session || session.is_locked) {
            return jsonResponse({ code: "PGRST116", message: "No matching unlocked session" }, 406);
          }
          Object.assign(session, JSON.parse(bodyText || "{}"));
          db.sessionUpdateCount += 1;
          persist();
          return singleOrList([{ id: session.id }]);
        }
      }
      if (url.pathname === "/rest/v1/rpc/set_calendar_treatment_attendance" && method === "POST") {
        const payload = JSON.parse(bodyText || "{}");
        const occurrence = db.occurrences.find((row) => row.id === payload.p_occurrence_id);
        if (!occurrence) return jsonResponse({ message: "Occurrence not found" }, 404);
        occurrence.attendance_status = payload.p_attendance_status;
        db.attendanceWrites += 1;
        persist();
        return jsonResponse(null);
      }
      if (url.pathname === "/rest/v1/rpc/link_calendar_treatment_session" ||
          url.pathname === "/rest/v1/rpc/unlink_calendar_treatment_session") {
        return jsonResponse({ message: "Unexpected RPC in this smoke" }, 500);
      }
      return jsonResponse({ message: "Unmocked fixture request", path: url.pathname }, 500);
    };
  })();`;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function setNativeValue(client, selector, value, elementType = "input") {
  const expression = `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Missing input: " + ${JSON.stringify(selector)});
    const prototype = ${elementType === "textarea" ? "HTMLTextAreaElement" : "HTMLInputElement"}.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value").set;
    setter.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return element.value;
  })()`;
  return client.evaluate(expression);
}

async function run() {
  const port = await createPort();
  const server = startDevServer(port);
  let browser;
  try {
    await waitForHttp(`http://127.0.0.1:${port}/calendar`, server, "StepUp Vite server");
    browser = await launchChromium();
    await browser.client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: fixtureBootstrap(),
    });
    await browser.client.send("Emulation.setDeviceMetricsOverride", {
      width: 1365,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await browser.client.send("Page.navigate", { url: `http://127.0.0.1:${port}/calendar` });
    await waitForExpression(
      browser.client,
      'document.body.innerText.includes("יומן פגישות") && document.body.innerText.includes("ילד בדיקת יומן")',
      "authenticated calendar fixture",
    );
    await browser.client.send("Network.enable");
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${privateEventId}"]')) &&
        Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${organizationEventId}"]'))`,
      "private and organization meeting links",
    );
    const originalCalendarRange = await browser.client.evaluate(
      'document.querySelector(\'[data-testid="text-calendar-range"]\')?.textContent',
    );
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-calendar-next"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="text-calendar-range"]')?.textContent !== ${JSON.stringify(originalCalendarRange)}`,
      "calendar navigation to another week",
    );
    await browser.client.evaluate(`(() => {
      const db = JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)}));
      db.sessions = db.sessions.map((session) => ({
        ...session,
        calendar_event_id: ${JSON.stringify(privateUpdatedEventId)},
      }));
      db.organizationLinkedCalendarEventIds = [${JSON.stringify(organizationUpdatedEventId)}];
      localStorage.setItem(${JSON.stringify(dbKey)}, JSON.stringify(db));
    })()`);
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-calendar-previous"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="text-calendar-range"]')?.textContent === ${JSON.stringify(originalCalendarRange)} &&
        Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${privateUpdatedEventId}"]')) &&
        Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${organizationUpdatedEventId}"]')) &&
        !document.querySelector('[data-testid="status-calendar-meeting-session-${privateEventId}"]') &&
        !document.querySelector('[data-testid="status-calendar-meeting-session-${organizationEventId}"]')`,
      "latest private and organization links after returning to the week",
    );
    const documentBeforeDisconnect = await browser.client.evaluate(
      "JSON.stringify({ href: location.href, timeOrigin: performance.timeOrigin })",
    );
    const requestsBeforeReconnect = await browser.client.evaluate(`JSON.stringify(
      window.__calendarSmokeRequests.reduce((counts, request) => {
        counts[request.path] = (counts[request.path] || 0) + 1;
        return counts;
      }, {}),
    )`);
    await browser.client.send("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
      connectionType: "none",
    });
    await waitForExpression(browser.client, "navigator.onLine === false", "browser offline state");
    assert(
      await browser.client.evaluate(`(async () => {
        try {
          await window.__calendarSmokeOriginalFetch(location.origin + "/calendar?offline-probe");
          return false;
        } catch {
          return true;
        }
      })()`),
      "The browser's real fetch did not fail while network emulation was offline",
    );
    await browser.client.evaluate(`(() => {
      const db = JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)}));
      db.sessions = db.sessions.map((session) => ({
        ...session,
        calendar_event_id: ${JSON.stringify(privateEventId)},
      }));
      db.organizationLinkedCalendarEventIds = [${JSON.stringify(organizationEventId)}];
      localStorage.setItem(${JSON.stringify(dbKey)}, JSON.stringify(db));
    })()`);
    assert(
      await browser.client.evaluate(`Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${privateUpdatedEventId}"]'))
        && Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${organizationUpdatedEventId}"]'))
        && !document.querySelector('[data-testid="status-calendar-meeting-session-${privateEventId}"]')
        && !document.querySelector('[data-testid="status-calendar-meeting-session-${organizationEventId}"]')`),
      "Cached private and organization links changed while the browser was offline",
    );
    await browser.client.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
      connectionType: "wifi",
    });
    await waitForExpression(browser.client, "navigator.onLine === true", "browser online state");
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${privateEventId}"]')) &&
        Boolean(document.querySelector('[data-testid="status-calendar-meeting-session-${organizationEventId}"]')) &&
        !document.querySelector('[data-testid="status-calendar-meeting-session-${privateUpdatedEventId}"]') &&
        !document.querySelector('[data-testid="status-calendar-meeting-session-${organizationUpdatedEventId}"]')`,
      "both meeting-link sources after reconnect",
    );
    const requestsAfterReconnect = await browser.client.evaluate(`JSON.stringify(
      window.__calendarSmokeRequests.reduce((counts, request) => {
        counts[request.path] = (counts[request.path] || 0) + 1;
        return counts;
      }, {}),
    )`);
    const beforeCounts = JSON.parse(requestsBeforeReconnect);
    const afterCounts = JSON.parse(requestsAfterReconnect);
    assert(
      (afterCounts["/rest/v1/sessions"] || 0) > (beforeCounts["/rest/v1/sessions"] || 0),
      "Private session links were not fetched again after the browser reconnected",
    );
    assert(
      (afterCounts["/api/school-clinic/calendar-children"] || 0) >
        (beforeCounts["/api/school-clinic/calendar-children"] || 0),
      "Organization meeting links were not fetched again after the browser reconnected",
    );
    const documentAfterReconnect = await browser.client.evaluate(
      "JSON.stringify({ href: location.href, timeOrigin: performance.timeOrigin })",
    );
    assert(
      documentAfterReconnect === documentBeforeDisconnect,
      "The calendar reloaded while recovering meeting links",
    );
    await browser.client.evaluate(`(() => {
      const db = JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)}));
      db.calendarEvents = [];
      db.organizationLinkedCalendarEventIds = [];
      db.sessions = [];
      localStorage.setItem(${JSON.stringify(dbKey)}, JSON.stringify(db));
    })()`);
    await browser.client.send("Page.navigate", { url: `http://127.0.0.1:${port}/calendar` });
    await waitForExpression(
      browser.client,
      'document.body.innerText.includes("יומן פגישות") && document.body.innerText.includes("ילד בדיקת יומן")',
      "reset calendar fixture after network test",
    );
    assert(
      await browser.client.evaluate('document.body.innerText.includes("טרם תועד")'),
      "Past scheduled fixture should show a neutral missing-documentation label",
    );

    await browser.client.evaluate(`(() => {
      const control = document.querySelector('button[aria-label^="עדכון נוכחות עבור"]');
      if (!control) throw new Error("Attendance selector not found");
      control.click();
    })()`);
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[role="option"]\'))',
      "attendance choices",
    );
    await browser.client.evaluate(`(() => {
      const option = [...document.querySelectorAll('[role="option"]')]
        .find((item) => item.textContent?.trim() === "התקיים");
      if (!option) throw new Error("Held attendance option not found");
      option.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.body.innerText.includes("נוכחות: התקיים")',
      "saved attendance status",
    );

    await browser.client.evaluate(`(() => {
      const control = [...document.querySelectorAll("button")]
        .find((button) => button.textContent?.trim() === "תיעוד טיפול");
      if (!control) throw new Error("Treatment documentation action not found");
      control.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.querySelector(\'[role="dialog"]\')?.innerText.includes("תיעוד מפגש יומי - ריפוי בעיסוק")',
      "profession-aware session editor",
    );

    const expectedDate = await browser.client.evaluate(
      `JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)})).occurrenceDate`,
    );
    const datesAndTimes = await browser.client.evaluate(`({
      date: document.querySelector("#session-date")?.value,
      time: document.querySelector("#session-time")?.value,
    })`);
    assert(datesAndTimes.date === expectedDate, `Editor date mismatch: ${JSON.stringify(datesAndTimes)}`);
    assert(datesAndTimes.time === "09:15", `Editor time mismatch: ${JSON.stringify(datesAndTimes)}`);

    const comboCount = await browser.client.evaluate(
      'document.querySelectorAll(\'[role="dialog"] button[role="combobox"]\').length',
    );
    for (let index = 0; index < comboCount; index += 1) {
      await browser.client.evaluate(`(() => {
        const control = document.querySelectorAll('[role="dialog"] button[role="combobox"]')[${index}];
        control?.click();
      })()`);
      await waitForExpression(
        browser.client,
        'Boolean(document.querySelector(\'[role="listbox"][data-state="open"] [role="option"]:not([aria-disabled="true"])\'))',
        `profession field option ${index + 1}`,
      );
      await browser.client.evaluate(`(() => {
        document.querySelector('[role="listbox"][data-state="open"] [role="option"]:not([aria-disabled="true"])')?.click();
      })()`);
    }
    await browser.client.evaluate(`(() => {
      for (const group of document.querySelectorAll('[role="dialog"] div.grid.gap-2')) {
        group.querySelector('input[type="checkbox"]:not(:checked)')?.click();
      }
    })()`);
    const textInputCount = await browser.client.evaluate(
      'document.querySelectorAll(\'[role="dialog"] input[type="text"]\').length',
    );
    for (let index = 0; index < textInputCount; index += 1) {
      await browser.client.evaluate(`(() => {
        const input = document.querySelectorAll('[role="dialog"] input[type="text"]')[${index}];
        if (!input?.value) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
          setter.call(input, "תרגול אחיזה");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
      })()`);
    }
    await setNativeValue(
      browser.client,
      '[role="dialog"] textarea',
      "תיעוד בדיקה ראשוני",
      "textarea",
    );
    await browser.client.evaluate(`(() => {
      const button = document.querySelector('[role="dialog"] button[type="submit"]');
      if (!button) throw new Error("Save note action not found");
      button.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.querySelector(\'[role="dialog"] button[type="submit"]\')?.textContent.includes("שמור תיעוד מפגש")',
      "reviewed session note before save",
    );
    await browser.client.evaluate(`[
      "button-session-metric-cooperation-3",
      "button-session-metric-focus-3",
      "button-session-metric-progress-3",
    ].forEach((testId) => {
      const button = document.querySelector('[data-testid="' + testId + '"]');
      if (!button) throw new Error("Session metric button not found: " + testId);
      button.click();
    })`);
    await browser.client.evaluate(
      'document.querySelector(\'[role="dialog"] button[type="submit"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[aria-label="תיעוד טיפול: תועד"]\'))',
      "linked note and documentation status",
    );

    let stored = await browser.client.evaluate(
      `JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)}))`,
    );
    assert(stored.sessions.length === 1, `Expected one session, found ${stored.sessions.length}`);
    assert(stored.sessionInsertCount === 1, `Expected one note insert, found ${stored.sessionInsertCount}`);
    assert(
      stored.sessions[0].calendar_occurrence_id === stored.occurrences[0].id &&
        stored.sessions[0].id === stored.occurrences[0].id,
      "Saved session was not idempotently linked to its dated occurrence",
    );
    assert(
      stored.occurrences[0].attendance_status === "held" && stored.attendanceWrites === 1,
      "Saving documentation changed the separately recorded attendance",
    );
    assert(
      await browser.client.evaluate('document.querySelectorAll(\'button[aria-label^="פתיחת תיק המטופל/ת"]\').length === 1'),
      "Linked treatment should appear once, not as a second recorded-session card",
    );

    await browser.client.send("Page.navigate", { url: `http://127.0.0.1:${port}/calendar` });
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[aria-label="תיעוד טיפול: תועד"]\')) && document.body.innerText.includes("נוכחות: התקיים")',
      "saved calendar state after reload",
    );
    await browser.client.evaluate(`(() => {
      const button = [...document.querySelectorAll("button")]
        .find((item) => item.textContent?.includes("עריכת תיעוד"));
      if (!button) throw new Error("Edit documentation action not found after reload");
      button.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.querySelector(\'[role="dialog"] textarea\')?.value.includes("תיעוד בדיקה ראשוני")',
      "reopened saved note",
    );

    await setNativeValue(
      browser.client,
      '[role="dialog"] textarea',
      "תיעוד בדיקה לאחר עריכה",
      "textarea",
    );
    await browser.client.evaluate(`(() => {
      const button = document.querySelector('[role="dialog"] button[type="submit"]');
      if (!button) throw new Error("Save edited note action not found");
      button.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.querySelector(\'[role="dialog"] button[type="submit"]\')?.textContent.includes("שמור עדכון")',
      "reviewed edited note before save",
    );
    await browser.client.evaluate(
      'document.querySelector(\'[role="dialog"] button[type="submit"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)})).sessionUpdateCount === 1`,
      "edited note save",
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[aria-label="תיעוד טיפול: תועד"]\'))',
      "edited calendar state",
    );
    await browser.client.send("Page.navigate", { url: `http://127.0.0.1:${port}/calendar` });
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[aria-label="תיעוד טיפול: תועד"]\'))',
      "edited calendar state after reload",
    );
    await browser.client.evaluate(`(() => {
      [...document.querySelectorAll("button")]
        .find((item) => item.textContent?.includes("עריכת תיעוד"))?.click();
    })()`);
    await waitForExpression(
      browser.client,
      'document.querySelector(\'[role="dialog"] textarea\')?.value.includes("תיעוד בדיקה לאחר עריכה")',
      "reopened edited note",
    );

    stored = await browser.client.evaluate(
      `JSON.parse(localStorage.getItem(${JSON.stringify(dbKey)}))`,
    );
    assert(stored.sessions.length === 1, "Editing produced a duplicate session row");
    assert(stored.sessionInsertCount === 1, "Editing retried the insert instead of updating the same note");
    assert(stored.sessionUpdateCount === 1, "Editing did not update the existing note exactly once");

    await browser.client.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    const mobileLayout = await browser.client.evaluate(`(() => {
      const action = document.querySelector('[role="dialog"] button[type="submit"]');
      action?.scrollIntoView({ block: "end" });
      const rect = action?.getBoundingClientRect();
      return {
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        actionVisible: Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight),
      };
    })()`);
    assert(
      mobileLayout.scrollWidth <= mobileLayout.width,
      `Calendar editor overflows on mobile: ${JSON.stringify(mobileLayout)}`,
    );
    assert(mobileLayout.actionVisible, "Save action is not visible in the mobile editor");

    console.log("[calendar-browser-smoke] PASS real browser week-navigation and offline/online recovery for private and organization meeting links; fixture authentication, attendance, session create/edit, reload persistence, and mobile layout");
  } finally {
    await browser?.close();
    await stopProcessGroup(server);
  }
}

run().catch((error) => {
  console.error(`[calendar-browser-smoke] FAIL ${error.stack || error}`);
  process.exitCode = 1;
});
