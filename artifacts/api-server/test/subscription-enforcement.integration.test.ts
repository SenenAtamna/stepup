import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Route-level subscription enforcement test for the AI generation endpoint
 * (`POST /api/generate-smart-content`).
 *
 * Proves, against the real Express app and live Supabase:
 * - expired/cancelled users get 403 subscription_inactive
 * - active and payment-exempt users pass the gate (an invalid `type` then
 *   yields 400 "Unknown type" — i.e. the request got PAST the subscription
 *   gate without invoking any AI call)
 * - flipping the status back restores access immediately
 *
 * The fail-closed behavior on profile-lookup failure is unit-tested with a
 * stub client in `subscription.test.ts` (can't be induced against live infra).
 *
 * Requires: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
// Keeps the other subscription checks runnable without changing ban_duration.
const skipAuthBanIntegration =
  process.env.SKIP_AUTH_BAN_INTEGRATION === "1";

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const RUN_TAG = `subtest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

interface SeededUser {
  id: string;
  email: string;
  token: string;
}

async function createConfirmedUser(label: string): Promise<SeededUser> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;

  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!createRes.ok) {
    throw new Error(`create user failed: ${createRes.status} ${await createRes.text()}`);
  }
  const { id } = await createRes.json();

  const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!tokenRes.ok) {
    throw new Error(`sign-in failed: ${tokenRes.status} ${await tokenRes.text()}`);
  }
  const { access_token: token } = await tokenRes.json();
  return { id, email, token };
}

/** Service-role update of the user's profile subscription fields. */
async function setProfile(
  userId: string,
  fields: Record<string, unknown>,
): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) {
    throw new Error(`profile update failed: ${res.status} ${await res.text()}`);
  }

  // Keep this route-gate fixture independent from the separate auth-ban
  // tests. The development API process may periodically sync blocked profiles
  // and revoke the disposable user's token while this suite is transitioning
  // statuses; those tests must receive a valid session to assert 403 vs 400.
  if (!skipAuthBanIntegration) {
    const unbanRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: "PUT",
      headers: { ...serviceHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ ban_duration: "none" }),
    });
    if (!unbanRes.ok) {
      throw new Error(`clear auth ban failed: ${unbanRes.status} ${await unbanRes.text()}`);
    }
  }
}

async function deleteUser(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
}

let server: Server;
let endpoint: string;
let user: SeededUser;

async function callEndpoint(token: string): Promise<{ status: number; json: any }> {
  // `type: "___bogus___"` never reaches OpenAI: if the subscription gate
  // passes, the route responds 400 "Unknown type". So status tells us exactly
  // which layer handled the request: 403 = subscription gate, 400 = past it.
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ type: "___bogus___" }),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* ignore */
  }
  return { status: res.status, json };
}

const describeIf = hasEnv ? describe : describe.skip;
const describeAuthBanIf =
  hasEnv && !skipAuthBanIntegration ? describe : describe.skip;

describeIf("subscription enforcement on /api/generate-smart-content", () => {
  beforeAll(async () => {
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    endpoint = `http://127.0.0.1:${port}/api/generate-smart-content`;
    user = await createConfirmedUser("blocked");
  }, 60_000);

  afterAll(async () => {
    if (user) await deleteUser(user.id);
    if (server) await new Promise<void>((r) => server.close(() => r()));
  });

  it("refuses AI generation for an expired user (403 subscription_inactive)", async () => {
    await setProfile(user.id, { subscription_status: "expired", payment_exempt: false });
    const { status, json } = await callEndpoint(user.token);
    expect(status).toBe(403);
    expect(json?.error).toBe("subscription_inactive");
  });

  it("refuses AI generation for a cancelled user (403 subscription_inactive)", async () => {
    await setProfile(user.id, { subscription_status: "cancelled" });
    const { status, json } = await callEndpoint(user.token);
    expect(status).toBe(403);
    expect(json?.error).toBe("subscription_inactive");
  });

  it("lets a cancelled but payment-exempt user through the gate", async () => {
    await setProfile(user.id, { subscription_status: "cancelled", payment_exempt: true });
    const { status } = await callEndpoint(user.token);
    expect(status).toBe(400); // past the gate; rejected as unknown type, no AI call
  });

  it("restores access immediately when set back to active", async () => {
    await setProfile(user.id, { subscription_status: "active", payment_exempt: false });
    const { status } = await callEndpoint(user.token);
    expect(status).toBe(400); // past the gate
  });

  it("refuses async-job polling for a user expired AFTER starting the job", async () => {
    // Start an async job while the user is active…
    await setProfile(user.id, { subscription_status: "active", payment_exempt: false });
    const start = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ type: "___bogus___", async: true }),
    });
    expect(start.status).toBe(202);
    const { jobId } = (await start.json()) as { jobId: string };
    expect(jobId).toBeTruthy();

    // …then expire them and poll: the paid result must be withheld (403).
    await setProfile(user.id, { subscription_status: "expired" });
    const pollEndpoint = endpoint.replace(
      "/generate-smart-content",
      `/smart-content-jobs/${jobId}`,
    );
    const poll = await fetch(pollEndpoint, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(poll.status).toBe(403);
    expect(((await poll.json()) as any)?.error).toBe("subscription_inactive");

    // Reactivation restores polling access immediately.
    await setProfile(user.id, { subscription_status: "active" });
    const pollOk = await fetch(pollEndpoint, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(pollOk.status).toBe(200);
  });

  it("also blocks PDF export for an expired user and restores on reactivation", async () => {
    const pdfEndpoint = endpoint.replace("/generate-smart-content", "/generate-pdf");
    const callPdf = async () =>
      fetch(pdfEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ type: "report", data: {}, filename: "t.pdf" }),
      });

    await setProfile(user.id, { subscription_status: "expired", payment_exempt: false });
    const blocked = await callPdf();
    expect(blocked.status).toBe(403);
    expect((await blocked.json())?.error).toBe("subscription_inactive");

    await setProfile(user.id, { subscription_status: "active" });
    const ok = await callPdf();
    expect(ok.status).toBe(200);
  });

  it("blocks child-file URLs and IEP Word downloads for an expired user", async () => {
    await setProfile(user.id, { subscription_status: "expired", payment_exempt: false });

    const childFile = await fetch(
      endpoint.replace("/generate-smart-content", "/child-file-url"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ fileId: "00000000-0000-0000-0000-000000000000" }),
      },
    );
    expect(childFile.status).toBe(403);
    expect((await childFile.json())?.error).toBe("subscription_inactive");

    const iepDocx = await fetch(
      endpoint.replace("/generate-smart-content", "/iep-docx"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ reportId: "00000000-0000-0000-0000-000000000000" }),
      },
    );
    expect(iepDocx.status).toBe(403);
    expect((await iepDocx.json())?.error).toBe("subscription_inactive");
  });
});

