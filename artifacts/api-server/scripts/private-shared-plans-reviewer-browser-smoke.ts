import { randomUUID } from "node:crypto";
import process from "node:process";
import {
  isNestedSection,
  isRepeatSection,
  organizationPlanSchemas,
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";
// The organization browser-smoke helpers are shared JavaScript utilities without declarations.
import {
  cleanupManagedBrowserFixture,
  createManagedBrowserFixture,
  createPort,
  launchChromium,
  requiredEnv,
  startProxy,
  startService,
  stopService,
  waitForExpression,
  waitForHttp,
} from "../../../scripts/organization-browser-smoke.mjs";

const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const SCHOOL_YEAR = "2026-2027";
const SETTING_TYPE = "mainstream_personal_eligibility";
const RETURN_NOTE = "יש להוסיף מקור תיעוד למטרה.";
const API_ROOT = "/api";

type Account = { id: string; email: string; password: string; profession?: string };
type BrowserFixture = Awaited<ReturnType<typeof createManagedBrowserFixture>> & {
  privateChild?: { id: string; name: string };
};
type PlanSummary = { id: string; status: string; version: number };

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function signIn(account: Account) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  if (!response.ok) throw new Error(`Disposable therapist sign-in failed (HTTP ${response.status})`);
  const session = await response.json() as { access_token?: string };
  assert(session.access_token, "Disposable therapist sign-in returned no access token");
  return session.access_token;
}

