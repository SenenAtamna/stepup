import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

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

async function createConfirmedTherapist(): Promise<TestUser> {
  const email = `${RUN_TAG}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}!`;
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
  let endpoint = "";
  let therapist: TestUser | undefined;
  let admin: TestUser | undefined;
  let templateId = "";
  let campaignId = "";
  let preferencesEndpoint = "";
  let unsubscribeEndpoint = "";

  beforeAll(async () => {
    therapist = await createConfirmedTherapist();
    const profileUpdate = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${therapist.id}`, {
      method: "PATCH",
      headers: serviceHeaders,
      body: JSON.stringify({ email: therapist.email, is_admin: false }),
    });
    if (!profileUpdate.ok) throw new Error("Could not configure test recipient email");
    admin = await createAdminSession();

    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    endpoint = `${baseUrl}/admin/email-messages`;
    preferencesEndpoint = `${baseUrl}/email-marketing-preferences`;
    unsubscribeEndpoint = `${baseUrl}/email-marketing-unsubscribe`;
  }, 60_000);

  afterAll(async () => {
    if (campaignId) {
      await deleteRows("admin_email_campaigns", `campaign_id=eq.${campaignId}`);
    }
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
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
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
});