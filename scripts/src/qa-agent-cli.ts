import { randomBytes } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, request as httpRequest, type Server } from "node:http";
import { connect as netConnect } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

type JsonRecord = Record<string, unknown>;
type CliOptions = {
  skipBrowser: boolean;
  noEmail: boolean;
  liveEmail: boolean;
  liveAi: boolean;
  scope: "private" | "organization" | "client" | "all";
  reportFile?: string;
};

const testEnvironmentNames = [
  "SUPABASE_TEST_URL",
  "SUPABASE_TEST_ANON_KEY",
  "SUPABASE_TEST_SERVICE_ROLE_KEY",
  "SUPABASE_TEST_PROJECT_REF",
  "SUPABASE_PRODUCTION_URL",
] as const;

function parseOptions(args: string[]): CliOptions {
  const result: CliOptions = {
    skipBrowser: false,
    noEmail: false,
    liveEmail: false,
    liveAi: process.env.QA_AGENT_LIVE_AI === "true",
    scope: "all",
  };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--skip-browser") result.skipBrowser = true;
    else if (argument === "--no-email") result.noEmail = true;
    else if (argument === "--live-email") result.liveEmail = true;
    else if (argument === "--live-ai") result.liveAi = true;
    else if (argument === "--scope") {
      const value = args[index + 1];
      if (value !== "private" && value !== "organization" && value !== "client" && value !== "all") {
        throw new Error("--scope חייב להיות private, organization, client או all");
      }
      result.scope = value;
      index += 1;
    }
    else if (argument === "--report-file") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new Error("יש לציין נתיב אחרי --report-file");
      result.reportFile = value;
      index += 1;
    } else {
      throw new Error(`אפשרות לא מוכרת לסוכן QA: ${argument}`);
    }
  }
  if (result.noEmail && result.liveEmail) {
    throw new Error("--no-email ו--live-email אינם יכולים לפעול יחד");
  }
  return result;
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function schemaValue(
  schemaInput: unknown,
  root: JsonRecord,
  depth = 0,
  path = "$",
  arrayIndex = 0,
): unknown {
  if (depth > 18) return null;
  const schema = asRecord(schemaInput);
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/")) {
    const referenced = schema.$ref.slice(2).split("/").reduce<unknown>((current, key) => {
      if (!current || typeof current !== "object") return undefined;
      return (current as JsonRecord)[key.replaceAll("~1", "/").replaceAll("~0", "~")];
    }, root);
    if (referenced) return schemaValue(referenced, root, depth + 1, path, arrayIndex);
  }
  if ("const" in schema) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length) {
    let selectedIndex = arrayIndex;
    const activityBankIndex = path.match(/activityBanks\[(\d+)\]/u);
    if (/\.goalIndex$/u.test(path) && activityBankIndex) {
      selectedIndex = Math.floor(Number(activityBankIndex[1]) / 3);
    } else if (/\.periodIndex$/u.test(path) && activityBankIndex) {
      selectedIndex = Number(activityBankIndex[1]) % 3;
    }
    return schema.enum[selectedIndex % schema.enum.length];
  }
  const alternatives = Array.isArray(schema.anyOf)
    ? schema.anyOf
    : Array.isArray(schema.oneOf)
      ? schema.oneOf
      : undefined;
  if (alternatives?.length) {
    const chosen = alternatives.find((candidate) => asRecord(candidate).type !== "null") ?? alternatives[0];
    return schemaValue(chosen, root, depth + 1, path, arrayIndex);
  }
  const rawType = schema.type;
  const type = Array.isArray(rawType)
    ? rawType.find((candidate) => candidate !== "null")
    : rawType;
  if (type === "object" || schema.properties) {
    const properties = asRecord(schema.properties);
    return Object.fromEntries(
      Object.entries(properties).map(([key, child]) => [
        key,
        schemaValue(child, root, depth + 1, `${path}.${key}`, arrayIndex),
      ]),
    );
  }
  if (type === "array" || schema.items) {
    const minItems = Math.max(0, Number(schema.minItems) || 0);
    const maxItems = Number(schema.maxItems);
    const requestedCount = path.endsWith(".blocks") && Number.isFinite(maxItems)
      ? maxItems
      : Math.max(1, minItems);
    const count = Math.min(100, requestedCount);
    return Array.from({ length: count }, (_unused, index) =>
      schemaValue(schema.items, root, depth + 1, `${path}[${index}]`, index));
  }
  if (type === "boolean") return false;
  if (type === "integer" || type === "number") {
    const minimum = Number(schema.minimum ?? 0);
    const exclusiveMinimum = Number(schema.exclusiveMinimum);
    const start = Number.isFinite(exclusiveMinimum) ? exclusiveMinimum + 1 : minimum;
    const chosen = start + arrayIndex;
    const maximum = Number(schema.maximum);
    const bounded = Number.isFinite(maximum) ? Math.min(chosen, maximum) : chosen;
    return Number.isFinite(bounded) ? bounded : 1;
  }
  if (type === "null") return null;
  if (type === "string" || !type) {
    if (schema.format === "date") return "2026-12-26";
    if (schema.format === "date-time") return "2026-12-26T10:00:00.000Z";
    const pathNumber = [...path].reduce(
      (total, character) => (total * 31 + character.charCodeAt(0)) % 1_000_003,
      7,
    );
    const minLength = Math.max(1, Number(schema.minLength) || 1);
    const maxLength = Math.max(minLength, Number(schema.maxLength) || 500);
    let value = /successIndicators\[\d+\]$/u.test(path)
      ? `ב-${arrayIndex + 3} מתוך 5 הזדמנויות נצפה ביצוע עצמאי ברור (${pathNumber})`
      : `תרגול QA ${pathNumber}-${arrayIndex + 1} מותאם ותפקודי במסגרת הפעילות`;
    while (value.length < minLength) value += " באופן הדרגתי ומותאם";
    if (value.length > maxLength) value = value.slice(0, maxLength);
    return value;
  }
  return null;
}

