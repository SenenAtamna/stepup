import type { QaDialogResult, QaToastGeometry, QaUiBrowserDriver } from "./browser-ui-flows";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import { emptyEcoContribution } from "@workspace/stepup-catalog/ecological-types";
import { assertIsolatedQaEnvironment } from "./environment";
import { getLibraryProfessionQuestionnaire } from "../../routes/smart-content/library";
import type { QaAgentSession } from "./session";
import type { QaAgentDrivers, QaAgentFixtures } from "./orchestrator";
import type { QaPrivateFlowDriver, QaPrivateFlowFixtures } from "./private-flows";
import type {
  QaOrganizationFlowDriver,
  QaOrganizationFlowFixtures,
  QaOrganizationPrincipal,
} from "./organization-flows";
import type { QaClientFlowDriver } from "./client-flows";

type JsonRecord = Record<string, unknown>;
type BrowserSession = { userId: string; accessToken: string; refreshToken: string };

const CSV_HEADERS = ["שם", "אימייל", "טלפון", "מספר זהות", "מקצוע", "ארגון", "מטופלים", "סטטוס מנוי", "סטטוס תשלום", "פטור"];

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function safeError(error: { code?: string; message?: string }, label: string): Error {
  const code = typeof error.code === "string" && /^[A-Z0-9_]{1,40}$/u.test(error.code)
    ? ` (${error.code})`
    : "";
  return new Error(`${label}${code}`);
}

function requireLocalUrl(value: string, label: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label}: כתובת מקומית לא תקינה`);
  }
  if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error(`${label}: הותרה רק כתובת localhost`);
  }
  return parsed;
}

function runTag(runId: string): string {
  return runId.replaceAll("-", "").slice(0, 16).toLowerCase();
}

async function checked<T>(
  result: PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>,
  label: string,
): Promise<T> {
  const { data, error } = await result;
  if (error) throw safeError(error, label);
  if (data === null) throw new Error(`${label}: לא התקבלה רשומה`);
  return data;
}

async function rowById(client: SupabaseClient, table: string, id: string): Promise<JsonRecord | null> {
  const { data, error } = await client.from(table).select("*").eq("id", id).maybeSingle();
  if (error) throw safeError(error, `קריאת ${table} נכשלה`);
  return data ? asRecord(data) : null;
}

function accountPassword(): string {
  return randomBytes(30).toString("base64url");
}

class QaCdpPage {
  private socket: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve(value: JsonRecord): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  private consoleErrors: string[] = [];
  private failedStatuses: number[] = [];
  private failedRequestCategories: string[] = [];

  constructor(socketUrl: string) {
    this.socket = new WebSocket(socketUrl);
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        method?: string;
        params?: JsonRecord;
        error?: { message?: string };
        result?: JsonRecord;
      };
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error(message.error.message ?? "פקודת דפדפן נכשלה"));
        else pending.resolve(message.result ?? {});
        return;
      }
      if (message.method === "Runtime.exceptionThrown") this.consoleErrors.push("שגיאת JavaScript בדף");
      if (message.method === "Runtime.consoleAPICalled" && message.params?.type === "error") {
        this.consoleErrors.push("שגיאת console בדף");
      }
      if (message.method === "Network.responseReceived") {
        const response = asRecord(message.params?.response);
        const status = typeof response.status === "number" ? response.status : 0;
        const responseUrl = typeof response.url === "string" ? response.url : "";
        let pathname = "";
        try {
          pathname = new URL(responseUrl).pathname;
        } catch {
          // Keep malformed or non-HTTP CDP events out of diagnostics.
        }
        if (status >= 400) {
          const category = pathname.includes("/rest/v1/profiles") ? "profiles"
            : pathname.includes("/rest/v1/organizations") ? "organizations"
              : pathname.includes("/admin/therapist-child-counts") ? "therapist_child_counts"
                : pathname.includes("/admin/user-attributions") ? "user_attributions"
                  : pathname.includes("/admin/users/verification-status") ? "verification_status"
                    : pathname.includes("/admin/pwa-installations") ? "pwa_installations"
                      : "other_request";
          this.failedRequestCategories.push(`${category}:${status}`);
        }
        if (typeof response.status === "number" && response.status >= 500) {
          this.failedStatuses.push(response.status);
        }
      }
    });
    this.socket.addEventListener("close", () => this.failPending("הדפדפן נסגר"));
    this.socket.addEventListener("error", () => this.failPending("חיבור הדפדפן נכשל"));
  }

  async connect(): Promise<void> {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("תם הזמן לחיבור Chromium")), 10_000);
      this.socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      this.socket.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("לא ניתן להתחבר ל-Chromium"));
      }, { once: true });
    });
    await Promise.all([
      this.send("Page.enable"),
      this.send("Runtime.enable"),
      this.send("Network.enable"),
    ]);
  }

  private failPending(message: string): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(message));
    }
    this.pending.clear();
  }

  send(method: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Chromium לא השיב לפקודה ${method}`));
      }, 20_000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression: string): Promise<unknown> {
    const response = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    const result = asRecord(response.result);
    if (response.exceptionDetails) throw new Error("קוד בדיקת הדפדפן נכשל");
    return result.value;
  }

  async navigate(url: string): Promise<void> {
    this.consoleErrors = [];
    this.failedStatuses = [];
    this.failedRequestCategories = [];
    await this.send("Page.navigate", { url });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const ready = await this.evaluate("document.readyState === 'complete'").catch(() => false);
      if (ready) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("הדף לא נטען בזמן");
  }

  async waitFor(text: string): Promise<void> {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const found = await this.evaluate(
        `document.body?.innerText?.includes(${JSON.stringify(text)}) ?? false`,
      ).catch(() => false);
      if (found) return;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new Error("הדף לא הציג את התוכן המצופה");
  }

  diagnostics(): {
    consoleErrors: string[];
    failedRequests: number[];
    failedRequestCategories: string[];
  } {
    return {
      consoleErrors: [...this.consoleErrors],
      failedRequests: [...this.failedStatuses],
      failedRequestCategories: [...new Set(this.failedRequestCategories)],
    };
  }

  close(): void {
    this.socket.close();
  }
}

