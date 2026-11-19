import process from "node:process";
import { randomUUID } from "node:crypto";
import {
  cleanupManagedBrowserFixture,
  createPort,
  createManagedBrowserFixture,
  launchChromium,
  recoverInterruptedRuns,
  requiredEnv,
  stopService,
  startProxy,
  startService,
  waitForExpression,
  waitForHttp,
} from "./organization-browser-smoke.mjs";

const testUrl = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const testProjectRef = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const basePath = "/stepup-school-clinic/";

async function insertTestRow(table, row) {
  const response = await fetch(`${testUrl}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(row),
  });
  if (!response.ok) {
    throw new Error(`Could not create isolated TACHI browser fixture in ${table}: HTTP ${response.status}`);
  }
  return response.json();
}

async function deleteTestRows(table, filter) {
  const response = await fetch(`${testUrl}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Could not clean isolated TACHI browser fixture from ${table}: HTTP ${response.status}`);
  }
}

async function signInTestUser(account) {
  const response = await fetch(`${testUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  if (!response.ok) {
    throw new Error(`Disposable organization user sign-in failed: HTTP ${response.status}`);
  }
  return response.json();
}

async function syncApprovedTachiGoal({ organizationId, childId, actorId, planId }) {
  const sourceKey =
    `org:${organizationId}:child:${childId}:track:tachi:plan:${planId}:goal:annual-goal-1:objective:objective-1`;
  const response = await fetch(`${testUrl}/rest/v1/rpc/sync_school_clinic_active_goal_pool`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_organization_id: organizationId,
      p_child_id: childId,
      p_actor_id: actorId,
      p_rows: [{
        title: "תצטרף למשחק לאחר הזמנה אחת.",
        category: "חברתי והשתתפות בקבוצת השווים",
        owner_therapist_id: actorId,
        source_track: "tachi",
        source_key: sourceKey,
        source_plan_id: planId,
        source_goal_id: "annual-goal-1",
        source_objective_id: "objective-1",
        source_metadata: {
          sourceLabel: "תח״י",
          profession: "מחנכת כיתה",
          parentGoal: "תצטרף למשחק קצר.",
          environment: "מסגרת הלמידה",
          successIndicator: "בארבע מתוך חמש הזדמנויות.",
          measureMethod: "תצפית",
          timeframe: "עד הערכת אמצע שנה",
          modifications: { types: ["התאמה"], details: "הזמנה חזותית." },
          responsibleRole: "מחנכת כיתה",
          responsiblePersonId: actorId,
        },
      }],
    }),
  });
  if (!response.ok) {
    throw new Error(`Could not sync the approved TACHI objective into the isolated active pool: HTTP ${response.status}`);
  }
  const rows = await response.json();
  const activeGoal = Array.isArray(rows)
    ? rows.find((row) => row.source_key === sourceKey && row.is_active === true)
    : null;
  if (!activeGoal?.id) {
    throw new Error("The approved TACHI objective was not returned as an active goal-pool row");
  }
  return activeGoal;
}