async function readJsonRequest(request: import("node:http").IncomingMessage): Promise<JsonRecord> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return {};
  }
}

function deterministicResponse(body: JsonRecord): JsonRecord {
  const format = asRecord(body.response_format);
  const schemaWrapper = asRecord(format.json_schema);
  const schema = asRecord(schemaWrapper.schema);
  if (Object.keys(schema).length) return asRecord(schemaValue(schema, schema));

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const prompt = messages
    .map((message) => {
      const content = asRecord(message).content;
      return typeof content === "string" ? content : "";
    })
    .join("\n");
  if (/parent_snapshot|עדכון להורים/iu.test(prompt)) {
    return {
      kind: "parent_snapshot",
      title: "עדכון להורים",
      summary: "נוצר עדכון סינתטי לצורך אימות מסלול ה-QA.",
      strengths_and_successes: [],
      homeTip: "",
    };
  }
  if (/progress_check|goal_analysis|בדיקת התקדמות|סיכום טיפול/iu.test(prompt)) {
    return {
      kind: "treatment_summary",
      title: "סיכום טיפול",
      goal_analysis: [],
      strengths_and_successes: [],
      summary: "נוצר סיכום סינתטי לצורך אימות מסלול ה-QA.",
      progress: "הסיכום הופק במנוע בדיקה מקומי.",
      recommendations: [],
      trends: [],
      alerts: [],
    };
  }
  return { status: "ok", text: "מענה סינתטי מקומי לבדיקת QA" };
}

async function startDeterministicAiMock(): Promise<{ baseUrl: string; close(): Promise<void> }> {
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      response.writeHead(404, { "content-type": "application/json" }).end("{}");
      return;
    }
    const body = await readJsonRequest(request);
    const generated = deterministicResponse(body);
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      id: "qa-agent-deterministic-completion",
      object: "chat.completion",
      created: 1,
      model: typeof body.model === "string" ? body.model : "qa-agent-deterministic",
      choices: [{
        index: 0,
        message: { role: "assistant", content: JSON.stringify(generated) },
        finish_reason: "stop",
      }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }));
  });
  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("לא נמצא פורט למנוע AI דטרמיניסטי");
  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    close: () => closeServer(server),
  };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolveClose) => {
    server.closeAllConnections();
    server.close(() => resolveClose());
  });
}

