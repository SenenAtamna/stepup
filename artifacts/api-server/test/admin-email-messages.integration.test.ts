import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { markEmailProviderMockedForTests } from "../src/lib/email-delivery";

const providerMock = vi.hoisted(() => ({
  responses: [] as Array<{ ok: boolean; status: number }>,
  attempts: [] as Array<{ idempotencyKey: string | null; body: Record<string, unknown> }>,
  accepted: [] as Array<{ idempotencyKey: string | null; body: Record<string, unknown> }>,
}));

vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: class {
    proxy(
      _provider: string,
      _path: string,
      request: { headers: Record<string, string>; body: Record<string, unknown> },
    ) {
      const idempotencyKey = request.headers["Idempotency-Key"] ?? null;
      providerMock.attempts.push({ idempotencyKey, body: request.body });
      const response = providerMock.responses.shift() ?? { ok: true, status: 200 };
      if (
        response.ok &&
        !providerMock.accepted.some((message) => message.idempotencyKey === idempotencyKey)
      ) {
        providerMock.accepted.push({ idempotencyKey, body: request.body });
      }
      return Promise.resolve(response);
    }
  },
}));

/**
 * End-to-end coverage for administrator email templates and campaign history.
 *
 * The schema-sync workflow applies repository migrations to the designated
 * test project before this suite runs. This test uses only SUPABASE_TEST_*
 * credentials and skips unless that target is verified as distinct from the
 * StepUp application project, so direct test runs cannot write to production.
 */
const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";

function projectRefFromUrl(value: string): string | null {
  try {
    return new URL(value).hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1] ?? null;
  } catch {
    return null;
  }
}

const testProjectRef = projectRefFromUrl(SUPABASE_URL);
const applicationProjectRef = projectRefFromUrl(APPLICATION_URL);
const hasEnv = Boolean(
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    TEST_PROJECT_REF &&
    testProjectRef === TEST_PROJECT_REF &&
    applicationProjectRef &&
    applicationProjectRef !== testProjectRef,
);
const RUN_TAG = `emailtemplates_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const TEMPLATE_NAME = `תבנית בדיקה ${RUN_TAG}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

interface TestUser {
  id: string;
  email: string;
  token: string;
}

async function createConfirmedTherapist(label = "primary"): Promise<TestUser> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;
  const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `בדיקת תבניות ${RUN_TAG}` },
    }),
  });
  if (!createResponse.ok) {
    throw new Error(
      `Failed to create disposable therapist: ${createResponse.status}`,
    );
  }

  const created = (await createResponse.json()) as { id?: string };
  if (!created.id) throw new Error("Disposable therapist was created without an id");

  const tokenResponse = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password }),
    },
  );
  if (!tokenResponse.ok) {
    throw new Error(`Failed to sign in disposable therapist: ${tokenResponse.status}`);
  }

  const tokenJson = (await tokenResponse.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error("Disposable therapist sign-in did not return a token");
  }

  return { id: created.id, email, token: tokenJson.access_token };
}

async function createAdminSession(): Promise<TestUser> {
  const profileResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?is_admin=eq.true&select=id,email&limit=1`,
    { headers: serviceHeaders },
  );
  if (!profileResponse.ok) {
    throw new Error(`Failed to find an admin profile: ${profileResponse.status}`);
  }

  const profiles = await profileResponse.json();
  const admin = Array.isArray(profiles) ? profiles[0] : null;
  if (!admin?.id || !admin.email) {
    throw new Error("No admin profile is available for email-template verification");
  }

  const linkResponse = await fetch(
    `${SUPABASE_URL}/auth/v1/admin/generate_link`,
    {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({ type: "magiclink", email: admin.email }),
    },
  );
  if (!linkResponse.ok) {
    throw new Error(`Failed to create admin sign-in link: ${linkResponse.status}`);
  }

  const link = await linkResponse.json();
  if (
    typeof link?.hashed_token !== "string" ||
    typeof link?.verification_type !== "string"
  ) {
    throw new Error("Admin sign-in link did not include verification data");
  }

  const verifyResponse = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
    method: "POST",
    headers: anonHeaders,
    body: JSON.stringify({
      token_hash: link.hashed_token,
      type: link.verification_type,
    }),
  });
  if (!verifyResponse.ok) {
    throw new Error(`Admin sign-in verification failed: ${verifyResponse.status}`);
  }
  const verified = await verifyResponse.json();
  const token = verified?.access_token;
  if (!token) {
    throw new Error("Admin sign-in verification did not include an access token");
  }

  return { id: admin.id, email: admin.email, token };
}

async function deleteRows(table: string, filter: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  }).catch(() => undefined);
}

async function clearStaleCampaignFixtures(adminId: string): Promise<void> {
  // A prior interrupted run can leave these synthetic campaigns behind and
  // trip the per-admin send rate limit before the restart test begins.
  for (const subjectPrefix of [
    "בדיקת סיכום כשל",
    "עדכון בדיקת הפעלה מחדש",
    "עדכון מתוזמן STEPUP",
  ]) {
    const filters = new URLSearchParams({
      admin_id: `eq.${adminId}`,
      subject: `like.${subjectPrefix}*`,
    });
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaigns?${filters.toString()}`,
      {
        method: "DELETE",
        headers: { ...serviceHeaders, Prefer: "return=minimal" },
      },
    );
    if (!response.ok) {
      throw new Error(`Failed to clear prior email campaign fixtures: ${response.status}`);
    }
  }
}