/** Drives the fixture toast page and the real child edit dialog over CDP. */
function createUiBrowserDriver(input: {
  page: QaCdpPage;
  appUrl: string;
  signIn(): Promise<void>;
}): QaUiBrowserDriver {
  const { page, appUrl } = input;
  const until = async (expression: string, label: string) => {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression).catch(() => false)) return;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new Error(`בדיקת הדפדפן לא מצאה: ${label}`);
  };
  const byTestId = (id: string) => `document.querySelector('[data-testid="${id}"]')`;
  const click = async (element: string, label: string) => {
    await until(`Boolean(${element}) && !${element}.disabled`, label);
    await page.evaluate(`(() => { ${element}.click(); return true; })()`);
  };
  // React ignores direct value assignment, so use the native setter.
  const type = async (id: string, value: string) => {
    const element = `document.getElementById(${JSON.stringify(id)})`;
    await until(`Boolean(${element})`, id);
    await page.evaluate(`(() => {
      const field = ${element};
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, ${JSON.stringify(value)});
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
  };
  const withViewport = async <T>(width: number, height: number, mobile: boolean, work: () => Promise<T>) => {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    try {
      return await work();
    } finally {
      await page.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
    }
  };

  return {
    measureToastGeometry: () => withViewport(390, 844, true, async () => {
      await page.navigate(`${appUrl}/test/toast-geometry.html`);
      await until(`Boolean(document.querySelector('[data-sonner-toast][data-mounted="true"]'))`, "התראה");
      // Let the enter transition finish before measuring.
      await new Promise((resolve) => setTimeout(resolve, 900));
      return await page.evaluate(`(() => {
        const rect = (element) => {
          const { top, right, bottom, left, width, height } = element.getBoundingClientRect();
          return { top, right, bottom, left, width, height };
        };
        const toast = document.querySelector('[data-sonner-toast]');
        const title = toast.querySelector('[data-title]');
        return {
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          direction: getComputedStyle(toast).direction,
          lineCount: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)),
          toast: rect(toast),
          closeButton: rect(toast.querySelector('[data-close-button]')),
          icon: rect(toast.querySelector('[data-icon]')),
        };
      })()`) as QaToastGeometry;
    }),

    driveEditChildDialog: (dialog) => withViewport(390, 844, true, async () => {
      await input.signIn();
      await page.navigate(`${appUrl}/child/${encodeURIComponent(dialog.childId)}`);
      // The actions menu opens from the keyboard; a synthetic click does not.
      const menu = byTestId("button-private-profile-menu");
      await until(`Boolean(${menu})`, "תפריט פעולות בתיק");
      await page.evaluate(`(() => {
        ${menu}.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        return true;
      })()`);
      await click(byTestId("menu-edit-child"), "עריכת פרטי ילד");
      const age = `document.getElementById("edit-child-age")`;
      await until(`Boolean(${age})`, "שדה גיל");
      const initial = asRecord(await page.evaluate(`({
        value: ${age}.value,
        editable: !${age}.readOnly && !${age}.disabled,
        message: ${byTestId("edit-child-age-error")}?.innerText ?? "",
      })`));
      let blockedWithoutAge = false;
      if (dialog.ageToEnter !== undefined) {
        await click(byTestId("edit-child-next-domains"), "מעבר לתחומים");
        await new Promise((resolve) => setTimeout(resolve, 300));
        blockedWithoutAge = await page.evaluate(
          `Boolean(${age}) && !${byTestId("edit-child-domain-selection")}`,
        ) === true;
        await type("edit-child-age", String(dialog.ageToEnter));
      }
      await click(byTestId("edit-child-next-domains"), "מעבר לתחומים");
      for (const domain of dialog.domains) {
        await click(byTestId(`edit-child-domain-toggle-${domain.id}`), `בחירת תחום ${domain.id}`);
      }
      await click(byTestId("edit-child-next-questionnaire"), "מעבר לשאלון");
      for (const domain of dialog.domains.filter((item) => item.answer)) {
        await click(byTestId(`guided-questionnaire-domain-step-${domain.id}`), `תחום ${domain.id}`);
        const option = domain.questionId
          ? byTestId(`guided-question-option-${domain.questionId}-0`)
          : `${byTestId(`guided-questionnaire-domain-${domain.id}`)}?.querySelector('[data-testid^="guided-question-option-"]')`;
        await click(option, `תשובה בתחום ${domain.id}`);
      }
      for (const [field, value] of Object.entries(dialog.summaries ?? {})) {
        await type(`edit-child-${field}`, value);
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      const domainMarks: Record<string, boolean> = {};
      for (const domain of dialog.domains) {
        domainMarks[domain.id] = await page.evaluate(
          `${byTestId(`guided-questionnaire-domain-step-${domain.id}`)}?.innerText.includes("✓") === true`,
        ) === true;
      }
      const save = byTestId("edit-child-save-profile-goals");
      const saveEnabled = await page.evaluate(`Boolean(${save}) && !${save}.disabled`) === true;
      let gate: QaDialogResult["gate"] = null;
      if (saveEnabled) {
        await page.evaluate(`(() => {
          const original = window.fetch.bind(window);
          window.__qaGate = null;
          window.fetch = async (...args) => {
            const response = await original(...args);
            const url = String(args[0]?.url ?? args[0]);
            if (url.includes("goal-recommendations")) {
              window.__qaGate = { status: response.status, body: await response.clone().json().catch(() => ({})) };
            }
            return response;
          };
          ${save}.click();
          return true;
        })()`);
        await until("Boolean(window.__qaGate)", "תשובת שער ההמלצות");
        gate = await page.evaluate("window.__qaGate") as QaDialogResult["gate"];
      }
      return {
        initialAge: String(initial.value ?? ""),
        ageMessage: String(initial.message ?? ""),
        ageEditable: initial.editable === true,
        blockedWithoutAge,
        domainMarks,
        saveEnabled,
        gate,
      };
    }),
  };
}

async function waitForBrowserTarget(port: number, browser: ReturnType<typeof import("node:child_process").spawn>): Promise<string> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (browser.exitCode !== null) throw new Error("Chromium נסגר לפני תחילת הבדיקה");
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets: unknown = await response.json();
        if (Array.isArray(targets)) {
          const page = targets.map(asRecord).find((target) =>
            target.type === "page" && typeof target.webSocketDebuggerUrl === "string");
          if (page) return String(page.webSocketDebuggerUrl);
        }
      }
    } catch {
      // Chromium is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Chromium לא פתח חיבור CDP");
}

async function createClientDriver(input: {
  environment: NodeJS.ProcessEnv;
  projectRef: string;
  appUrl: string;
  adminSession: BrowserSession;
  therapist(): BrowserSession;
  admin: SupabaseClient;
  guard(): void;
}): Promise<{ driver: QaClientFlowDriver; ui: QaUiBrowserDriver; close(): Promise<void> }> {
  const { spawn } = await import("node:child_process");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createServer } = await import("node:net");
  const chrome = input.environment.QA_AGENT_CHROMIUM_PATH?.trim()
    || (process.platform === "linux" ? "chromium" : "chromium");
  const port = await new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((closeError) => {
        if (closeError) reject(closeError);
        else if (address && typeof address !== "string") resolve(address.port);
        else reject(new Error("לא נמצא פורט פנוי לדפדפן"));
      });
    });
  });
  const userData = await mkdtemp(join(tmpdir(), "stepup-qa-agent-chrome-"));
  const browser = spawn(chrome, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    `--user-data-dir=${userData}`,
    `--remote-debugging-port=${port}`,
    "about:blank",
  ], { stdio: "ignore", detached: true });
  let page: QaCdpPage | null = null;
  try {
    page = new QaCdpPage(await waitForBrowserTarget(port, browser));
    await page.connect();
  } catch (error) {
    browser.kill("SIGTERM");
    await rm(userData, { recursive: true, force: true });
    throw error;
  }
  const activePage = page;
  const appUrl = requireLocalUrl(input.appUrl, "אפליקציית StepUp").toString().replace(/\/$/u, "");
  const supabaseUrl = assertIsolatedQaEnvironment(input.environment).url;
  const storageKey = `sb-${input.projectRef}-auth-token`;
  const setSession = async (session: BrowserSession) => {
    await activePage.navigate(`${appUrl}/`);
    const persisted = await activePage.evaluate(`(() => {
      const now = Math.floor(Date.now() / 1000);
      const session = {
        access_token: ${JSON.stringify(session.accessToken)},
        refresh_token: ${JSON.stringify(session.refreshToken)},
        token_type: "bearer",
        expires_in: 3600,
        expires_at: now + 3600,
        user: { id: ${JSON.stringify(session.userId)} }
      };
      localStorage.setItem(${JSON.stringify(storageKey)}, JSON.stringify(session));
      return true;
    })()`);
    if (persisted !== true) throw new Error("לא ניתן לשמור סשן בדפדפן");
  };
  const driver: QaClientFlowDriver = {
    async reloadAuthenticatedPage({ url, userId, accessToken, refreshToken }) {
      input.guard();
      await setSession({ userId, accessToken, refreshToken });
      const dashboardUrl = new URL("/dashboard", url).toString();
      await activePage.navigate(dashboardUrl);
      await activePage.send("Page.reload", { ignoreCache: true });
      await activePage.waitFor("לוח בקרה").catch(() => activePage.waitFor("מטופלים"));
      const persisted = await activePage.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)}) || "null")`);
      const savedUserId = asRecord(asRecord(persisted).user).id;
      const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: input.environment.SUPABASE_TEST_ANON_KEY ?? "",
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!userResponse.ok) throw new Error("Supabase לא אימת את סשן הבדיקה בדפדפן");
      const user = asRecord(await userResponse.json());
      return {
        sessionUserId: savedUserId === userId && user.id === userId ? userId : "",
        ...activePage.diagnostics(),
      };
    },
    async inspectPrintHtml({ url, expectedText, expectedChildName }) {
      input.guard();
      await activePage.navigate(url);
      await activePage.waitFor(expectedText);
      await activePage.waitFor(expectedChildName);
      const result = asRecord(await activePage.evaluate(`(() => ({
        html: document.documentElement.outerHTML,
        text: document.body?.innerText || "",
        direction: getComputedStyle(document.body).direction
      }))()`));
      return {
        html: String(result.html ?? ""),
        text: String(result.text ?? ""),
        direction: String(result.direction ?? ""),
        ...activePage.diagnostics(),
      };
    },
    async exportCsv({ url, buttonName }) {
      input.guard();
      await setSession(input.adminSession);
      await activePage.navigate(url);
      await activePage.waitFor("ניהול משתמשים");
      const readiness = asRecord(await activePage.evaluate(`(async () => {
        const deadline = Date.now() + 20_000;
        while (Date.now() < deadline) {
          const body = document.querySelector("tbody");
          const loading = body?.getAttribute("aria-busy") === "true";
          const rowCount = body?.querySelectorAll("tr").length ?? 0;
          const empty = Boolean(document.querySelector('[data-testid="admin-users-empty-state"]'));
          const error = Boolean(document.querySelector('[role="alert"]'));
          if (!loading && (rowCount > 0 || empty || error)) {
            return { loading, rowCount, empty, error };
          }
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
        return {
          loading: document.querySelector("tbody")?.getAttribute("aria-busy") === "true",
          rowCount: document.querySelectorAll("tbody tr").length,
          empty: Boolean(document.querySelector('[data-testid="admin-users-empty-state"]')),
          error: Boolean(document.querySelector('[role="alert"]')),
        };
      })()`));
      if (readiness.loading === true || readiness.error === true || readiness.rowCount === 0) {
        const failures = activePage.diagnostics().failedRequestCategories.join(",");
        const profileQuery = await input.admin.from("profiles")
          .select("id, full_name, id_number, email, phone, profession, institution, subscription_status, payment_exempt, payment_exempt_reason, payment_exempt_until, subscription_expires_at, payment_method, payment_status, payment_notes, organization_id, is_admin, updated_at, created_at")
          .limit(1);
        const fallbackProfileQuery = await input.admin.from("profiles")
          .select("id, full_name, id_number, profession, institution, subscription_status, payment_exempt_reason, payment_exempt_until, subscription_expires_at, organization_id, is_admin, updated_at")
          .limit(1);
        const profileColumns = [
          "id", "full_name", "id_number", "email", "phone", "profession", "institution",
          "subscription_status", "payment_exempt", "payment_exempt_reason", "payment_exempt_until",
          "subscription_expires_at", "payment_method", "payment_status", "payment_notes",
          "organization_id", "is_admin", "updated_at", "created_at",
        ];
        const fallbackColumns = [
          "id", "full_name", "id_number", "profession", "institution", "subscription_status",
          "payment_exempt_reason", "payment_exempt_until", "subscription_expires_at",
          "organization_id", "is_admin", "updated_at",
        ];
        const missingColumn = profileQuery.error
          ? profileColumns.find((column) => profileQuery.error?.message.includes(column))
          : undefined;
        const fallbackMissingColumn = fallbackProfileQuery.error
          ? fallbackColumns.find((column) => fallbackProfileQuery.error?.message.includes(column))
          : undefined;
        const profileSchema = profileQuery.error
          ? `profile_query=${profileQuery.error.code || "unknown"}${missingColumn ? `,missing_column=${missingColumn}` : ""}`
          : "profile_query=ok";
        const fallbackSchema = fallbackProfileQuery.error
          ? `fallback_query=${fallbackProfileQuery.error.code || "unknown"}${fallbackMissingColumn ? `,missing_column=${fallbackMissingColumn}` : ""}`
          : "fallback_query=ok";
        throw new Error(
          `רשימת המשתמשים לא נטענה לייצוא CSV (rows=${Number(readiness.rowCount ?? 0)}, error=${readiness.error === true}, ${profileSchema}, ${fallbackSchema}${failures ? `, requests=${failures}` : ""})`,
        );
      }
      const result = asRecord(await activePage.evaluate(`(async () => {
        let csvPromise;
        let fileName = "";
        const create = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (blob) => {
          csvPromise = blob instanceof Blob ? blob.text() : Promise.resolve("");
          return create(blob);
        };
        const click = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function() {
          fileName = this.download || "";
          return click.call(this);
        };
        const button = [...document.querySelectorAll("button")].find((item) => item.innerText.trim() === ${JSON.stringify(buttonName)});
        if (!button) throw new Error("כפתור הייצוא לא נמצא");
        button.click();
        const text = await csvPromise;
        HTMLAnchorElement.prototype.click = click;
        return { text, fileName };
      })()`));
      return {
        text: String(result.text ?? ""),
        fileName: String(result.fileName ?? ""),
        contentType: "text/csv;charset=utf-8",
      };
    },
  };
  const ui = createUiBrowserDriver({
    page: activePage,
    appUrl,
    signIn: () => {
      input.guard();
      const therapist = input.therapist();
      return setSession(therapist);
    },
  });
  return {
    driver,
    ui,
    async close() {
      activePage.close();
      try {
      if (browser.pid === undefined) browser.kill("SIGTERM");
      else process.kill(-browser.pid, "SIGTERM");
      } catch {
        browser.kill("SIGTERM");
      }
      await Promise.race([
        new Promise<void>((resolve) => browser.once("exit", () => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
      ]);
      if (browser.exitCode === null) {
        try {
          if (browser.pid === undefined) browser.kill("SIGKILL");
          else process.kill(-browser.pid, "SIGKILL");
        } catch {
          browser.kill("SIGKILL");
        }
      }
      await rm(userData, { recursive: true, force: true });
    },
  };
}

function makePrivateFixtures(): QaPrivateFlowFixtures {
  const questionnaire = getLibraryProfessionQuestionnaire("ריפוי בעיסוק");
  const domains = questionnaire.categories.slice(0, 2);
  const selectedDomainIds = domains.map((domain) => domain.id);
  const answers = Object.fromEntries(domains.map((domain) => [
    domain.id,
    Object.fromEntries(domain.questions.map((question) => [
      question.id,
      question.options[0] ?? "משתתף באופן עצמאי",
    ])),
  ]));
  const partialAnswers = Object.fromEntries(domains.slice(0, 1).map((domain) => [
    domain.id,
    Object.fromEntries(domain.questions.slice(0, 1).map((question) => [question.id, ""])),
  ]));
  const runDate = new Date().toISOString().slice(0, 10);
  return {
    therapistProfile: {
      full_name: "מטפל/ת QA זמני/ת",
      profession: "ריפוי בעיסוק",
      birth_date: "1990-01-01",
    },
    child: { name: "ילד QA זמני", age: 8, gender: "זכר" },
    childEdit: { name: "ילד QA זמני מעודכן", age: 8, gender: "זכר" },
    incompleteClinicalProfile: {
      diagnosis: "אבחנה בדיקה",
      diagnosisStatus: "confirmed",
      selectedDomainIds: selectedDomainIds.slice(0, 1),
      questionnaireAnswers: partialAnswers,
    },
    completeClinicalProfile: {
      diagnosis: "אבחנה בדיקה",
      diagnosisStatus: "confirmed",
      selectedDomainIds,
      questionnaireAnswers: answers,
    },
    goalsRequest: { profession: "occupational_therapist" },
    sessionContentRequest: { type: "parent_snapshot" },
    sessionNote: { observations: "תיעוד סינתטי לבדיקת QA", engagement_level: 3 },
    sessionPreparation: { session_date: runDate, therapist_instruction: "הכנת מפגש סינתטית" },
    annualPlanRequest: {},
    annualPlanEdit: { planJson: { title: "תוכנית QA מעודכנת" } },
    visualWorksheetRequest: { templateId: "tracing-paths", difficulty: "easy" },
    adaptiveCycleRequest: {},
    adaptivePrepareNextRequest: { sessionDate: runDate },
    adaptiveRecordRequest: {
      outcome: "in_progress",
      actualSupportLevel: "partial",
      sessionDate: runDate,
      therapistNote: "תיעוד סינתטי",
    },
    adaptiveAdaptationRequest: { accept: true },
    upload: {
      fileName: "qa-observations.csv",
      contentType: "text/csv",
      bytes: Buffer.from("תחום,תוצאה\nמוטוריקה,עבר\n", "utf8"),
    },
    expectedHebrewByFile: {
      childReport: "תוכנית לימודים אישית",
      annualPlan: "תוכנית עבודה שנתית",
      sessionPreparation: "הכנה ממוקדת למפגש הבא",
      visualWorksheet: "דף עבודה חזותי",
      adaptiveCycle: "הכנה ממוקדת למפגש הבא",
    },
  };
}

function makeOrganizationFixtures(): QaOrganizationFlowFixtures {
  const now = new Date();
  const year = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  const schoolYear = `${year}-${year + 1}`;
  return {
    class: { name: "כיתת בדיקה זמנית", kind: "class", schoolYear },
    child: {
      name: "ילד ארגוני QA זמני",
      age: 5,
      status: "פעיל",
      activeTrack: "tachi",
      activeTrackManuallySet: true,
      educationalSettingType: "mainstream_personal_eligibility",
      educationalSettingSchoolYear: schoolYear,
    },
    childEdit: { name: "ילד ארגוני QA מעודכן", age: 5, status: "פעיל" },
    educationalSetting: { settingType: "mainstream_personal_eligibility", schoolYear },
    ecologicalEducationalSetting: { settingType: "special_ed_kindergarten", schoolYear },
    incompleteClinicalProfile: {
      diagnosis: "אבחנה בדיקה זמנית",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["communication_language"],
      answers: {},
      background: "רקע תפקודי סינתטי",
      strengths: "חוזקה סינתטית",
      adaptations: "התאמה סינתטית",
      notes: {},
    },
    completeClinicalProfile: {
      diagnosis: "אבחנה בדיקה זמנית",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["communication_language", "cognitive_executive"],
      answers: { ot_cl_01: ["משפטים"], ot_ce_01: ["עצמאי"] },
      notes: {},
      background: "מידע תפקודי סינתטי",
      strengths: "חוזקות סינתטיות",
      adaptations: "התאמות סינתטיות",
    },
    clinicalGoalRequest: { schoolYear },
    kindergartenProfile: {
      diagnosis: "לא יישמר",
      diagnosisStatus: "confirmed",
      selectedDomainIds: ["kindergarten_routines", "kindergarten_communication", "kindergarten_play_social", "kindergarten_transitions"],
      answers: {
        kt_routine_participation: ["משתתף"],
        kt_express_needs: ["מבקש"],
        kt_play_choices: ["משחק"],
        kt_transition_response: ["נעזר"],
      },
      background: "רקע תפקודי סינתטי",
      strengths: "חוזקות סינתטיות",
      adaptations: "התאמות סינתטיות",
      notes: {},
    },
    kindergartenGoalRequest: { schoolYear },
    goalEdits: [{ title: "מטרה סינתטית א" }, { title: "מטרה סינתטית ב" }, { title: "מטרה סינתטית ג" }],
    observation: { description: "תצפית סינתטית", location: "גן בדיקה", date: runDateOnly(), time: "10:00" },
    session: {
      type: "ריפוי בעיסוק",
      note: "מפגש סינתטי",
      date: runDateOnly(),
      formData: { profession: "ריפוי בעיסוק", worked_goals: [] },
    },
    iep: {
      schoolYear,
      period: "beginning",
      content: { title: "תל״א QA", goals: [{ description: "מטרה סינתטית", category: "תפקוד" }] },
      sourceProfileId: "qa-profile-placeholder",
    },
    iepEdit: {
      content: {
        title: "תל״א QA מעודכנת",
        goals: [{ description: "מטרה סינתטית מעודכנת", category: "תפקוד" }],
      },
    },
    organizationPlanDocument: {
      documentType: "tachi_inclusion_plan",
      schoolYear,
      period: "beginning",
      expectedVersion: 0,
      status: "submitted",
      content: { title: "תוכנית ארגונית QA", sections: {} },
    },
    ecologicalConfiguration: {
      schoolYear,
      period: "beginning",
      expectedVersion: 0,
      configVersion: 0,
      environments: KINDERGARTEN_ENVIRONMENTS.map(({ id, label }) => ({ id, label })),
    },
    ecologicalContribution: {
      schoolYear,
      period: "beginning",
      expectedVersion: 0,
      content: emptyEcoContribution(),
    },
    ecologicalDraftRequest: { schoolYear, period: "beginning", sourceIds: [], expectedVersion: 0 },
    ecologicalPlan: {
      schoolYear, period: "beginning", sourceIds: [], expectedVersion: 0, configVersion: 0,
      status: "draft", context: { team: "צוות QA" }, goals: [],
    },
    ecologicalPlanEdit: {
      schoolYear, period: "beginning", sourceIds: [], expectedVersion: 1, configVersion: 0,
      status: "draft", context: { team: "צוות QA מעודכן" }, goals: [],
    },
    report: { type: "summary" },
    expectedHebrewByFile: {
      organizationIep: "תל״א",
      organizationPlan: "תוכנית",
      ecologicalPlan: "תל״א",
      organizationReport: "סיכום טיפול",
    },
  };
}

function runDateOnly(): string {
  return new Date().toISOString().slice(0, 10);
}

async function provisionMember(input: {
  session: QaAgentSession;
  admin: SupabaseClient;
  anon: SupabaseClient;
  runId: string;
  label: string;
  role: string;
  organizationId: string | null;
  profession: string;
  isAdmin?: boolean;
  recordMember(userId: string, profileId: string): Promise<void>;
}): Promise<BrowserSession> {
  const email = `qa-${runTag(input.runId)}-${input.label}@example.test`;
  const password = accountPassword();
  const { data, error } = await input.admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { qa_run_id: input.runId },
  });
  if (error || !data.user?.id) throw new Error("יצירת משתמש QA משני נכשלה");
  const userId = data.user.id;
  await input.recordMember(userId, userId);
  const profileValues = {
    id: userId,
    email,
    full_name: `משתמש QA זמני ${input.label}`,
    profession: input.profession,
    organization_id: input.organizationId,
    organization_role: input.role,
    is_admin: false,
    subscription_status: "active",
    payment_exempt: false,
  };
  if (input.isAdmin) {
    const { error: removeError } = await input.admin.from("profiles").delete().eq("id", userId);
    if (removeError) throw safeError(removeError, "הכנת פרופיל מנהל QA נכשלה");
    const { error: adminProfileError } = await input.admin.from("profiles").insert({
      ...profileValues,
      is_admin: true,
      organization_id: null,
      organization_role: null,
    });
    if (adminProfileError) throw safeError(adminProfileError, "יצירת פרופיל מנהל QA נכשלה");
  } else {
    const { error: profileError } = await input.admin.from("profiles").upsert(profileValues, { onConflict: "id" });
    if (profileError) throw safeError(profileError, "שמירת פרופיל משתמש QA נכשלה");
  }
  if (input.organizationId) {
    const { error: membershipError } = await input.admin.from("organization_memberships").insert({
      user_id: userId,
      organization_id: input.organizationId,
      organization_role: input.role,
      status: "approved",
    });
    if (membershipError) throw safeError(membershipError, "הקמת שיוך ארגוני זמני נכשלה");
  }
  const { data: signedIn, error: signInError } = await input.anon.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session?.access_token || !signedIn.session.refresh_token) {
    throw new Error("התחברות משתמש QA משני נכשלה");
  }
  return {
    userId,
    accessToken: signedIn.session.access_token,
    refreshToken: signedIn.session.refresh_token,
  };
}