async function apiRequest(baseUrl: string, token: string, route: string, method = "GET", body?: unknown) {
  return fetch(`${baseUrl}${API_ROOT}${route}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readJson(response: Response) {
  return response.json().catch(() => ({})) as Promise<Record<string, any>>;
}

async function createPrivateChild(baseUrl: string, ownerToken: string, fixture: BrowserFixture) {
  const name = `תיק פרטי בדיקת תוכנית ${fixture.runTag}`;
  const response = await apiRequest(baseUrl, ownerToken, "/children", "POST", {
    name,
    age: 6,
    gender: "זכר",
    educationalSettingType: SETTING_TYPE,
    educationalSettingSchoolYear: SCHOOL_YEAR,
  });
  const payload = await readJson(response);
  assert(response.status === 201 && payload.child?.id, `Private child setup failed (HTTP ${response.status})`);
  fixture.privateChild = { id: payload.child.id, name };
  fixture.cleanupIds.privateChildren.push(payload.child.id);
  return fixture.privateChild;
}

async function setProfile(account: Account, profession: string, fullName?: string) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${account.id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      email: account.email,
      profession,
      ...(fullName ? { full_name: fullName } : {}),
    }),
  });
  if (!response.ok) throw new Error(`Disposable therapist profile setup failed (HTTP ${response.status})`);
  account.profession = profession;
}

async function valueFor(field: PlanFieldSchema, userId: string): Promise<string | number | string[]> {
  if (field.type === "team_member_select") return userId;
  if (field.type === "date") return "2026-10-01";
  if (field.type === "number") return 1;
  if (field.type === "multi_select") {
    if (field.id === "support_services_allocated") return [];
    return field.id === "accommodation_types" ? ["התאמה"] : [];
  }
  if (field.type === "single_select") {
    if (field.id === "aide_eligibility") return "לא";
    if (field.id === "evaluation_stage") return "גיבוש תחילת שנה";
    return field.options?.[0] ?? "תיעוד סינתטי";
  }
  return "תיעוד סינתטי לבדיקה";
}

async function completeTahi(userId: string): Promise<PlanDocumentContent> {
  const schema = organizationPlanSchemas.tachi_inclusion_plan;
  const values: PlanDocumentContent["values"] = {};
  const repeatSections: NonNullable<PlanDocumentContent["repeatSections"]> = {};
  const domains = ["לימודי", "שפתי / תקשורתי", "רגשי / התנהגותי", "חברתי", "מוטורי / חושי", "כישורי חיים והתארגנות"];
  for (const section of schema.sections) {
    if (isNestedSection(section)) continue;
    if (!isRepeatSection(section)) {
      for (const field of section.fields) values[field.id] = await valueFor(field, userId);
      continue;
    }
    if (section.section_id === "functional_profile") {
      repeatSections[section.section_id] = await Promise.all(domains.map(async (domain) => ({
        id: randomUUID(),
        values: Object.fromEntries(await Promise.all(section.fields.map(async (field) => [
          field.id,
          field.id === "functional_domain" ? domain : await valueFor(field, userId),
        ]))),
      })));
      continue;
    }
    if (section.section_id === "tachi_goals") {
      const nested = schema.sections.find((item) => item.nested_under === section.section_id);
      assert(nested, "TAHI nested objective schema is missing");
      const fields = Object.fromEntries(await Promise.all(section.fields.map(async (field) => [
        field.id,
        await valueFor(field, userId),
      ])));
      const objectiveRows = await Promise.all(Array.from({ length: nested.repeat_count ?? 3 }, async () => ({
        id: randomUUID(),
        values: Object.fromEntries(await Promise.all(nested.fields.map(async (field) => [
          field.id,
          await valueFor(field, userId),
        ]))),
      })));
      repeatSections[section.section_id] = [{
        id: randomUUID(),
        linkedGoalIds: [],
        values: fields,
        objectives: objectiveRows,
      }];
      continue;
    }
    repeatSections[section.section_id] = [];
  }
  return { values, repeatSections };
}

async function savePlan(
  baseUrl: string,
  token: string,
  contributorId: string,
  childId: string,
  period: "beginning" | "mid" | "end",
  status: "draft" | "submitted",
  plan?: PlanSummary,
) {
  const response = await apiRequest(baseUrl, token, "/private-plans", "POST", {
    childId,
    schoolYear: SCHOOL_YEAR,
    settingType: SETTING_TYPE,
    period,
    planType: "shared_tahi",
    planId: plan?.id ?? null,
    expectedVersion: plan?.version ?? 0,
    status,
    content: status === "submitted" ? await completeTahi(contributorId) : { values: {} },
  });
  const payload = await readJson(response);
  assert(response.ok && payload.plan?.id, `Could not save ${period} ${status} plan (HTTP ${response.status})`);
  return payload.plan as PlanSummary;
}

async function createPlans(
  baseUrl: string,
  childId: string,
  teacherId: string,
  teacherToken: string,
  ownerToken: string,
  reviewerToken: string,
) {
  const beginningDraft = await savePlan(baseUrl, teacherToken, teacherId, childId, "beginning", "draft");
  const ownerContributionResponse = await apiRequest(baseUrl, ownerToken, "/private-plans", "POST", {
    childId,
    schoolYear: SCHOOL_YEAR,
    settingType: SETTING_TYPE,
    period: "beginning",
    planType: "shared_tahi",
    planId: beginningDraft.id,
    expectedVersion: beginningDraft.version,
    status: "draft",
    content: { values: {} },
  });
  assert(ownerContributionResponse.ok, `Owner contribution failed (HTTP ${ownerContributionResponse.status})`);
  const beginningSubmitted = await savePlan(
    baseUrl, teacherToken, teacherId, childId, "beginning", "submitted",
    { id: beginningDraft.id, version: beginningDraft.version + 1, status: "draft" },
  );
  const reviewResponse = await apiRequest(baseUrl, reviewerToken, `/private-plans/${beginningSubmitted.id}/review`, "POST", {
    decision: "return",
    note: RETURN_NOTE,
  });
  const reviewPayload = await readJson(reviewResponse);
  assert(reviewResponse.ok && reviewPayload.plan?.status === "returned", `Plan review failed (HTTP ${reviewResponse.status})`);

  const midDraft = await savePlan(baseUrl, teacherToken, teacherId, childId, "mid", "draft");
  const endDraft = await savePlan(baseUrl, teacherToken, teacherId, childId, "end", "draft");
  const endContribution = await apiRequest(baseUrl, ownerToken, "/private-plans", "POST", {
    childId,
    schoolYear: SCHOOL_YEAR,
    settingType: SETTING_TYPE,
    period: "end",
    planType: "shared_tahi",
    planId: endDraft.id,
    expectedVersion: endDraft.version,
    status: "draft",
    content: { values: {} },
  });
  assert(endContribution.ok, `Submitted-plan contribution failed (HTTP ${endContribution.status})`);
  const endSubmitted = await savePlan(
    baseUrl, teacherToken, teacherId, childId, "end", "submitted",
    { id: endDraft.id, version: endDraft.version + 1, status: "draft" },
  );
  return { returned: reviewPayload.plan as PlanSummary, draft: midDraft, submitted: endSubmitted };
}

async function setInput(client: any, selector: string, value: string) {
  await client.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!(element instanceof HTMLInputElement)) throw new Error("Input not found: " + ${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
}

async function clickSelector(client: any, selector: string) {
  const point = await client.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!(element instanceof HTMLElement)) throw new Error("Click target not found: " + ${JSON.stringify(selector)});
    element.scrollIntoView({ behavior: "instant", block: "center" });
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await client.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
  await client.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
}

async function clickText(client: any, selector: string, text: string) {
  await client.evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => item.textContent?.trim().includes(${JSON.stringify(text)}));
    if (!(element instanceof HTMLElement)) throw new Error("Text click target not found: " + ${JSON.stringify(text)});
    if (element instanceof HTMLButtonElement && element.disabled) {
      throw new Error("Text click target is disabled: " + ${JSON.stringify(text)});
    }
    element.click();
  })()`);
}