async function main() {
  requiredEnv();
  await recoverInterruptedRuns();
  const fixture = await createManagedBrowserFixture();
  let api;
  let vite;
  let proxy;
  let browser;
  let tachiChild;
  let tachiPlanId;
  try {
    const now = new Date();
    const schoolYearStart = now.getMonth() + 1 >= 9 ? now.getFullYear() : now.getFullYear() - 1;
    const schoolYear = `${schoolYearStart}-${schoolYearStart + 1}`;
    tachiPlanId = randomUUID();
    [tachiChild] = await insertTestRow("school_clinic_children", {
      organization_id: fixture.organization.id,
      name: `ילד תח״י בדיקת דפדפן ${fixture.runTag}`,
      age: 5,
      class_name: "גן חובה",
      status: "פעיל",
      active_track: "tachi",
      active_track_manually_set: true,
      created_by: fixture.user.id,
    });
    await insertTestRow("organization_educational_settings", {
      organization_id: fixture.organization.id,
      enabled_setting_types: ["mainstream_personal_eligibility"],
      updated_by: fixture.managerUser.id,
    });
    await insertTestRow("school_clinic_child_educational_settings", {
      organization_id: fixture.organization.id,
      child_id: tachiChild.id,
      school_year: schoolYear,
      setting_type: "mainstream_personal_eligibility",
      updated_by: fixture.managerUser.id,
    });
    await insertTestRow("school_clinic_child_assignments", {
      organization_id: fixture.organization.id,
      child_id: tachiChild.id,
      therapist_id: fixture.user.id,
      role: "מובילה",
      status: "פעילה",
      start_date: `${schoolYearStart}-09-01`,
      created_by: fixture.user.id,
    });
    await insertTestRow("organization_plan_documents", {
      id: tachiPlanId,
      organization_id: fixture.organization.id,
      child_id: tachiChild.id,
      document_type: "tachi_inclusion_plan",
      school_year: schoolYear,
      period: "beginning",
      discipline_key: null,
      author_id: fixture.user.id,
      updated_by: fixture.user.id,
      status: "approved",
      version: 1,
      institutional_approved_by: fixture.managerUser.id,
      institutional_approved_at: now.toISOString(),
      content: {
        values: { committee_reference_type: "לא תועד", evaluation_stage: "גיבוש תחילת שנה" },
        repeatSections: {
          tachi_goals: [{
            id: "annual-goal-1",
            values: { annual_goal: "תצטרף למשחק קצר." },
            objectives: [{
              id: "objective-1",
              values: { objective: "תצטרף למשחק לאחר הזמנה אחת." },
            }],
          }],
        },
      },
    });
    const activeTachiGoal = await syncApprovedTachiGoal({
      organizationId: fixture.organization.id,
      childId: tachiChild.id,
      actorId: fixture.user.id,
      planId: tachiPlanId,
    });
    const apiPort = await createPort();
    const vitePort = await createPort();
    api = startService(
      "school-clinic-track-api",
      "pnpm",
      ["--filter", "@workspace/api-server", "run", "dev"],
      {
        ...process.env,
        VITE_SUPABASE_URL: testUrl,
        VITE_SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceKey,
        SUPABASE_PRODUCTION_URL: process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL,
        PORT: String(apiPort),
        NODE_ENV: "development",
        EMAIL_DELIVERY_DISABLED: "1",
        DISABLE_AUTH_BAN_SYNC: "1",
      },
    );
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/healthz`, api, "the test API server");
    vite = startService(
      "school-clinic-track-web",
      "pnpm",
      ["--filter", "@workspace/stepup-school-clinic", "run", "dev"],
      {
        ...process.env,
        VITE_SUPABASE_URL: testUrl,
        VITE_SUPABASE_ANON_KEY: anonKey,
        PORT: String(vitePort),
        BASE_PATH: basePath,
      },
    );
    await waitForHttp(`http://127.0.0.1:${vitePort}${basePath}`, vite, "the school/clinic test app");
    proxy = await startProxy(vitePort, apiPort, { enabled: false });
    const baseUrl = `http://127.0.0.1:${proxy.port}`;
    await waitForHttp(`${baseUrl}${basePath}`, null, "the authenticated test proxy");

    const session = await signInTestUser(fixture.user);
    const storageSession = {
      ...session,
      expires_at: session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600),
    };
    browser = await launchChromium();
    await browser.client.send("Page.enable");
    await browser.client.send("Runtime.enable");
    await browser.client.send("Network.enable");
    await browser.client.send("Page.navigate", { url: `${baseUrl}${basePath}` });
    await waitForExpression(browser.client, "Boolean(document.querySelector('#root'))", "the school/clinic app shell");
    const storageKey = `sb-${testProjectRef}-auth-token`;
    await browser.client.evaluate(
      `localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(JSON.stringify(storageSession))})`,
    );

    const childrenPath = `${basePath}org/${fixture.organization.id}/children`;
    await browser.client.send("Page.navigate", { url: `${baseUrl}${childrenPath}` });
    const childRow = `[data-testid="row-child-${fixture.child.id}"]`;
    const tachiChildRow = `[data-testid="row-child-${tachiChild.id}"]`;
    const ecologyFilter = '[data-testid="button-track-filter-ecological_tala"]';
    const tachiFilter = '[data-testid="button-track-filter-tachi"]';
    await waitForExpression(
      browser.client,
      `window.location.pathname === ${JSON.stringify(childrenPath)}`
        + ` && Boolean(document.querySelector(${JSON.stringify(childRow)}))`
        + ` && Boolean(document.querySelector(${JSON.stringify(tachiChildRow)}))`
        + ` && Boolean(document.querySelector(${JSON.stringify(ecologyFilter)}))`
        + ` && Boolean(document.querySelector(${JSON.stringify(tachiFilter)}))`,
      "signed-in organization list with both track filters",
    );
    await browser.client.evaluate(`document.querySelector(${JSON.stringify(tachiFilter)})?.click()`);
    await waitForExpression(
      browser.client,
      `!document.querySelector(${JSON.stringify(childRow)}) && Boolean(document.querySelector(${JSON.stringify(tachiChildRow)}))`,
      "TACHI filter excluding ecological children and showing the TACHI child",
    );
    await browser.client.evaluate(`document.querySelector(${JSON.stringify(ecologyFilter)})?.click()`);
    await waitForExpression(browser.client, `Boolean(document.querySelector(${JSON.stringify(childRow)}))`, "ecological filter restoring the child");

    const childPath = `${basePath}org/${fixture.organization.id}/children/${fixture.child.id}`;
    await browser.client.send("Page.navigate", { url: `${baseUrl}${childPath}` });
    await waitForExpression(
      browser.client,
      `window.location.pathname === ${JSON.stringify(childPath)}`
        + ` && document.querySelector('[data-testid="child-active-track"]')?.textContent?.includes("תל״א משותפת")`,
      "the signed-in child's active-track badge",
    );
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="button-new-plan-document"]')?.textContent?.includes("יצירת תל״א אישית שלי")`,
      "the therapist's independent discipline-plan action",
    );
    const tachiPath = `${basePath}org/${fixture.organization.id}/children/${tachiChild.id}`;
    await browser.client.send("Page.navigate", { url: `${baseUrl}${tachiPath}` });
    await waitForExpression(
      browser.client,
      `window.location.pathname === ${JSON.stringify(tachiPath)}`
        + ` && document.querySelector('[data-testid="child-active-track"]')?.textContent?.includes("תח״י")`
        + ` && Boolean(document.querySelector('[data-testid="tab-tachi-plan"]'))`,
      "the signed-in TACHI child track badge",
    );
    await browser.client.evaluate(`document.querySelector('[data-testid="button-add-session"]')?.click()`);
    const objectiveSelector = `[data-testid="checkbox-session-goal-${activeTachiGoal.id}"]`;
    await waitForExpression(browser.client, `Boolean(document.querySelector(${JSON.stringify(objectiveSelector)}))`, "the approved TACHI objective in the session form");
    await browser.client.evaluate(`document.querySelector(${JSON.stringify(objectiveSelector)})?.click()`);
    await browser.client.evaluate(`(() => { const field = document.querySelector('[data-testid="textarea-session-note"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, "תרגול בדיקה: הצטרפה למשחק"); field.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    const statusSelector = `[data-testid="select-session-goal-status-${activeTachiGoal.id}"]`;
    await browser.client.evaluate(`(() => { const field = document.querySelector(${JSON.stringify(statusSelector)}); if (!field) return; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(field, "achieved"); field.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await browser.client.evaluate(`document.querySelector('[data-testid="button-save-session"]')?.click()`);
    await waitForExpression(
      browser.client,
      `document.body.innerText.includes("תרגול בדיקה: הצטרפה למשחק") && !document.querySelector('[data-testid="button-save-session"]')`,
      "saving the linked TACHI practice session",
    );
    await browser.client.send("Page.navigate", { url: `${baseUrl}${tachiPath}` });
    await waitForExpression(
      browser.client,
      `window.location.pathname === ${JSON.stringify(tachiPath)}`
        + ` && Boolean(document.querySelector('[data-testid="tab-tachi-plan"]'))`,
      "reopening the TACHI child record",
    );
    await browser.client.evaluate(`document.querySelector('[data-testid="tab-tachi-plan"]')?.click()`);
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="tab-tachi-plan"]')?.getAttribute('aria-pressed') === 'true'`,
      "reselecting the TACHI plan after reopening the child record",
    );
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="tachi-practice-summary"]')?.innerText?.includes("תרגול בדיקה: הצטרפה למשחק")`,
      "reopened TACHI evaluation context with the linked session",
    );
    const docxResult = await browser.client.evaluate(
      `(async () => { const session = JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})); const response = await fetch(${JSON.stringify(`/api/school-clinic/children/${tachiChild.id}/plan-documents/${tachiPlanId}/docx`)}, { headers: { Authorization: "Bearer " + session.access_token, "X-Organization-Id": ${JSON.stringify(fixture.organization.id)} } }); const bytes = await response.arrayBuffer(); return { status: response.status, contentType: response.headers.get("content-type"), size: bytes.byteLength, error: response.ok ? "" : new TextDecoder().decode(bytes) }; })()`,
    );
    if (docxResult.status !== 200 || !docxResult.contentType?.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document") || docxResult.size < 1000) {
      throw new Error(`TACHI DOCX export did not complete: ${JSON.stringify(docxResult)}`);
    }
    console.log("[school-clinic-track-browser-smoke] PASS signed-in TACHI selection, linked session save/reopen, evaluation evidence, and Word export");
  } finally {
    await browser?.close();
    if (proxy) {
      await proxy.close();
    }
    await Promise.allSettled([stopService(api), stopService(vite)]);
    if (tachiChild?.id) {
      await deleteTestRows("school_clinic_sessions", `child_id=eq.${encodeURIComponent(tachiChild.id)}`).catch((error) => console.error(error));
      await deleteTestRows("organization_plan_documents", `child_id=eq.${encodeURIComponent(tachiChild.id)}`).catch((error) => console.error(error));
      await deleteTestRows("school_clinic_child_educational_settings", `child_id=eq.${encodeURIComponent(tachiChild.id)}`).catch((error) => console.error(error));
      await deleteTestRows("school_clinic_child_assignments", `child_id=eq.${encodeURIComponent(tachiChild.id)}`).catch((error) => console.error(error));
      await deleteTestRows("school_clinic_children", `id=eq.${encodeURIComponent(tachiChild.id)}`).catch((error) => console.error(error));
    }
    if (fixture.organization?.id) {
      await deleteTestRows("organization_educational_settings", `organization_id=eq.${encodeURIComponent(fixture.organization.id)}`).catch((error) => console.error(error));
    }
    await cleanupManagedBrowserFixture(fixture);
  }
}

main().catch((error) => {
  console.error(`[school-clinic-track-browser-smoke] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