// ── Auth-ban sign-in enforcement ──────────────────────────────────────────────
// Supabase `ban_duration` blocks new logins immediately; existing access tokens
// remain valid until they expire (≤1 h JWT TTL — unavoidable without RLS
// policies on each table). The full data-boundary fix is provided as a SQL
// migration file: supabase/migrations/20260818_subscription_gate_rls.sql
//
// This suite tests the auth-ban mechanism that admin/update-subscription
// applies: after banning an expired user they cannot sign in again, and after
// unbanning (restoring to active) sign-in succeeds.
describeAuthBanIf("auth-ban sign-in enforcement (data-boundary layer)", () => {
  let banUser: SeededUser;

  /** Apply or clear a Supabase Auth ban via the admin API (service-role). */
  async function setAuthBan(userId: string, banDuration: string) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: "PUT",
      headers: { ...serviceHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ ban_duration: banDuration }),
    });
    if (!res.ok) {
      throw new Error(`setAuthBan(${userId}, ${banDuration}) failed: ${res.status} ${await res.text()}`);
    }
  }

  /** Try to sign in and return the HTTP status code. */
  async function trySignIn(email: string, password: string): Promise<number> {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    return res.status;
  }

  beforeAll(async () => {
    banUser = await createConfirmedUser("bantest");
    await setProfile(banUser.id, { subscription_status: "active", payment_exempt: false });
  }, 60_000);

  afterAll(async () => {
    if (banUser) {
      await setAuthBan(banUser.id, "none").catch(() => {});
      await deleteUser(banUser.id);
    }
  });

  it("active (unbanned) user can sign in successfully", async () => {
    const email = banUser.email;
    const password = `Pw_${RUN_TAG}_bantest!`;
    const status = await trySignIn(email, password);
    expect(status).toBe(200);
  });

  it("after auth ban (expired), user cannot sign in — authentication boundary enforced", async () => {
    // This is exactly what admin/update-subscription applies for expired/cancelled users
    await setAuthBan(banUser.id, "876000h"); // same constant as admin-subscription.ts

    const email = banUser.email;
    const password = `Pw_${RUN_TAG}_bantest!`;
    const status = await trySignIn(email, password);
    // Supabase returns 400 with "User is banned" for banned users
    expect(status).toBe(400);
  });

  it("after unban (restored to active), user can sign in again", async () => {
    await setAuthBan(banUser.id, "none");

    const email = banUser.email;
    const password = `Pw_${RUN_TAG}_bantest!`;
    const status = await trySignIn(email, password);
    expect(status).toBe(200);
  });
});