async function dismissOptionalEmailPrompt(client: any) {
  const isOpen = await client.evaluate(
    'Boolean(document.querySelector(\'[data-testid="whats-new-email-opt-in-prompt"]\'))',
  );
  if (!isOpen) return;
  await client.evaluate(
    'document.querySelector(\'[data-testid="whats-new-email-dismiss"]\')?.click()',
  );
  await waitForExpression(
    client,
    '!document.querySelector(\'[data-testid="whats-new-email-opt-in-prompt"]\')',
    "optional email updates prompt dismissal",
  );
}

async function clickPeriodOption(client: any, label: string) {
  await dismissOptionalEmailPrompt(client);
  await client.evaluate('document.querySelector("#private-plan-period")?.click()');
  await waitForExpression(client, 'Boolean(document.querySelector(\'[role="listbox"][data-state="open"]\'))', "open school-period selector");
  await client.evaluate(`(() => {
    const option = [...document.querySelectorAll('[role="listbox"][data-state="open"] [role="option"]')]
      .find((item) => item.textContent?.trim() === ${JSON.stringify(label)});
    if (!(option instanceof HTMLElement)) throw new Error("School-period option not found: " + ${JSON.stringify(label)});
    option.click();
  })()`);
  await waitForExpression(
    client,
    `document.querySelector("#private-plan-period")?.textContent?.includes(${JSON.stringify(label)})`
      + ` && !document.querySelector('[role="listbox"][data-state="open"]')`,
    `selected ${label} and closed school-period selector`,
  );
}

async function signInInBrowser(client: any, baseUrl: string, account: Account, label: string) {
  await client.send("Page.navigate", { url: `${baseUrl}/private-shared-plans` });
  await waitForExpression(client, 'Boolean(document.querySelector("#login-id") && document.querySelector("#login-password"))', `${label} login form`);
  await client.evaluate(`(() => {
    const originalFetch = window.fetch.bind(window);
    window.__emailPreferenceRequestResolved = false;
    window.fetch = (...args) => {
      const request = args[0];
      const url = typeof request === "string"
        ? request
        : request instanceof Request ? request.url : "";
      const result = originalFetch(...args);
      if (url.includes("/api/email-marketing-preferences")) {
        void result.then(
          () => { window.__emailPreferenceRequestResolved = true; },
          () => { window.__emailPreferenceRequestResolved = true; },
        );
      }
      return result;
    };
  })()`);
  await setInput(client, "#login-id", account.email);
  await setInput(client, "#login-password", account.password);
  await clickSelector(client, 'form button[type="submit"]');
  await waitForExpression(client, 'location.pathname === "/private-shared-plans"', `${label} signed-in plans route`);
  await waitForExpression(
    client,
    "window.__emailPreferenceRequestResolved === true",
    `${label} optional email prompt decision`,
  );
  await dismissOptionalEmailPrompt(client);
}