function safeApiEnvironment(input: {
  port: number;
  appUrl: string;
  deterministicAiUrl?: string;
  liveAi: boolean;
}): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    LANG: process.env.LANG,
    CI: process.env.CI,
  };
  for (const name of testEnvironmentNames) {
    if (process.env[name] !== undefined) environment[name] = process.env[name];
  }
  environment.PORT = String(input.port);
  environment.BASE_PATH = "/";
  environment.NODE_ENV = "development";
  environment.DATABASE_URL = "postgres://qa:qa@127.0.0.1:1/qa-agent-never-connect";
  environment.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
  environment.VITE_SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
  environment.VITE_SUPABASE_ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
  environment.SUPABASE_PRODUCTION_URL = process.env.SUPABASE_PRODUCTION_URL ?? "";
  environment.SESSION_SECRET = randomBytes(32).toString("hex");
  environment.APP_PUBLIC_URL = input.appUrl;
  environment.APP_URL = input.appUrl;
  environment.EMAIL_DELIVERY_DISABLED = "1";
  environment.EMAIL_DELIVERY_TEST_MODE = "1";
  environment.DISABLE_DEV_STARTUP_SIDE_EFFECTS = "1";
  environment.DISABLE_AUTH_BAN_SYNC = "1";
  environment.AUTH_BAN_SYNC_PRODUCTION_APPROVED = "false";
  environment.AI_LIVE_TESTS_DISABLED = "0";
  environment.QA_AGENT_SKIP_ENV_FILE = "1";
  environment.QA_AGENT_LIVE_AI = input.liveAi ? "true" : "false";
  environment.QA_AGENT_SAFE_STRUCTURED_LOGS = "true";
  if (input.liveAi) {
    environment.AI_INTEGRATIONS_OPENAI_API_KEY = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    environment.AI_INTEGRATIONS_OPENAI_BASE_URL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  } else {
    environment.AI_INTEGRATIONS_OPENAI_API_KEY = "qa-agent-local-only";
    environment.AI_INTEGRATIONS_OPENAI_BASE_URL = input.deterministicAiUrl ?? "";
  }
  return environment;
}

