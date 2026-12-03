import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertIsolatedTestProject } from "../../../scripts/sync-test-supabase-schema.mjs";

const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const hasIsolatedTestProject = Boolean(
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    TEST_PROJECT_REF &&
    APPLICATION_URL,
);

if (hasIsolatedTestProject) {
  assertIsolatedTestProject(SUPABASE_URL, APPLICATION_URL, TEST_PROJECT_REF);
}

const runTag = `system_message_rls_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

type TestUser = { id: string; email: string; token: string };
type TestMessage = { id: string; title: string };

const seededUserIds: string[] = [];
const organizationIds: string[] = [];
const messageIds: string[] = [];
let therapistOne: TestUser;
let therapistTwo: TestUser;
let clinicOrganizationId: string;
let schoolOrganizationId: string;
let otherOrganizationId: string;
let messages: Record<string, TestMessage>;

async function createTherapist(label: string): Promise<TestUser> {
  const email = `${runTag}_${label}@stepupapp.co`;
  const password = `Pw_${runTag}_${label}!`;
  const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!createResponse.ok) {
    throw new Error(`Creating isolated test user failed: ${createResponse.status}`);
  }
  const created = await createResponse.json();
  seededUserIds.push(created.id);

  const tokenResponse = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password }),
    },
  );
  if (!tokenResponse.ok) {
    throw new Error(`Signing in isolated test user failed: ${tokenResponse.status}`);
  }
  const token = (await tokenResponse.json()).access_token;
  if (!token) throw new Error("Isolated test user sign-in returned no token");
  return { id: created.id, email, token };
}

async function serviceRequest(
  path: string,
  options: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...serviceHeaders,
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function userRequest(
  user: TestUser,
  path: string,
  options: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...anonHeaders,
      Authorization: `Bearer ${user.token}`,
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function createOrganization(type: "clinic" | "school"): Promise<string> {
  const response = await serviceRequest("organizations", {
    method: "POST",
    prefer: "return=representation",
    body: { name: `${runTag}_${type}_${organizationIds.length + 1}`, type },
  });
  if (!response.ok) {
    throw new Error(`Creating isolated test organization failed: ${response.status}`);
  }
  const rows = await response.json();
  organizationIds.push(rows[0].id);
  return rows[0].id;
}

async function addMembership(
  userId: string,
  organizationId: string,
  status: "approved" | "pending",
) {
  const response = await serviceRequest("organization_memberships", {
    method: "POST",
    prefer: "return=minimal",
    body: {
      user_id: userId,
      organization_id: organizationId,
      organization_role: "therapist",
      status,
    },
  });
  if (!response.ok) {
    throw new Error(`Creating isolated approved membership failed: ${response.status}`);
  }
}

async function seedMessages(): Promise<Record<string, TestMessage>> {
  const definitions = [
    { key: "all", title: `${runTag}_all`, target_type: "all", target_id: null },
    { key: "clinicOrg", title: `${runTag}_clinic_org`, target_type: "organization_id", target_id: clinicOrganizationId },
    { key: "schoolOrg", title: `${runTag}_school_org`, target_type: "organization_id", target_id: schoolOrganizationId },
    { key: "otherOrg", title: `${runTag}_other_org`, target_type: "organization_id", target_id: otherOrganizationId },
    { key: "clinic", title: `${runTag}_clinic`, target_type: "clinic", target_id: null },
    { key: "school", title: `${runTag}_school`, target_type: "school", target_id: null },
  ];
  const rows = definitions.map((row) => ({
    title: row.title,
    target_type: row.target_type,
    target_id: row.target_id,
    admin_id: therapistOne.id,
    content: "הודעת בדיקה ללא מידע אישי",
    is_urgent: false,
  }));

  const response = await serviceRequest("system_messages", {
    method: "POST",
    prefer: "return=representation",
    body: rows,
  });
  if (!response.ok) {
    throw new Error(`Seeding isolated system messages failed: ${response.status}`);
  }
  const inserted = await response.json() as Array<{ id: string; title: string }>;
  inserted.forEach((message) => messageIds.push(message.id));
  return Object.fromEntries(
    inserted.map((message) => {
      const key = definitions.find((row) => row.title === message.title)?.key;
      return [key ?? message.title, message];
    }),
  );
}

async function visibleMessageTitles(user: TestUser): Promise<Set<string>> {
  const response = await userRequest(
    user,
    `system_messages?select=title&title=like.${encodeURIComponent(`${runTag}_*`)}`,
  );
  if (!response.ok) {
    throw new Error(`Reading messages as isolated therapist failed: ${response.status}`);
  }
  const rows = await response.json() as Array<{ title: string }>;
  return new Set(rows.map((row) => row.title));
}

async function cleanupFixtures(): Promise<void> {
  if (messageIds.length > 0) {
    await serviceRequest(`system_messages?id=in.(${messageIds.join(",")})`, {
      method: "DELETE",
    });
  }
  if (organizationIds.length > 0) {
    await serviceRequest(`organization_memberships?organization_id=in.(${organizationIds.join(",")})`, {
      method: "DELETE",
    });
    await serviceRequest(`organizations?id=in.(${organizationIds.join(",")})`, {
      method: "DELETE",
    });
  }
  for (const userId of seededUserIds) {
    await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: "DELETE",
      headers: serviceHeaders,
    });
  }
}

describe.skipIf(!hasIsolatedTestProject)("system message RLS in isolated Supabase", () => {
  beforeAll(async () => {
    therapistOne = await createTherapist("one");
    therapistTwo = await createTherapist("two");
    clinicOrganizationId = await createOrganization("clinic");
    schoolOrganizationId = await createOrganization("school");
    otherOrganizationId = await createOrganization("school");
    await addMembership(therapistOne.id, clinicOrganizationId, "approved");
    await addMembership(therapistOne.id, otherOrganizationId, "pending");
    await addMembership(therapistTwo.id, schoolOrganizationId, "approved");
    messages = await seedMessages();
  }, 60_000);

  afterAll(async () => {
    await cleanupFixtures();
  }, 60_000);

  it("returns only global, approved-organization, and matching-organization-type messages", async () => {
    const therapistOneTitles = await visibleMessageTitles(therapistOne);
    expect(therapistOneTitles).toEqual(new Set([
      `${runTag}_all`,
      `${runTag}_clinic_org`,
      `${runTag}_clinic`,
    ]));

    const therapistTwoTitles = await visibleMessageTitles(therapistTwo);
    expect(therapistTwoTitles).toEqual(new Set([
      `${runTag}_all`,
      `${runTag}_school_org`,
      `${runTag}_school`,
    ]));
  }, 30_000);

  it("blocks system-message creation by a non-admin and limits read receipts to self", async () => {
    const insertMessage = await userRequest(therapistOne, "system_messages", {
      method: "POST",
      prefer: "return=minimal",
      body: {
        admin_id: therapistOne.id,
        title: `${runTag}_forbidden`,
        content: "הודעת בדיקה",
        target_type: "all",
        target_id: null,
        is_urgent: false,
      },
    });
    expect([401, 403]).toContain(insertMessage.status);

    const sharedMessageId = messages.all.id;
    const otherTherapistMessageId = messages.schoolOrg.id;
    const ownRead = await userRequest(therapistOne, "message_reads", {
      method: "POST",
      prefer: "resolution=ignore-duplicates,return=minimal",
      body: { message_id: sharedMessageId, user_id: therapistOne.id },
    });
    expect(ownRead.status).toBeLessThan(300);

    const duplicateRead = await userRequest(therapistOne, "message_reads", {
      method: "POST",
      prefer: "resolution=ignore-duplicates,return=minimal",
      body: { message_id: sharedMessageId, user_id: therapistOne.id },
    });
    expect(duplicateRead.status).toBeLessThan(300);

    const crossUserRead = await userRequest(therapistOne, "message_reads", {
      method: "POST",
      prefer: "return=minimal",
      body: { message_id: sharedMessageId, user_id: therapistTwo.id },
    });
    expect([401, 403]).toContain(crossUserRead.status);

    const readForHiddenMessage = await userRequest(therapistOne, "message_reads", {
      method: "POST",
      prefer: "return=minimal",
      body: { message_id: otherTherapistMessageId, user_id: therapistOne.id },
    });
    expect([401, 403]).toContain(readForHiddenMessage.status);

    const readsResponse = await userRequest(
      therapistOne,
      `message_reads?select=message_id,user_id&user_id=eq.${therapistOne.id}`,
    );
    expect(readsResponse.ok).toBe(true);
    const reads = await readsResponse.json() as Array<{ message_id: string; user_id: string }>;
    expect(reads).toEqual([{ message_id: sharedMessageId, user_id: therapistOne.id }]);
  }, 30_000);
});