async function runAuthorizedBrowser(baseUrl: string, account: Account, planIds: { returned: string; draft: string; submitted: string }) {
  const browser = await launchChromium();
  try {
    const client = browser.client;
    await signInInBrowser(client, baseUrl, account, "authorized therapist");
    await waitForExpression(client, 'Boolean(document.querySelector("main h1")?.textContent?.includes("תוכניות ששיתפו איתי"))', "shared-plans list");
    await waitForExpression(
      client,
      '[...document.querySelectorAll("main button")].some((button) => button.textContent?.trim().includes("פתיחת תוכניות"))',
      "accepted private-child share action",
    );
    await clickText(client, "main button", "פתיחת תוכניות");
    await waitForExpression(
      client,
      'Boolean(document.querySelector(\'[data-testid="private-shared-plans"]\'))',
      "opened private shared-plans panel",
    );
    await waitForExpression(
      client,
      `Boolean(document.querySelector('[data-testid="text-plan-reviewer-${planIds.returned}"]'))`,
      "returned plan and reviewer details",
    );
    const returnedDetails = await client.evaluate(`(() => ({
      reviewer: document.querySelector('[data-testid="text-plan-reviewer-${planIds.returned}"]')?.textContent ?? "",
      note: document.querySelector('[data-testid="text-plan-review-note-${planIds.returned}"]')?.textContent ?? "",
      body: document.body.innerText,
    }))()`);
    assert(returnedDetails.reviewer.includes("בודקת בדיקת דפדפן"), "Returned plan did not show the reviewer name");
    assert(returnedDetails.reviewer.includes("פסיכולוגיה"), "Returned plan did not show the reviewer profession");
    assert(returnedDetails.note.includes(RETURN_NOTE), "Returned plan did not show the return note");

    await client.evaluate(`(() => {
      const originalFetch = window.fetch.bind(window);
      window.__privatePlanFetchCount = 0;
      window.fetch = (...args) => {
        const request = args[0];
        const url = typeof request === "string"
          ? request
          : request instanceof Request ? request.url : "";
        if (url.includes("/api/private-plans")) window.__privatePlanFetchCount += 1;
        return originalFetch(...args);
      };
    })()`);
    await clickText(client, '[data-testid="private-shared-plans"] button', "רענון");
    await waitForExpression(
      client,
      `window.__privatePlanFetchCount > 0`
        + ` && ![...document.querySelectorAll('[data-testid="private-shared-plans"] button')].find((button) => button.textContent?.includes("רענון"))?.disabled`
        + ` && Boolean(document.querySelector('[data-testid="text-plan-reviewer-${planIds.returned}"]'))`,
      "reviewer details after plan refresh",
    );
    const reloadedDetails = await client.evaluate(`(() => ({
      reviewer: document.querySelector('[data-testid="text-plan-reviewer-${planIds.returned}"]')?.textContent ?? "",
      note: document.querySelector('[data-testid="text-plan-review-note-${planIds.returned}"]')?.textContent ?? "",
    }))()`);
    assert(reloadedDetails.reviewer.includes("פסיכולוגיה") && reloadedDetails.note.includes(RETURN_NOTE), "Reviewer details did not survive reload");

    await clickPeriodOption(client, "אמצע שנה");
    await waitForExpression(
      client,
      `Boolean(document.body.innerText.includes("טיוטה · גרסה")) && !document.querySelector('[data-testid="text-plan-reviewer-${planIds.draft}"]') && !document.querySelector('[data-testid="text-plan-review-note-${planIds.draft}"]')`,
      "draft plan without review details",
    );
    await clickPeriodOption(client, "סוף שנה");
    await waitForExpression(
      client,
      `Boolean(document.body.innerText.includes("ממתינה לבדיקה · גרסה")) && !document.querySelector('[data-testid="text-plan-reviewer-${planIds.submitted}"]') && !document.querySelector('[data-testid="text-plan-review-note-${planIds.submitted}"]')`,
      "submitted plan without review details",
    );
    console.log("[private-shared-plans-reviewer-browser-smoke] PASS authorized therapist saw reviewer name, profession, and return note after reload");
    console.log("[private-shared-plans-reviewer-browser-smoke] PASS draft and submitted plans showed no review decision details");
  } finally {
    await browser.close();
  }
}