function startChild(label: string, args: string[], cwd: string, environment: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn("pnpm", args, {
    cwd,
    env: environment,
    stdio: label === "API" ? ["ignore", "pipe", "pipe"] : "ignore",
    detached: true,
  });
  if (label === "API") {
    const pendingByStream: Record<"stdout" | "stderr", string> = { stdout: "", stderr: "" };
    let annualDiagnostic: Record<string, string | number> | undefined;
    const flushAnnualDiagnostic = () => {
      if (annualDiagnostic && Number(annualDiagnostic.statusCode) >= 500) {
        console.log(JSON.stringify(annualDiagnostic));
      }
      annualDiagnostic = undefined;
    };
    const captureSafeFields = (line: string) => {
      if (!annualDiagnostic) return;
      const stage = line.match(/\bstage\s*[:=]\s*["']?([a-z_]{1,48})/iu)?.[1];
      const errorCode = line.match(/\berrorCode\s*[:=]\s*["']?([a-z0-9_-]{1,80})/iu)?.[1];
      const statusCode = line.match(/\bstatusCode\s*[:=]\s*["']?(\d{3})/iu)?.[1];
      if (stage) annualDiagnostic.stage = stage;
      if (errorCode) annualDiagnostic.errorCode = errorCode;
      if (statusCode) annualDiagnostic.statusCode = Number(statusCode);
    };
    const inspectLine = (line: string) => {
      let parsed: JsonRecord | undefined;
      try {
        parsed = asRecord(JSON.parse(line));
      } catch {
        // Development logs may be pretty-printed rather than JSON.
      }
      if (parsed && ["annual_plan.generate_failed", "annual_plan.save_failed"].includes(String(parsed.event))) {
        if (typeof parsed.statusCode !== "number" || parsed.statusCode < 500) return;
        const event = String(parsed.event);
        const stage = typeof parsed.stage === "string" && /^[a-z_]{1,48}$/u.test(parsed.stage)
          ? parsed.stage
          : undefined;
        const errorCode = typeof parsed.errorCode === "string" && /^[a-z0-9_-]{1,80}$/iu.test(parsed.errorCode)
          ? parsed.errorCode
          : undefined;
        console.log(JSON.stringify({
          diagnostic: "annual_plan",
          event,
          ...(stage ? { stage } : {}),
          ...(errorCode ? { errorCode } : {}),
          ...(typeof parsed.statusCode === "number" ? { statusCode: parsed.statusCode } : {}),
        }));
        return;
      }
      const event = line.match(/\b(annual_plan\.(?:generate_failed|save_failed))\b/u)?.[1];
      if (event) {
        if (annualDiagnostic?.event !== event) {
          flushAnnualDiagnostic();
          annualDiagnostic = { diagnostic: "annual_plan", event };
        }
        captureSafeFields(line);
        return;
      }
      if (/^\s*(?:\[|\d{4}-\d{2}-\d{2}T)/u.test(line) && annualDiagnostic
        && !/\b(?:stage|errorCode|statusCode)\s*[:=]/u.test(line)) {
        flushAnnualDiagnostic();
      }
      captureSafeFields(line);
    };
    const inspectChunk = (stream: "stdout" | "stderr", chunk: Buffer | string) => {
      const pending = pendingByStream[stream] + chunk.toString();
      const lines = pending.split(/\r?\n/u);
      pendingByStream[stream] = lines.pop() ?? "";
      for (const line of lines) {
        inspectLine(line);
      }
    };
    child.stdout?.on("data", (chunk) => inspectChunk("stdout", chunk));
    child.stderr?.on("data", (chunk) => inspectChunk("stderr", chunk));
    child.once("exit", flushAnnualDiagnostic);
  }
  child.on("error", () => {});
  return child;
}

async function waitForHttp(url: string, child: ChildProcess, label: string): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${label} המקומי נסגר לפני שהתחיל`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch {
      // Retry while the local service starts.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 350));
  }
  throw new Error(`${label} המקומי לא עלה בזמן`);
}

function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.killed) return Promise.resolve();
  try {
    if (child.pid) process.kill(-child.pid, "SIGTERM");
    else child.kill("SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  return new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
      resolveStop();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveStop();
    });
  });
}

async function startBrowserProxy(apiPort: number, vitePort: number): Promise<{
  server: Server;
  baseUrl: string;
}> {
  const server = createServer((incoming, outgoing) => {
    const apiRequest = (incoming.url ?? "/").startsWith("/api");
    const port = apiRequest ? apiPort : vitePort;
    const proxy = httpRequest({
      hostname: "127.0.0.1",
      port,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: `127.0.0.1:${port}` },
    }, (upstream) => {
      outgoing.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(outgoing);
    });
    proxy.on("error", () => {
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end("local test proxy failed");
    });
    incoming.pipe(proxy);
  });
  server.on("upgrade", (incoming, socket, head) => {
    const port = (incoming.url ?? "/").startsWith("/api") ? apiPort : vitePort;
    const upstream = netConnect(port, "127.0.0.1", () => {
      const headers = Object.entries(incoming.headers)
        .filter((entry): entry is [string, string | string[]] => entry[1] !== undefined)
        .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : value}`);
      upstream.write([
        `${incoming.method ?? "GET"} ${incoming.url ?? "/"} HTTP/${incoming.httpVersion}`,
        `Host: 127.0.0.1:${port}`,
        ...headers.filter((header) => !header.toLowerCase().startsWith("host:")),
        "",
        "",
      ].join("\r\n"));
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on("error", () => socket.destroy());
  });
  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("לא נמצא פורט לשרת האפליקציה המקומי");
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

function parseSafeReportPath(root: string, fileName: string): string {
  const target = isAbsolute(fileName) ? resolve(fileName) : resolve(root, fileName);
  const pathFromRoot = relative(root, target);
  if (!pathFromRoot || pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) {
    throw new Error("קובץ הדוח חייב להישמר בתוך תיקיית הפרויקט");
  }
  return target;
}

async function main(): Promise<void> {
  const cliArgs = process.argv.slice(2);
  const options = parseOptions(cliArgs[0] === "--" ? cliArgs.slice(1) : cliArgs);
  const root = resolve(process.cwd(), "..");
  const qaModuleUrl = pathToFileURL(resolve(
    root,
    "artifacts/api-server/src/lib/qa-agent/index.ts",
  )).href;
  type RuntimeSession = {
    journal: { cleanup: { status: string } };
    cleanup(): Promise<void>;
  };
  type RuntimeModule = {
    assertIsolatedQaEnvironment(environment?: NodeJS.ProcessEnv): unknown;
    createQaAgentSession(): Promise<RuntimeSession>;
    createLiveQaAgentDrivers(input: {
      session: RuntimeSession;
      apiBaseUrl: string;
      appBaseUrl: string;
      skipBrowser?: boolean;
      environment?: NodeJS.ProcessEnv;
    }): Promise<{
      drivers: unknown;
      fixtures: unknown;
      prepareClient?(): Promise<{ childId: string; preparationId: string }>;
      close(): Promise<void>;
    }>;
    runFullTechnicalQaAgent(input: {
      session: RuntimeSession;
      scope: CliOptions["scope"];
      noEmail?: boolean;
      liveEmail?: boolean;
      createRuntime(session: RuntimeSession): Promise<{
        drivers: unknown;
        fixtures: unknown;
        prepareClient?(): Promise<{ childId: string; preparationId: string }>;
        close(): Promise<void>;
      }>;
    }): Promise<{
      status: string;
      runId: string;
      privateSteps: number;
      organizationSteps: number;
      clientBrowserSteps: number;
      totalFileFlowsInspected: number;
      browserSkipped: boolean;
      emailStatus: string;
      summary: unknown;
      errors: string[];
    }>;
    createSafeQaReport(result: unknown): Record<string, unknown>;
  };
  const qa = await import(qaModuleUrl) as RuntimeModule;
  qa.assertIsolatedQaEnvironment(process.env);
  if (options.liveAi) {
    if (!process.env.AI_INTEGRATIONS_OPENAI_API_KEY || !process.env.AI_INTEGRATIONS_OPENAI_BASE_URL) {
      throw new Error("הפעלת AI חי דורשת תצורת ספק מפורשת");
    }
    process.env.QA_AGENT_LIVE_AI = "true";
  }

  const aiMock = options.liveAi ? undefined : await startDeterministicAiMock();
  const apiPort = await new Promise<number>((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else if (address && typeof address !== "string") resolvePort(address.port);
        else reject(new Error("לא נמצא פורט לשרת API"));
      });
    });
  });
  const browserScope = options.scope === "client" || options.scope === "all";
  const runBrowser = browserScope && !options.skipBrowser;
  const vitePort = runBrowser ? await new Promise<number>((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else if (address && typeof address !== "string") resolvePort(address.port);
        else reject(new Error("לא נמצא פורט ל-Vite"));
      });
    });
  }) : 0;
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const apiRoot = `${apiUrl}/`;
  const viteUrl = runBrowser ? `http://127.0.0.1:${vitePort}` : "http://127.0.0.1:5173";
  let proxy: { server: Server; baseUrl: string } | undefined;
  let apiChild: ChildProcess | undefined;
  let viteChild: ChildProcess | undefined;
  let session: Awaited<ReturnType<typeof qa.createQaAgentSession>> | undefined;
  try {
    apiChild = startChild(
      "API",
      ["--filter", "@workspace/api-server", "run", "dev"],
      root,
      safeApiEnvironment({
        port: apiPort,
        appUrl: viteUrl,
        deterministicAiUrl: aiMock?.baseUrl,
        liveAi: options.liveAi,
      }),
    );
    await waitForHttp(`${apiUrl}/api/healthz`, apiChild, "שרת ה-API");

    if (runBrowser) {
      viteChild = startChild(
        "Vite",
        ["--filter", "@workspace/stepup", "exec", "vite", "--config", "vite.config.ts", "--host", "127.0.0.1", "--port", String(vitePort), "--strictPort"],
        root,
        {
          ...safeApiEnvironment({
            port: vitePort,
            appUrl: `http://127.0.0.1:${vitePort}`,
            deterministicAiUrl: aiMock?.baseUrl,
            liveAi: options.liveAi,
          }),
          VITE_SUPABASE_URL: process.env.SUPABASE_TEST_URL ?? "",
          VITE_SUPABASE_ANON_KEY: process.env.SUPABASE_TEST_ANON_KEY ?? "",
        },
      );
      await waitForHttp(viteUrl, viteChild, "אפליקציית StepUp");
      proxy = await startBrowserProxy(apiPort, vitePort);
    }

    session = await qa.createQaAgentSession();
    const result = await qa.runFullTechnicalQaAgent({
      session,
      scope: options.scope,
      noEmail: options.noEmail,
      liveEmail: options.liveEmail,
      createRuntime: async (activeSession) => {
        const live = await qa.createLiveQaAgentDrivers({
          session: activeSession,
          apiBaseUrl: apiRoot,
          appBaseUrl: proxy?.baseUrl ?? viteUrl,
          skipBrowser: !runBrowser,
        });
        return live;
      },
    });
    if (options.reportFile) {
      const reportPath = parseSafeReportPath(root, options.reportFile);
      const safeReport = qa.createSafeQaReport(result);
      await mkdir(resolve(reportPath, ".."), { recursive: true });
      await writeFile(reportPath, `${JSON.stringify(safeReport, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    }
    const safeResult = asRecord(qa.createSafeQaReport(result));
    const summary = asRecord(result.summary);
    const actions = Array.isArray(summary.actions) ? summary.actions.map(asRecord) : [];
    const cleanup = asRecord(summary.cleanup);
    console.log(JSON.stringify({
      status: result.status,
      scope: options.scope,
      privateSteps: result.privateSteps,
      organizationSteps: result.organizationSteps,
      clientBrowserSteps: result.clientBrowserSteps,
      totalFileFlowsInspected: result.totalFileFlowsInspected,
      browserSkipped: result.browserSkipped,
      emailStatus: result.emailStatus,
      confirmedActions: actions.filter((action) => action.status === "confirmed").length,
      failedActions: actions.filter((action) => action.status === "failed").length,
      failedActionNames: actions
        .filter((action) => action.status === "failed" && typeof action.action === "string")
        .map((action) => String(action.action).slice(0, 120)),
      verifiedFiles: actions.filter((action) => action.fileVerified === true).length,
      cleanup: {
        status: cleanup.status,
        storage: cleanup.storage,
        database: cleanup.database,
        auth: cleanup.auth,
      },
      errors: safeResult.errors ?? [],
    }));
    if (result.status !== "passed") process.exitCode = 1;
  } finally {
    if (session && session.journal.cleanup.status !== "confirmed") {
      try {
        await session.cleanup();
      } catch {
        process.exitCode = 1;
      }
    }
    if (proxy) await closeServer(proxy.server);
    if (viteChild) await stopChild(viteChild);
    if (apiChild) await stopChild(apiChild);
    await aiMock?.close();
  }
}

main().catch((error: unknown) => {
  const safeMessage = error instanceof Error ? error.message : "שגיאת הרצת QA";
  console.error(safeMessage.slice(0, 500));
  process.exitCode = 1;
});