async function deleteUser(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

async function callTemplates(
  endpoint: string,
  token: string,
  body: Record<string, unknown>,
): Promise<{ status: number; json: any }> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

async function callJson(
  endpoint: string,
  method: "GET" | "PUT" | "POST",
  token?: string,
  body?: Record<string, unknown>,
): Promise<{ status: number; json: any }> {
  const response = await fetch(endpoint, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(method === "GET" ? {} : { "Content-Type": "application/json" }),
    },
    ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  return { status: response.status, json: await response.json() };
}

const describeIf = hasEnv ? describe : describe.skip;

describeIf("admin email management end-to-end", () => {
  let server: Server | undefined;
  let app: (typeof import("../src/app"))["default"] | undefined;
  let endpoint = "";
  let therapist: TestUser | undefined;
  let campaignRecipient: TestUser | undefined;
  let admin: TestUser | undefined;
  let templateId = "";
  let campaignId = "";
  const campaignIdsToCleanup: string[] = [];
  let preferencesEndpoint = "";
  let unsubscribeEndpoint = "";
  const previousEmailDeliveryDisabled = process.env.EMAIL_DELIVERY_DISABLED;
  const previousMailFrom = process.env.MAIL_FROM;

  async function listenForApi(): Promise<void> {
    if (!app) throw new Error("API application has not been loaded");
    server = await new Promise<Server>((resolve) => {
      const listeningServer = app!.listen(0, () => resolve(listeningServer));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    endpoint = `${baseUrl}/admin/email-messages`;
    preferencesEndpoint = `${baseUrl}/email-marketing-preferences`;
    unsubscribeEndpoint = `${baseUrl}/email-marketing-unsubscribe`;
  }

  async function closeApi(): Promise<void> {
    if (!server) return;
    const currentServer = server;
    server = undefined;
    await new Promise<void>((resolve, reject) => {
      currentServer.close((error) => (error ? reject(error) : resolve()));
    });
  }

  async function restartApi(): Promise<void> {
    await closeApi();
    // Drop the old application module graph so a restart cannot reuse
    // process-local route state; only the database and provider remain.
    vi.resetModules();
    app = (await import("../src/app")).default;
    await listenForApi();
  }

  beforeAll(async () => {
    markEmailProviderMockedForTests();
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    process.env.MAIL_FROM ??= "test@stepupapp.co";
    therapist = await createConfirmedTherapist();
    const profileUpdate = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${therapist.id}`, {
      method: "PATCH",
      headers: serviceHeaders,
      body: JSON.stringify({ email: therapist.email, is_admin: false }),
    });
    if (!profileUpdate.ok) throw new Error("Could not configure test recipient email");
    admin = await createAdminSession();
    await clearStaleCampaignFixtures(admin.id);

    app = (await import("../src/app")).default;
    await listenForApi();
  }, 60_000);

  afterAll(async () => {
    await Promise.all(
      campaignIdsToCleanup.map((id) =>
        deleteRows("admin_email_campaigns", `campaign_id=eq.${id}`),
      ),
    );
    if (campaignRecipient) await deleteUser(campaignRecipient.id);
    if (templateId && admin) {
      await deleteRows(
        "admin_email_templates",
        `id=eq.${templateId}&admin_id=eq.${admin.id}`,
      );
    }
    if (admin && !templateId) {
      await deleteRows(
        "admin_email_templates",
        `admin_id=eq.${admin.id}&name=eq.${encodeURIComponent(TEMPLATE_NAME)}`,
      );
    }
    if (therapist) await deleteUser(therapist.id);
    await closeApi();
    if (previousEmailDeliveryDisabled === undefined) {
      delete process.env.EMAIL_DELIVERY_DISABLED;
    } else {
      process.env.EMAIL_DELIVERY_DISABLED = previousEmailDeliveryDisabled;
    }
    if (previousMailFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = previousMailFrom;
  });

  it("lets an authenticated administrator create, reload, update, and delete a template", async () => {
    const create = await callTemplates(endpoint, admin!.token, {
      action: "create_template",
      name: TEMPLATE_NAME,
      subject: "עדכון בדיקה",
      content: "תוכן התבנית המקורי.",
    });
    expect(create.status).toBe(201);
    expect(create.json.template).toMatchObject({
      name: TEMPLATE_NAME,
      subject: "עדכון בדיקה",
      content: "תוכן התבנית המקורי.",
    });
    templateId = create.json.template.id;
    expect(templateId).toBeTruthy();

    const reloaded = await callTemplates(endpoint, admin!.token, {
      action: "list_templates",
    });
    expect(reloaded.status).toBe(200);
    expect(reloaded.json.templates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: templateId,
          name: TEMPLATE_NAME,
          subject: "עדכון בדיקה",
          content: "תוכן התבנית המקורי.",
        }),
      ]),
    );

    const update = await callTemplates(endpoint, admin!.token, {
      action: "update_template",
      id: templateId,
      name: `${TEMPLATE_NAME} מעודכנת`,
      subject: "עדכון בדיקה חדש",
      content: "תוכן התבנית לאחר עדכון.",
    });
    expect(update.status).toBe(200);
    expect(update.json.template).toMatchObject({
      id: templateId,
      name: `${TEMPLATE_NAME} מעודכנת`,
      subject: "עדכון בדיקה חדש",
      content: "תוכן התבנית לאחר עדכון.",
    });

    const reloadedAfterUpdate = await callTemplates(endpoint, admin!.token, {
      action: "list_templates",
    });
    expect(reloadedAfterUpdate.status).toBe(200);
    expect(reloadedAfterUpdate.json.templates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: templateId,
          name: `${TEMPLATE_NAME} מעודכנת`,
          subject: "עדכון בדיקה חדש",
          content: "תוכן התבנית לאחר עדכון.",
        }),
      ]),
    );

    const remove = await callTemplates(endpoint, admin!.token, {
      action: "delete_template",
      id: templateId,
    });
    expect(remove.status).toBe(200);

    const reloadedAfterDelete = await callTemplates(endpoint, admin!.token, {
      action: "list_templates",
    });
    expect(reloadedAfterDelete.status).toBe(200);
    expect(reloadedAfterDelete.json.templates).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: templateId })]),
    );
    templateId = "";
  });

  it("does not let a non-admin read or mutate an administrator's template", async () => {
    const create = await callTemplates(endpoint, admin!.token, {
      action: "create_template",
      name: TEMPLATE_NAME,
      subject: "הרשאות בדיקה",
      content: "תוכן שאסור לשנות.",
    });
    expect(create.status).toBe(201);
    templateId = create.json.template.id;

    const list = await callTemplates(endpoint, therapist!.token, {
      action: "list_templates",
    });
    expect(list.status).toBe(403);

    const attemptedCreate = await callTemplates(endpoint, therapist!.token, {
      action: "create_template",
      name: `ניסיון לא מורשה ${RUN_TAG}`,
      subject: "לא ליצור",
      content: "לא ליצור",
    });
    expect(attemptedCreate.status).toBe(403);

    const attemptedUpdate = await callTemplates(endpoint, therapist!.token, {
      action: "update_template",
      id: templateId,
      name: `${TEMPLATE_NAME} שנפרצה`,
      subject: "נושא שנפרץ",
      content: "תוכן שנפרץ",
    });
    expect(attemptedUpdate.status).toBe(403);

    const attemptedDelete = await callTemplates(endpoint, therapist!.token, {
      action: "delete_template",
      id: templateId,
    });
    expect(attemptedDelete.status).toBe(403);

    const stillOwnedByAdmin = await callTemplates(endpoint, admin!.token, {
      action: "list_templates",
    });
    expect(stillOwnedByAdmin.status).toBe(200);
    expect(stillOwnedByAdmin.json.templates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: templateId,
          name: TEMPLATE_NAME,
          subject: "הרשאות בדיקה",
          content: "תוכן שאסור לשנות.",
        }),
      ]),
    );
  });

  it("defaults marketing mail to off, prevents recipient enumeration, supports unsubscribe, and blocks non-subscribers", async () => {
    const initial = await callJson(preferencesEndpoint, "GET", therapist!.token);
    expect(initial.status).toBe(200);
    expect(initial.json.subscribed).toBe(false);

    const optedIn = await callJson(preferencesEndpoint, "PUT", therapist!.token, {
      subscribed: true,
    });
    expect(optedIn.status).toBe(200);
    expect(optedIn.json.subscribed).toBe(true);

    const listed = await callTemplates(endpoint, admin!.token, {
      action: "recipients",
    });
    expect(listed.status).toBe(410);
    expect(listed.json.code).toBe("recipient_details_unavailable");
    expect(listed.json).not.toHaveProperty("recipients");

    const unsubscribeToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(unsubscribeToken).digest("hex");
    const tokenSaved = await fetch(
      `${SUPABASE_URL}/rest/v1/email_marketing_unsubscribe_tokens`,
      {
        method: "POST",
        headers: { ...serviceHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({ token_hash: tokenHash, user_id: therapist!.id }),
      },
    );
    expect(tokenSaved.ok).toBe(true);

    const unsubscribed = await callJson(
      unsubscribeEndpoint,
      "POST",
      undefined,
      { token: unsubscribeToken },
    );
    expect(unsubscribed.status).toBe(200);
    expect(unsubscribed.json.success).toBe(true);

    const afterUnsubscribe = await callJson(
      preferencesEndpoint,
      "GET",
      therapist!.token,
    );
    expect(afterUnsubscribe.status).toBe(200);
    expect(afterUnsubscribe.json.subscribed).toBe(false);

    const oldMailFrom = process.env.MAIL_FROM;
    const oldDeliveryDisabled = process.env.EMAIL_DELIVERY_DISABLED;
    process.env.MAIL_FROM = oldMailFrom || "test@stepupapp.co";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    try {
      const blockedCampaign = await callTemplates(endpoint, admin!.token, {
        action: "send",
        campaign_type: "marketing",
        campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        marketing_confirmed: true,
        recipient_ids: [therapist!.id],
        subject: "בדיקת הסכמה",
        content: "הודעת בדיקה",
      });
      expect(blockedCampaign.status).toBe(409);
      expect(blockedCampaign.json.code).toBe("eligible_recipient_selection_changed");
      expect(blockedCampaign.json.error).toContain("לא נשלח מייל");
    } finally {
      if (oldMailFrom === undefined) delete process.env.MAIL_FROM;
      else process.env.MAIL_FROM = oldMailFrom;
      if (oldDeliveryDisabled === undefined) delete process.env.EMAIL_DELIVERY_DISABLED;
      else process.env.EMAIL_DELIVERY_DISABLED = oldDeliveryDisabled;
    }
  });

  it("returns only grouped failure categories in campaign history", async () => {
    campaignId = randomUUID();
    campaignIdsToCleanup.push(campaignId);
    const subject = `בדיקת סיכום כשל ${RUN_TAG}`;
    const campaignResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaigns`,
      {
        method: "POST",
        headers: { ...serviceHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({
          campaign_id: campaignId,
          admin_id: admin!.id,
          payload_hash: createHash("sha256").update(RUN_TAG).digest("hex"),
          status: "partial",
          recipient_count: 3,
          sent_count: 0,
          skipped_count: 0,
          failed_count: 3,
          subject,
          created_at: new Date(Date.now() - 120_000).toISOString(),
        }),
      },
    );
    expect(campaignResponse.ok).toBe(true);

    const recipientResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaign_recipients`,
      {
        method: "POST",
        headers: { ...serviceHeaders, Prefer: "return=minimal" },
        body: JSON.stringify([
          {
            campaign_id: campaignId,
            recipient_key: createHash("sha256").update(`${RUN_TAG}-a`).digest("hex"),
            status: "failed",
            failure_code: "rate_limited",
          },
          {
            campaign_id: campaignId,
            recipient_key: createHash("sha256").update(`${RUN_TAG}-b`).digest("hex"),
            status: "failed",
            failure_code: "rate_limited",
          },
          {
            campaign_id: campaignId,
            recipient_key: createHash("sha256").update(`${RUN_TAG}-c`).digest("hex"),
            status: "failed",
            failure_code: "private_failure_detail",
          },
        ]),
      },
    );
    expect(recipientResponse.ok).toBe(true);

    const history = await callTemplates(endpoint, admin!.token, {
      action: "campaign_history",
    });
    expect(history.status).toBe(200);
    const campaign = history.json.campaigns.find(
      (entry: { subject: string }) => entry.subject === subject,
    );
    expect(campaign).toMatchObject({
      failed_count: 3,
      failure_codes: { rate_limited: 2, other: 1 },
    });
    expect(JSON.stringify(campaign)).not.toContain(campaignId);
    expect(JSON.stringify(campaign)).not.toContain("private_failure_detail");
    expect(JSON.stringify(campaign)).not.toContain("recipient_key");
  });

  it("resumes a partial campaign safely after the API server restarts", async () => {
    providerMock.responses.length = 0;
    providerMock.attempts.length = 0;
    providerMock.accepted.length = 0;
    campaignId = randomUUID();
    campaignIdsToCleanup.push(campaignId);
    campaignRecipient = await createConfirmedTherapist("restart-recipient");
    const recipientProfileUpdate = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${campaignRecipient.id}`,
      {
        method: "PATCH",
        headers: { ...serviceHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({ email: campaignRecipient.email, is_admin: false }),
      },
    );
    expect(recipientProfileUpdate.ok).toBe(true);
    expect(
      (await callJson(preferencesEndpoint, "PUT", therapist!.token, { subscribed: true }))
        .status,
    ).toBe(200);
    expect(
      (
        await callJson(preferencesEndpoint, "PUT", campaignRecipient.token, {
          subscribed: true,
        })
      ).status,
    ).toBe(200);

    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: campaignId,
      marketing_confirmed: true,
      recipient_ids: [therapist!.id, campaignRecipient.id],
      subject: `עדכון בדיקת הפעלה מחדש ${RUN_TAG}`,
      content: "תוכן בדיקה של שחזור קמפיין.",
    };
    const send = (requestBody: Record<string, unknown>) =>
      callTemplates(endpoint, admin!.token, requestBody);

    providerMock.responses.push(
      { ok: true, status: 200 },
      { ok: false, status: 503 },
    );
    const firstAttempt = await send(body);
    expect(firstAttempt.status).toBe(200);
    expect(firstAttempt.json).toMatchObject({ sent: 1, failed: 1 });
    expect(providerMock.attempts).toHaveLength(2);
    expect(providerMock.accepted).toHaveLength(1);

    const campaignBeforeRestart = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaigns?campaign_id=eq.${campaignId}&select=status,sent_count,failed_count`,
      { headers: serviceHeaders },
    );
    expect(campaignBeforeRestart.ok).toBe(true);
    expect(await campaignBeforeRestart.json()).toEqual([
      expect.objectContaining({ status: "partial", sent_count: 1, failed_count: 1 }),
    ]);

    await restartApi();

    const resumedAttempt = await send(body);
    expect(resumedAttempt.status).toBe(200);
    expect(resumedAttempt.json).toMatchObject({ sent: 2, failed: 0 });
    expect(providerMock.attempts).toHaveLength(3);
    expect(providerMock.accepted).toHaveLength(2);
    const acceptedKeys = providerMock.accepted.map((message) => message.idempotencyKey);
    expect(new Set(acceptedKeys).size).toBe(2);
    acceptedKeys.forEach((key) =>
      expect(key).toMatch(new RegExp(`^admin-email/${campaignId}/[a-f0-9]{64}$`)),
    );

    const changedContent = await send({ ...body, content: "תוכן שונה לאחר הפעלה מחדש." });
    const changedRecipients = await send({
      ...body,
      recipient_ids: [campaignRecipient.id],
    });
    expect(changedContent.status).toBe(409);
    expect(changedContent.json.code).toBe("campaign_conflict");
    expect(changedRecipients.status).toBe(409);
    expect(changedRecipients.json.code).toBe("campaign_conflict");
    expect(providerMock.attempts).toHaveLength(3);
    expect(providerMock.accepted).toHaveLength(2);
  });

  it("stores scheduled audiences as recipient hashes and allows cancellation before delivery", async () => {
    providerMock.responses.length = 0;
    providerMock.attempts.length = 0;
    providerMock.accepted.length = 0;
    const scheduledCampaignId = randomUUID();
    campaignIdsToCleanup.push(scheduledCampaignId);
    const recipientKey = createHash("sha256")
      .update(`${RUN_TAG}-scheduled-recipient`)
      .digest("hex");
    const subject = `עדכון מתוזמן STEPUP ${RUN_TAG}`;
    const content = "עדכון בדיקה מתוזמן בעברית.";
    const scheduledAt = new Date(Date.now() + 20 * 60_000).toISOString();
    const payloadHash = createHash("sha256")
      .update(JSON.stringify({ subject, content, recipientKey, scheduledAt }))
      .digest("hex");

    const scheduleResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/schedule_admin_email_campaign`,
      {
        method: "POST",
        headers: serviceHeaders,
        body: JSON.stringify({
          p_campaign_id: scheduledCampaignId,
          p_admin_id: therapist!.id,
          p_payload_hash: payloadHash,
          p_recipient_count: 1,
          p_subject: subject,
          p_content: content,
          p_scheduled_at: scheduledAt,
          p_recipient_keys: [recipientKey],
        }),
      },
    );
    expect(scheduleResponse.ok).toBe(true);
    expect(await scheduleResponse.json()).toBe("scheduled");
    expect(providerMock.attempts).toHaveLength(0);
    expect(providerMock.accepted).toHaveLength(0);

    const campaignResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaigns?campaign_id=eq.${scheduledCampaignId}&select=status,scheduled_at,recipient_count,content`,
      { headers: serviceHeaders },
    );
    expect(campaignResponse.ok).toBe(true);
    const scheduledRows = (await campaignResponse.json()) as Array<{
      status: string;
      scheduled_at: string;
      recipient_count: number;
      content: string;
    }>;
    expect(scheduledRows).toHaveLength(1);
    expect(scheduledRows[0]).toMatchObject({
      status: "scheduled",
      recipient_count: 1,
      content,
    });
    expect(new Date(scheduledRows[0].scheduled_at).toISOString()).toBe(scheduledAt);

    const recipientResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaign_recipients?campaign_id=eq.${scheduledCampaignId}&select=recipient_key,status,attempt_count`,
      { headers: serviceHeaders },
    );
    expect(recipientResponse.ok).toBe(true);
    expect(await recipientResponse.json()).toEqual([
      { recipient_key: recipientKey, status: "scheduled", attempt_count: 0 },
    ]);

    const cancelResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/cancel_admin_email_campaign_schedule`,
      {
        method: "POST",
        headers: serviceHeaders,
        body: JSON.stringify({
          p_campaign_id: scheduledCampaignId,
          p_admin_id: therapist!.id,
        }),
      },
    );
    expect(cancelResponse.ok).toBe(true);
    expect(await cancelResponse.json()).toBe(true);
    const cancelledCampaign = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaigns?campaign_id=eq.${scheduledCampaignId}&select=status`,
      { headers: serviceHeaders },
    );
    expect(await cancelledCampaign.json()).toEqual([{ status: "cancelled" }]);
    const cancelledRecipient = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_email_campaign_recipients?campaign_id=eq.${scheduledCampaignId}&select=status,failure_code`,
      { headers: serviceHeaders },
    );
    expect(await cancelledRecipient.json()).toEqual([
      { status: "skipped", failure_code: "cancelled_by_admin" },
    ]);
  });
});