async function runUnauthorizedBrowser(baseUrl: string, account: Account, childId: string, planId: string) {
  const browser = await launchChromium();
  try {
    const client = browser.client;
    await signInInBrowser(client, baseUrl, account, "unauthorized therapist");
    await waitForExpression(
      client,
      'Boolean(document.body.innerText.includes("אין כרגע תוכניות משותפות פעילות"))',
      "empty shared-plans list for therapist without access",
    );
    assert(
      !(await client.evaluate('document.body.innerText.includes("בודקת בדיקת דפדפן")')),
      "Therapist without private-child access saw the reviewer's identity",
    );
    const hiddenPlan = await apiRequest(
      baseUrl,
      await signIn(account),
      `/private-plans?childId=${encodeURIComponent(childId)}&schoolYear=${encodeURIComponent(SCHOOL_YEAR)}`,
    );
    const hiddenPlanPayload = await readJson(hiddenPlan);
    assert(hiddenPlan.status === 404, `Therapist without access received private plan data (HTTP ${hiddenPlan.status})`);
    assert(!JSON.stringify(hiddenPlanPayload).includes("בודקת בדיקת דפדפן"), "Unauthorized plan response included reviewer details");
    const hiddenDocument = await apiRequest(baseUrl, await signIn(account), `/private-plans/${planId}/docx`);
    assert(hiddenDocument.status === 404, `Therapist without access could export the private plan (HTTP ${hiddenDocument.status})`);
    console.log("[private-shared-plans-reviewer-browser-smoke] PASS therapist without private-child access could not load reviewer details or the plan export");
  } finally {
    await browser.close();
  }
}

async function cleanupPlanFixtures(baseUrl: string, ownerToken: string, planIds: string[], shareIds: string[]) {
  for (const id of planIds) {
    const response = await apiRequest(baseUrl, ownerToken, `/private-plans/${id}`, "DELETE");
    if (!response.ok && response.status !== 404) throw new Error(`Could not delete browser-smoke plan (HTTP ${response.status})`);
  }
  for (const id of shareIds) {
    const response = await apiRequest(baseUrl, ownerToken, `/private-plans/access/${id}`, "DELETE");
    if (!response.ok && response.status !== 404) throw new Error(`Could not revoke browser-smoke plan share (HTTP ${response.status})`);
  }
}

