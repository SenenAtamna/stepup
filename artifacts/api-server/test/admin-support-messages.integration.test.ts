import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { assertIsolatedTestProject } from "../../../scripts/sync-test-supabase-schema.mjs";

/**
 * End-to-end check for the therapist → admin message center flow.
 *
 * The test uses an isolated test Supabase project only for disposable setup,
 * authenticated requests, verification, and cleanup. It never prints tokens
 * or credentials. The release gate synchronizes repository migrations and
 * refreshes PostgREST before this test begins.
 */
const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const hasEnv = Boolean(
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    APPLICATION_URL &&
    TEST_PROJECT_REF,
);

if (hasEnv) {
  assertIsolatedTestProject(SUPABASE_URL, APPLICATION_URL, TEST_PROJECT_REF);
}
const RUN_TAG = `supportflow_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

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
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!createResponse.ok) {
    throw new Error(
      `Failed to create disposable therapist: ${createResponse.status}`,
    );
  }
  const created = await createResponse.json();

  const tokenResponse = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password }),
    },
  );
  if (!tokenResponse.ok) {
    throw new Error(
      `Failed to sign in disposable therapist: ${tokenResponse.status}`,
    );
  }
  const tokenJson = await tokenResponse.json();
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
    throw new Error(
      `Failed to find an admin profile: ${profileResponse.status}`,
    );
  }
  const profiles = await profileResponse.json();
  const admin = Array.isArray(profiles) ? profiles[0] : null;
  if (!admin?.id || !admin.email) {
    throw new Error(
      "No admin profile is available for support-flow verification",
    );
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
    throw new Error(
      `Failed to create admin sign-in link: ${linkResponse.status}`,
    );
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
    throw new Error(
      `Admin sign-in verification failed: ${verifyResponse.status}`,
    );
  }
  const verified = await verifyResponse.json();
  const token = verified?.access_token;
  if (!token) {
    throw new Error(
      "Admin sign-in verification did not include an access token",
    );
  }

  return { id: admin.id, email: admin.email, token };
}

async function deleteUser(userId: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

const describeIf = hasEnv ? describe : describe.skip;

describeIf("admin support messages end-to-end", () => {
  let therapist: TestUser | undefined;
  let messageId: string | undefined;
  let server: Server | undefined;
  let apiBase = "";

  beforeAll(async () => {
    therapist = await createConfirmedTherapist();
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    const address = server.address() as AddressInfo;
    apiBase = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (messageId) {
      await fetch(
        `${SUPABASE_URL}/rest/v1/admin_support_messages?id=eq.${messageId}`,
        { method: "DELETE", headers: serviceHeaders },
      ).catch(() => undefined);
    }
    if (therapist) await deleteUser(therapist.id);
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
  });

  it("rejects an unauthenticated caller from the admin support inbox", async () => {
    const response = await fetch(`${apiBase}/api/admin/support-messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "list" }),
    });

    expect(response.status).toBe(401);
  });

  it("delivers a therapist message, an admin reply, and the complete history back to the therapist", async () => {
    const admin = await createAdminSession();
    const subject = `בדיקת מרכז הודעות ${RUN_TAG}`;
    const content = "תוכן בדיקה שנשלח ממטפל למנהל.";

    const createResponse = await fetch(`${apiBase}/api/support-messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${therapist!.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subject, content }),
    });
    expect(createResponse.status).toBe(201);
    const created = await createResponse.json();
    expect(created.message).toMatchObject({
      subject,
      status: "open",
    });
    messageId = created.message.id;

    const listResponse = await fetch(`${apiBase}/api/admin/support-messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${admin.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "list" }),
    });
    expect(listResponse.status).toBe(200);
    const listed = await listResponse.json();
    expect(listed.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: messageId,
          therapist_id: therapist!.id,
          subject,
          content,
          status: "open",
        }),
      ]),
    );

    for (const status of ["in_progress", "resolved"] as const) {
      const updateResponse = await fetch(
        `${apiBase}/api/admin/support-messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${admin.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "update_status",
            id: messageId,
            status,
          }),
        },
      );
      expect(updateResponse.status).toBe(200);
      const updated = await updateResponse.json();
      expect(updated.message).toMatchObject({ id: messageId, status });
    }

    const finalListResponse = await fetch(
      `${apiBase}/api/admin/support-messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${admin.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "list" }),
      },
    );
    expect(finalListResponse.status).toBe(200);
    const finalList = await finalListResponse.json();
    expect(finalList.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: messageId,
          status: "resolved",
          resolved_by: admin.id,
        }),
      ]),
    );

    const replyContent = "קיבלנו את הפנייה ונחזור אליכם עם תשובה מסודרת.";
    const replyResponse = await fetch(`${apiBase}/api/admin/support-messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${admin.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "reply",
        id: messageId,
        content: replyContent,
      }),
    });
    expect(replyResponse.status).toBe(201);
    const replyJson = await replyResponse.json();
    expect(replyJson.reply).toMatchObject({
      message_id: messageId,
      admin_id: admin.id,
      content: replyContent,
    });

    const adminListAfterReply = await fetch(
      `${apiBase}/api/admin/support-messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${admin.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "list" }),
      },
    );
    expect(adminListAfterReply.status).toBe(200);
    const adminHistory = await adminListAfterReply.json();
    expect(adminHistory.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: messageId,
          replies: expect.arrayContaining([
            expect.objectContaining({
              admin_id: admin.id,
              content: replyContent,
            }),
          ]),
        }),
      ]),
    );

    const therapistInboxResponse = await fetch(
      `${apiBase}/api/support-messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${therapist!.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "list" }),
      },
    );
    expect(therapistInboxResponse.status).toBe(200);
    const therapistInbox = await therapistInboxResponse.json();
    expect(therapistInbox.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: messageId,
          therapist_id: therapist!.id,
          replies: expect.arrayContaining([
            expect.objectContaining({
              content: replyContent,
            }),
          ]),
        }),
      ]),
    );

    const therapistAdminListResponse = await fetch(
      `${apiBase}/api/admin/support-messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${therapist!.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "list" }),
      },
    );
    expect(therapistAdminListResponse.status).toBe(403);
  });
});