export async function createLiveQaAgentDrivers(input: {
  session: QaAgentSession;
  apiBaseUrl: string;
  appBaseUrl: string;
  skipBrowser?: boolean;
  environment?: NodeJS.ProcessEnv;
}): Promise<{
  drivers: QaAgentDrivers;
  fixtures: QaAgentFixtures;
  prepareClient(): Promise<{ childId: string; preparationId: string }>;
  close(): Promise<void>;
}> {
  const environment = input.environment ?? process.env;
  const isolated = assertIsolatedQaEnvironment(environment);
  const apiUrl = requireLocalUrl(input.apiBaseUrl, "שרת ה-API");
  const appUrl = requireLocalUrl(input.appBaseUrl, "שרת האפליקציה");
  const admin = createClient(isolated.url, isolated.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anon = createClient(isolated.url, isolated.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const guard = () => assertIsolatedQaEnvironment(environment);

  const signedDownload = async (url: string) => {
    guard();
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new Error("קישור הורדה חתום אינו תקין"); }
    if (parsed.origin !== isolated.url.replace(/\/+$/u, "")) {
      throw new Error("קישור הורדה מחוץ לפרויקט הבדיקה נדחה");
    }
    const response = await fetch(parsed, { redirect: "error" });
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      ...(response.headers.get("content-type")?.includes("json")
        ? { json: JSON.parse(bytes.toString("utf8")) as unknown }
        : { bytes }),
    };
  };

  const privateRequest: QaPrivateFlowDriver["request"] = async ({ method, path, authenticated, body }) => {
    guard();
    const therapist = input.session.therapist;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (authenticated && therapist) headers.authorization = `Bearer ${therapist.accessToken}`;
    const response = await fetch(new URL(path, apiUrl), {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: "error",
    });
    const contentType = response.headers.get("content-type") ?? "";
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      ...(contentType.includes("json") ? { json: JSON.parse(bytes.toString("utf8")) as unknown } : { bytes }),
    };
  };

  let savedClinicalProfile: JsonRecord | null = null;
  const privateDriver: QaPrivateFlowDriver = {
    mode: "deterministic",
    request: privateRequest,
    downloadSignedUrl: signedDownload,
    async uploadPrivateObject({ bucket, path, bytes, contentType }) {
      guard();
      const { error } = await admin.storage.from(bucket).upload(path, bytes, { contentType, upsert: false });
      if (error) throw safeError(error, "העלאת קובץ בדיקה נכשלה");
    },
    async downloadPrivateObject({ bucket, path }) {
      guard();
      const { data, error } = await admin.storage.from(bucket).download(path);
      if (error) throw safeError(error, "הורדת קובץ בדיקה נכשלה");
      return Buffer.from(await data.arrayBuffer());
    },
    async insertChildFile({ childId, fileName, fileType, storagePath }) {
      guard();
      const { data: { publicUrl } } = admin.storage.from("child-documents").getPublicUrl(storagePath);
      const row = await checked(
        admin.from("child_files").insert({
          child_id: childId,
          file_name: fileName,
          file_url: publicUrl,
          file_type: fileType,
          storage_path: storagePath,
        }).select("id").single(),
        "רישום קובץ ילד נכשל",
      );
      return { id: String(asRecord(row).id ?? "") };
    },
    async readProfile(userId) {
      guard();
      return rowById(admin, "profiles", userId);
    },
    async saveClinicalChildProfile(childId, profile) {
      guard();
      const selected = Array.isArray(profile.selectedDomainIds)
        ? profile.selectedDomainIds.filter((value): value is string => typeof value === "string")
        : [];
      const answers = asRecord(profile.questionnaireAnswers);
      const questionnaire = getLibraryProfessionQuestionnaire("ריפוי בעיסוק");
      const values: JsonRecord = {
        diagnosis: profile.diagnosisStatus === "none"
          ? "ללא אבחנה רשמית"
          : `${profile.diagnosisStatus === "confirmed" ? "אבחנה רשמית" : "בבירור אבחוני"}: ${String(profile.diagnosis ?? "")}`,
      };
      const storageFields: Record<string, { status: string; notes: string }> = {
        sensory: { status: "sensory_status", notes: "sensory_notes" },
        motor_gross: { status: "motor_gross_status", notes: "motor_gross_notes" },
        motor_fine: { status: "motor_fine_status", notes: "motor_fine_notes" },
        social: { status: "social_status", notes: "social_notes" },
        cognitive: { status: "cognitive_status", notes: "cognitive_notes" },
        adl: { status: "adl_status", notes: "adl_notes" },
      };
      const statuses = new Map<string, string[]>();
      const notes = new Map<string, string[]>();
      for (const domainId of selected) {
        const domain = questionnaire.categories.find((candidate) => candidate.id === domainId);
        const target = domain ? storageFields[domain.notesStorageKey] : undefined;
        if (!domain || !target) continue;
        const domainAnswers = asRecord(answers[domainId]);
        const statusEntries = statuses.get(target.status) ?? [];
        for (const question of domain.questions) {
          const selectedAnswer = domainAnswers[question.id];
          if (typeof selectedAnswer === "string" && selectedAnswer.trim()
            && question.options.includes(selectedAnswer)) {
            statusEntries.push(`[question:${question.id}] ${selectedAnswer}`);
          }
        }
        statuses.set(target.status, statusEntries);
        const evidence = Object.entries(domainAnswers)
          .filter((entry): entry is [string, string] =>
            typeof entry[1] === "string" && Boolean(entry[1].trim()))
          .map(([questionId, answer]) => `${questionId}: ${answer}`);
        notes.set(target.notes, [
          ...(notes.get(target.notes) ?? []),
          `[category:${questionnaire.key}:${domainId}]\n${evidence.join("\n")}\n[/category]`,
        ]);
      }
      for (const [field, entries] of statuses) values[field] = entries.join("\n");
      for (const [field, entries] of notes) values[field] = entries.join("\n\n");
      const previousSensoryNotes = typeof values.sensory_notes === "string" ? values.sensory_notes : "";
      values.sensory_notes = `[stepup:selected-domains:v1] ${selected.join(",")}${previousSensoryNotes ? `\n${previousSensoryNotes}` : ""}`;
      const { error } = await admin.from("children").update(values).eq("id", childId).eq("therapist_id", input.session.therapist?.userId);
      if (error) throw safeError(error, "שמירת פרופיל קליני QA נכשלה");
      savedClinicalProfile = profile;
    },
    async readChild(childId) {
      guard();
      const row = await rowById(admin, "children", childId);
      if (!row) return null;
      const diagnosis = String(row.diagnosis ?? "");
      const parsedDiagnosis = diagnosis.match(/^(אבחנה רשמית|בבירור אבחוני):\s*(.*)$/u);
      const sensoryNotes = String(row.sensory_notes ?? "");
      const selected = sensoryNotes.match(/^\[stepup:selected-domains:v1\]\s*(.*)$/mu)?.[1]
        ?.split(",").filter(Boolean) ?? [];
      const cached = savedClinicalProfile;
      return {
        ...row,
        diagnosis: parsedDiagnosis?.[2] ?? diagnosis,
        diagnosisStatus: parsedDiagnosis?.[1] === "אבחנה רשמית" ? "confirmed"
          : parsedDiagnosis?.[1] === "בבירור אבחוני" ? "in_evaluation" : "none",
        selectedDomainIds: selected,
        questionnaireAnswers: cached?.questionnaireAnswers ?? {},
      };
    },
    async seedChildColumns(childId, columns) {
      guard();
      const { error } = await admin.from("children").update(columns)
        .eq("id", childId).eq("therapist_id", input.session.therapist?.userId);
      if (error) throw safeError(error, "הכנת נתוני תיק QA נכשלה");
    },
    async saveApprovedGoals(childId, goals) {
      guard();
      const { error } = await admin.from("children").update({
        yearly_goals: goals,
      }).eq("id", childId).eq("therapist_id", input.session.therapist?.userId);
      if (error) throw safeError(error, "שמירת מטרות QA נכשלה");
    },
    async readApprovedGoals(childId) {
      guard();
      const row = await rowById(admin, "children", childId);
      const goals = row?.yearly_goals;
      return Array.isArray(goals) ? goals.map(asRecord) : [];
    },
    async createIepReport(childId) {
      guard();
      const id = crypto.randomUUID();
      const { data: child, error: childError } = await admin.from("children")
        .select("yearly_goals").eq("id", childId).maybeSingle();
      if (childError) throw safeError(childError, "טעינת מטרות QA למסמך נכשלה");
      const reportGoal = Array.isArray(child?.yearly_goals) && child.yearly_goals.length
        ? asRecord(child.yearly_goals[0])
        : { id: crypto.randomUUID(), description: "מטרה סינתטית", category: "fine_motor" };
      const { error } = await admin.from("ai_reports").insert({
        id,
        child_id: childId,
        therapist_id: input.session.therapist?.userId,
        type: "iep",
        title: "תל״א QA סינתטית",
        content: {
          title: "תל״א QA סינתטית",
          summary: "תוכן סינתטי לצורך אימות טכני",
          goals: [reportGoal],
        },
        ai_model: "qa-deterministic",
        is_read: false,
      });
      if (error) throw safeError(error, "יצירת מסמך QA נכשלה");
      return { id };
    },
    async saveSessionNote({ childId, content }) {
      guard();
      const { data, error } = await admin.from("sessions").insert({
        child_id: childId,
        therapist_id: input.session.therapist?.userId,
        date: runDateOnly(),
        observations: JSON.stringify(content),
      }).select("id").single();
      if (error || !data?.id) throw safeError(error ?? {}, "שמירת מפגש QA נכשלה");
      return { id: String(data.id) };
    },
    async readSessionNote(sessionId) {
      guard();
      const row = await rowById(admin, "sessions", sessionId);
      return row ? { ...row, authorizedForTherapist: row.therapist_id === input.session.therapist?.userId } : null;
    },
    async createSessionPreparation(preparation) {
      guard();
      const childId = typeof preparation.child_id === "string" ? preparation.child_id : "";
      const { data: child, error: childError } = await admin
        .from("children")
        .select("yearly_goals")
        .eq("id", childId)
        .maybeSingle();
      if (childError) throw safeError(childError, "טעינת מטרות QA להכנת מפגש נכשלה");
      const approvedGoal = Array.isArray(child?.yearly_goals)
        ? asRecord(child.yearly_goals[0])
        : {};
      const approvedGoalId = typeof approvedGoal.id === "string" ? approvedGoal.id : "";
      if (!approvedGoalId) throw new Error("נדרשת מטרה מאושרת להכנת מפגש QA");
      const { data, error } = await admin.from("session_preparations").insert({
        child_id: childId,
        therapist_id: preparation.therapist_id,
        session_date: preparation.session_date,
        therapist_instruction: preparation.therapist_instruction,
        status: "ready",
        therapist_plan: { title: "הכנה סינתטית" },
        activities: ["פעילות QA"],
        materials: ["חומר בדיקה"],
        goal_links: [{
          id: approvedGoalId,
          description: approvedGoal.description,
          category: approvedGoal.category,
        }],
        worksheet: { title: "הכנת מפגש" },
        generation_metadata: {
          source: "qa-agent",
          single_goal_focus: { origin: "approved_goal", id: approvedGoalId },
        },
      }).select("id").single();
      if (error || !data?.id) throw safeError(error ?? {}, "שמירת הכנת מפגש QA נכשלה");
      return { id: String(data.id) };
    },
    async readSessionPreparation(preparationId) {
      guard();
      return rowById(admin, "session_preparations", preparationId);
    },
    async readAnnualPlan(childId) {
      guard();
      const { data, error } = await admin.from("annual_work_plans").select("*")
        .eq("child_id", childId).eq("scope", "private").eq("is_active", true)
        .order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw safeError(error, "טעינת תוכנית QA נכשלה");
      return data ? asRecord(data) : null;
    },
  };

  const tokens = new Map<QaOrganizationPrincipal, BrowserSession>();
  const organizationDriver: QaOrganizationFlowDriver = {
    mode: "deterministic",
    async provisionOrganization({ recordOrganization, recordTeamMember }) {
      guard();
      const tag = runTag(input.session.journal.runId);
      const createOrg = async (label: string, joinCode: string) => {
        const row = await checked(
          admin.from("organizations").insert({
            name: `ארגון בדיקה זמני ${label} ${tag}`,
            type: label === "אחר" ? "school" : "clinic",
            join_code: joinCode,
          }).select("id").single(),
          "יצירת ארגון QA נכשלה",
        );
        const id = String(asRecord(row).id ?? "");
        await recordOrganization(id);
        return id;
      };
      const organizationId = await createOrg("ראשי", `QA${tag.toUpperCase()}A`);
      const foreignOrganizationId = await createOrg("אחר", `QA${tag.toUpperCase()}B`);
      const specs: Array<[QaOrganizationPrincipal, string, string, string | null]> = [
        ["manager", "manager", "occupational_therapist", organizationId],
        ["assignedTherapist", "therapist", "ריפוי בעיסוק", organizationId],
        ["kindergartenTeacher", "therapist", "kindergarten_teacher", organizationId],
        ["unassignedStaff", "therapist", "physical_therapist", organizationId],
        ["otherOrganizationUser", "therapist", "occupational_therapist", foreignOrganizationId],
      ];
      for (const [principal, role, profession, orgId] of specs) {
        const member = await provisionMember({
          session: input.session,
          admin,
          anon,
          runId: input.session.journal.runId,
          label: principal,
          role,
          profession,
          organizationId: orgId,
          recordMember: recordTeamMember,
        });
        tokens.set(principal, member);
      }
      return {
        organizationId,
        foreignOrganizationId,
        members: Object.fromEntries(specs.map(([principal]) => {
          const member = tokens.get(principal);
          return [principal, { userId: member?.userId ?? "", profileId: member?.userId ?? "" }];
        })) as Record<QaOrganizationPrincipal, { userId: string; profileId: string }>,
      };
    },
    async request({ method, path, principal, organizationId, body }) {
      guard();
      const token = tokens.get(principal);
      if (!token) throw new Error("משתמש ארגוני לא הוקם לפני הבקשה");
      const url = new URL(path, apiUrl);
      if (organizationId) url.searchParams.set("organization_id", organizationId);
      const response = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${token.accessToken}`,
          "content-type": "application/json",
          "x-organization-id": organizationId,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: "error",
      });
      const contentType = response.headers.get("content-type") ?? "";
      const bytes = Buffer.from(await response.arrayBuffer());
      return {
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        ...(contentType.includes("json") ? { json: JSON.parse(bytes.toString("utf8")) as unknown } : { bytes }),
      };
    },
    downloadSignedUrl: signedDownload,
    async readClinicalProfileContent(profileId) {
      guard();
      const row = await rowById(admin, "school_clinic_child_profiles", profileId);
      if (!row) throw new Error("פרופיל QA ארגוני לא נמצא");
      return asRecord(row.content);
    },
    async writeClinicalProfileContent(profileId, content) {
      guard();
      const { error } = await admin.from("school_clinic_child_profiles")
        .update({ content }).eq("id", profileId);
      if (error) throw safeError(error, "עדכון פרופיל QA ארגוני נכשל");
    },
    async readStorageObject({ bucket, path }) {
      guard();
      const { data, error } = await admin.storage.from(bucket).download(path);
      if (error) throw safeError(error, "קריאת מסמך QA מ-Storage נכשלה");
      return Buffer.from(await data.arrayBuffer());
    },
  };

  let clientDriver: QaClientFlowDriver | undefined;
  let uiDriver: QaUiBrowserDriver | undefined;
  let closeBrowser = async () => {};
  if (!input.skipBrowser) {
    guard();
    const adminSession = await provisionMember({
      session: input.session,
      admin,
      anon,
      runId: input.session.journal.runId,
      label: "web-admin",
      role: "",
      profession: "",
      organizationId: null,
      isAdmin: true,
      recordMember: (userId, profileId) => input.session.recordOrganizationTeamMember(userId, profileId),
    });
    const browser = await createClientDriver({
      environment,
      projectRef: isolated.projectRef,
      appUrl: appUrl.toString(),
      adminSession,
      therapist: () => {
        const therapist = input.session.therapist;
        if (!therapist?.accessToken || !therapist.refreshToken) {
          throw new Error("נדרשים אסימוני משתמש QA זמני לבדיקת הדפדפן");
        }
        return {
          userId: therapist.userId,
          accessToken: therapist.accessToken,
          refreshToken: therapist.refreshToken,
        };
      },
      admin,
      guard,
    });
    clientDriver = browser.driver;
    uiDriver = browser.ui;
    closeBrowser = browser.close;
  }

  const privateFixtures = makePrivateFixtures();
  const prepareClient = async (): Promise<{ childId: string; preparationId: string }> => {
    guard();
    const therapistId = input.session.therapist?.userId;
    if (!therapistId) throw new Error("נדרש משתמש QA זמני להכנת נתוני הדפדפן");
    const privateFixtures = makePrivateFixtures();
    const profileResponse = await privateDriver.request({
      method: "POST",
      path: "/api/profile",
      authenticated: true,
      body: privateFixtures.therapistProfile,
    });
    if (profileResponse.status < 200 || profileResponse.status >= 300) {
      throw new Error(`הכנת פרופיל לדפדפן נכשלה: HTTP ${profileResponse.status}`);
    }
    const response = await privateDriver.request({
      method: "POST",
      path: "/api/children",
      authenticated: true,
      body: privateFixtures.child,
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`הכנת תיק לדפדפן נכשלה: HTTP ${response.status}`);
    }
    const child = asRecord(asRecord(response.json).child);
    const childId = typeof child.id === "string" ? child.id : "";
    if (!childId) throw new Error("הכנת תיק לדפדפן נכשלה: מזהה ילד חסר");
    await input.session.recordChild(childId);
    await privateDriver.saveClinicalChildProfile(childId, privateFixtures.completeClinicalProfile);
    await privateDriver.saveApprovedGoals(childId, [{
      id: crypto.randomUUID(),
      description: "תרגול אחיזה תפקודית",
      category: "fine_motor",
      status: "in_progress",
    }]);

    const preparation = await privateDriver.createSessionPreparation({
      ...privateFixtures.sessionPreparation,
      child_id: childId,
      therapist_id: therapistId,
    });
    await input.session.recordDatabaseRow("session_preparations", preparation.id);
    return { childId, preparationId: preparation.id };
  };
  const organizationFixtures = makeOrganizationFixtures();
  const fixtures: QaAgentFixtures = {
    private: privateFixtures,
    organization: organizationFixtures,
    client: ({ childId, preparationId }) => ({
      appUrl: appUrl.toString(),
      printPath: `/child/${encodeURIComponent(childId)}/preparation/${encodeURIComponent(preparationId)}/worksheet`,
      printExpectedText: "הכנת מפגש",
      childName: privateFixtures.child.name,
      csvPath: "/admin/users",
      csvButtonName: "ייצוא CSV",
      csvExpectedHeaders: CSV_HEADERS,
    }),
  };
  const drivers: QaAgentDrivers = {
    private: privateDriver,
    organization: organizationDriver,
    ...(clientDriver ? { client: clientDriver } : {}),
    ...(uiDriver ? { ui: uiDriver } : {}),
  };
  return { drivers, fixtures, prepareClient, close: closeBrowser };
}