async function main() {
  requiredEnv();
  const fixture = await createManagedBrowserFixture() as BrowserFixture;
  let api: ReturnType<typeof startService> | undefined;
  let vite: ReturnType<typeof startService> | undefined;
  let proxy: Awaited<ReturnType<typeof startProxy>> | undefined;
  let ownerToken = "";
  let baseUrl = "";
  let childId = "";
  const planIds: string[] = [];
  const shareIds: string[] = [];
  try {
    const owner = fixture.user as Account;
    const therapist = fixture.otherUser as Account;
    const reviewer = fixture.unassignedUser as Account;
    const noAccessTherapist = fixture.otherOrganizationTherapist as Account;
    await Promise.all([
      setProfile(therapist, "גננת"),
      setProfile(reviewer, "פסיכולוגיה", "בודקת בדיקת דפדפן"),
    ]);

    const apiPort = await createPort();
    const vitePort = await createPort();
    api = startService("private shared plans API", "pnpm", ["--filter", "@workspace/api-server", "run", "dev"], {
      ...process.env,
      VITE_SUPABASE_URL: SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      PORT: String(apiPort),
      NODE_ENV: "development",
      EMAIL_DELIVERY_DISABLED: "1",
      DISABLE_AUTH_BAN_SYNC: "1",
    });
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/healthz`, api, "the private shared plans API");
    vite = startService("StepUp web", "pnpm", ["--filter", "@workspace/stepup", "run", "dev"], {
      ...process.env,
      VITE_SUPABASE_URL: SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      PORT: String(vitePort),
      BASE_PATH: "/",
    });
    await waitForHttp(`http://127.0.0.1:${vitePort}/`, vite, "the StepUp web app");
    proxy = await startProxy(vitePort, apiPort, { enabled: false });
    baseUrl = `http://127.0.0.1:${proxy.port}`;

    ownerToken = await signIn(owner);
    const therapistToken = await signIn(therapist);
    const reviewerToken = await signIn(reviewer);
    const child = await createPrivateChild(baseUrl, ownerToken, fixture);
    childId = child.id;

    const settingResponse = await apiRequest(baseUrl, ownerToken, "/private-plans/settings", "PUT", {
      childId,
      schoolYear: SCHOOL_YEAR,
      settingType: SETTING_TYPE,
    });
    assert(settingResponse.ok, `Could not configure the private-child plan setting (HTTP ${settingResponse.status})`);

    const shares = await Promise.all([
      apiRequest(baseUrl, ownerToken, "/private-plans/access", "POST", {
        childId, email: therapist.email, permission: "contributor", canReview: false,
      }),
      apiRequest(baseUrl, ownerToken, "/private-plans/access", "POST", {
        childId, email: reviewer.email, permission: "contributor", canReview: true,
      }),
    ]);
    const shareRows = await Promise.all(shares.map(readJson));
    assert(
      shares.every((response) => response.status === 201),
      `Could not create private-plan contributor shares (${JSON.stringify(shareRows.map((row, index) => ({
        status: shares[index].status,
        error: typeof row.error === "string" ? row.error : undefined,
        code: typeof row.code === "string" ? row.code : undefined,
      })))})`,
    );
    const teacherShareId = shareRows[0].access?.id as string;
    const reviewerShareId = shareRows[1].access?.id as string;
    assert(teacherShareId && reviewerShareId, "Private-plan share IDs were not returned");
    shareIds.push(teacherShareId, reviewerShareId);

    for (const [account, shareId] of [[therapist, teacherShareId], [reviewer, reviewerShareId]] as const) {
      const token = account.id === therapist.id ? therapistToken : reviewerToken;
      const accepted = await apiRequest(baseUrl, token, `/private-plans/invitations/${shareId}/accept`, "POST", {});
      assert(accepted.ok, `Could not accept private-plan share (HTTP ${accepted.status})`);
    }
    const plans = await createPlans(baseUrl, childId, therapist.id, therapistToken, ownerToken, reviewerToken);
    planIds.push(plans.returned.id, plans.draft.id, plans.submitted.id);

    const planList = await apiRequest(
      baseUrl,
      therapistToken,
      `/private-plans?childId=${encodeURIComponent(childId)}&schoolYear=${encodeURIComponent(SCHOOL_YEAR)}`,
    );
    const planListPayload = await readJson(planList);
    assert(planList.ok, `Authorized plan list failed (HTTP ${planList.status})`);
    const returnedRow = planListPayload.plans?.find((plan: any) => plan.id === plans.returned.id);
    assert(returnedRow?.reviewer?.full_name?.includes("בודקת בדיקת דפדפן"), "Authorized API response did not include reviewer attribution");
    assert(returnedRow?.reviewer?.profession === "פסיכולוגיה", "Authorized API response did not include reviewer profession");

    await runAuthorizedBrowser(baseUrl, therapist, {
      returned: plans.returned.id,
      draft: plans.draft.id,
      submitted: plans.submitted.id,
    });
    await runUnauthorizedBrowser(baseUrl, noAccessTherapist, childId, plans.returned.id);
    await cleanupPlanFixtures(baseUrl, ownerToken, planIds, shareIds);
    planIds.length = 0;
    shareIds.length = 0;
  } finally {
    const errors: string[] = [];
    if (ownerToken && baseUrl && (planIds.length || shareIds.length)) {
      try { await cleanupPlanFixtures(baseUrl, ownerToken, planIds, shareIds); }
      catch (error) { errors.push(`plan fixture cleanup: ${error instanceof Error ? error.message : String(error)}`); }
    }
    if (proxy) {
      try { await proxy.close(); } catch (error) { errors.push(`proxy cleanup: ${String(error)}`); }
    }
    const stopped = await Promise.allSettled([
      stopService(api),
      stopService(vite),
    ]);
    for (const result of stopped) {
      if (result.status === "rejected") errors.push(`service cleanup: ${String(result.reason)}`);
    }
    try { await cleanupManagedBrowserFixture(fixture); }
    catch (error) { errors.push(`test fixture cleanup: ${error instanceof Error ? error.message : String(error)}`); }
    if (errors.length) throw new Error(`Private shared plan browser-smoke cleanup failed:\n${errors.join("\n")}`);
  }
}

main().catch((error) => {
  console.error(`[private-shared-plans-reviewer-browser-smoke] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
