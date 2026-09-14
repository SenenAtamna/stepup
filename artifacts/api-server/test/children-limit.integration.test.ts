import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Live regression coverage for the free-account patient limit.
 *
 * This intentionally exercises the same split used by the dashboard:
 * creation goes through the API route, while a refreshed children list is
 * read directly from Supabase with the therapist's normal access token.
 *
 * Required env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);

const RUN_TAG = `children_limit_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

interface SeededUser {
  id: string;
  email: string;
  token: string;
}

async function createConfirmedUser(): Promise<SeededUser> {
  const email = `${RUN_TAG}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}!`;
  const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `בדיקת מגבלת מטופלים ${RUN_TAG}` },
    }),
  });
  if (!createResponse.ok) {
    throw new Error(
      `Failed to create disposable therapist: ${createResponse.status} ${await createResponse.text()}`,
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
    throw new Error(
      `Failed to sign in disposable therapist: ${tokenResponse.status} ${await tokenResponse.text()}`,
    );
  }

  const token = (await tokenResponse.json()) as { access_token?: string };
  if (!token.access_token) {
    throw new Error("Disposable therapist sign-in did not return an access token");
  }

  return { id: created.id, email, token: token.access_token };
}

async function configureFreeProfile(userId: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      subscription_status: "free",
      subscription_expires_at: null,
      payment_exempt: false,
      is_admin: false,
    }),
  });
  if (!response.ok) {
    throw new Error(
      `Failed to configure free test profile: ${response.status} ${await response.text()}`,
    );
  }
}

async function deleteRows(table: string, filter: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  });
  if (!response.ok) {
    throw new Error(
      `Failed to clean ${table}: ${response.status} ${await response.text()}`,
    );
  }
}

async function deleteAuthUser(userId: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(
      `Failed to clean disposable therapist: ${response.status} ${await response.text()}`,
    );
  }
}

const describeIf = hasEnv ? describe : describe.skip;

let server: Server | undefined;
let endpoint = "";
let user: SeededUser | undefined;

describeIf("free patient limit after a real Supabase refresh", () => {
  beforeAll(async () => {
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    const { port } = server.address() as AddressInfo;
    endpoint = `http://127.0.0.1:${port}/api/children`;

    user = await createConfirmedUser();
    await configureFreeProfile(user.id);
  }, 60_000);

  afterAll(async () => {
    let cleanupError: unknown;
    const attemptCleanup = async (cleanup: () => Promise<void>) => {
      try {
        await cleanup();
      } catch (error) {
        cleanupError ??= error;
      }
    };

    if (user) {
      // The disposable therapist owns every row created by this test. Delete
      // children before the profile and Auth user so dependent clinical rows
      // are removed by the database's normal cascade rules.
      await attemptCleanup(() =>
        deleteRows("children", `therapist_id=eq.${user!.id}`),
      );
      await attemptCleanup(() =>
        deleteRows("profiles", `id=eq.${user!.id}`),
      );
      await attemptCleanup(() => deleteAuthUser(user!.id));
    }
    if (server) {
      await attemptCleanup(
        () =>
          new Promise<void>((resolve, reject) =>
            server!.close((error) => (error ? reject(error) : resolve())),
          ),
      );
    }
    if (cleanupError) {
      throw cleanupError;
    }
  }, 60_000);

  it("allows three API creations, rejects the fourth, and refreshes exactly three children", async () => {
    if (!user) throw new Error("Live test user was not initialized");

    const createdIds: string[] = [];
    for (let index = 1; index <= 3; index += 1) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${user.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: `מטופל ${index} ${RUN_TAG}`,
          age: 7,
          gender: "זכר",
        }),
      });

      expect(response.status).toBe(201);
      const body = (await response.json()) as {
        success?: boolean;
        child?: { id?: string; therapist_id?: string; name?: string };
      };
      expect(body.success).toBe(true);
      expect(body.child?.id).toEqual(expect.any(String));
      expect(body.child?.therapist_id).toBe(user.id);
      createdIds.push(body.child!.id!);
    }

    const fourthResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: `מטופל 4 ${RUN_TAG}`,
        age: 7,
        gender: "זכר",
      }),
    });

    expect(fourthResponse.status).toBe(409);
    expect(await fourthResponse.json()).toEqual({
      error: "החשבון החינמי מוגבל לעד 3 מטופלים פעילים. לשימוש ביותר מטופלים, פנו למנהל המערכת.",
      code: "child_limit_reached",
    });

    // This is the equivalent of a fresh useChildren() query after reload:
    // no cached API response or in-memory creation count is involved. Use the
    // raw authenticated REST request so the test cannot accidentally fall
    // back to the anonymous key while constructing a fresh client.
    const refreshedResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/children?select=id%2Ctherapist_id%2Cname&therapist_id=eq.${user.id}&order=created_at.asc`,
      {
        headers: {
          ...anonHeaders,
          Authorization: `Bearer ${user.token}`,
        },
      },
    );
    expect(refreshedResponse.status).toBe(200);
    const refreshedChildren = (await refreshedResponse.json()) as Array<{
      id: string;
      therapist_id: string;
      name: string;
    }>;

    expect(refreshedChildren).toHaveLength(3);
    expect(refreshedChildren.map((child) => child.id)).toEqual(createdIds);
    expect(refreshedChildren.every((child) => child.therapist_id === user!.id)).toBe(
      true,
    );
    expect(refreshedChildren.map((child) => child.name)).toEqual([
      `מטופל 1 ${RUN_TAG}`,
      `מטופל 2 ${RUN_TAG}`,
      `מטופל 3 ${RUN_TAG}`,
    ]);
  }, 120_000);
});