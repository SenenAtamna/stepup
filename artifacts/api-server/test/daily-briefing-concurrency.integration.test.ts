import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const mocks = vi.hoisted(() => ({
  sendEmailViaProvider: vi.fn(),
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => false,
  sendEmailViaProvider: mocks.sendEmailViaProvider,
}));

import { runDailyTherapistBriefings } from "../src/lib/daily-briefing";

const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const projectRef = (value: string) =>
  new URL(value).hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1] ?? "";
const hasIsolatedProject = Boolean(
  SUPABASE_URL &&
    SERVICE_KEY &&
    TEST_PROJECT_REF &&
    APPLICATION_URL &&
    projectRef(SUPABASE_URL) === TEST_PROJECT_REF &&
    projectRef(APPLICATION_URL) !== TEST_PROJECT_REF,
);
const describeIf = hasIsolatedProject ? describe : describe.skip;
const runTag = `briefing_race_${Date.now()}_${randomUUID().slice(0, 8)}`;
const fakeRecipient = `${runTag}@example.test`;
const originalEnvironment = {
  mailFrom: process.env.MAIL_FROM,
  sessionSecret: process.env.SESSION_SECRET,
  sendHour: process.env.DAILY_BRIEFING_SEND_HOUR,
};

type CreatedUser = { id: string };
let therapistId: string | undefined;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

function scopeProfileQuery(query: any, userId: string): any {
  return new Proxy(query, {
    get(target, property) {
      if (property === "range") {
        return (start: number, end: number) =>
          scopeProfileQuery(target.range(start, end), userId).eq("id", userId);
      }
      const member = Reflect.get(target, property, target);
      if (typeof member !== "function") return member;
      if (property === "then") return member.bind(target);
      return (...args: any[]) => {
        const result = Reflect.apply(member, target, args);
        if (
          result &&
          typeof result === "object" &&
          !(result instanceof Promise) &&
          typeof result.then === "function"
        ) {
          return scopeProfileQuery(result, userId);
        }
        return result;
      };
    },
  });
}

function createWorkerClient(userId: string): SupabaseClient {
  const client = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Restrict this scheduler run to the disposable recipient. The database
  // operations for that recipient remain real and shared by both workers.
  return new Proxy(client, {
    get(target, property) {
      if (property === "from") {
        return (table: string) => {
          const query = target.from(table);
          if (table !== "profiles") return query;
          return scopeProfileQuery(query, userId);
        };
      }
      const member = Reflect.get(target, property, target);
      return typeof member === "function" ? member.bind(target) : member;
    },
  });
}

function todayAtIsraelMorning(hour: number, minute: number): Date {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = Number(dateParts.find((part) => part.type === "year")?.value);
  const month = Number(dateParts.find((part) => part.type === "month")?.value);
  const day = Number(dateParts.find((part) => part.type === "day")?.value);
  const offsetText = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jerusalem",
    timeZoneName: "longOffset",
  }).formatToParts(now).find((part) => part.type === "timeZoneName")?.value;
  const offset = offsetText?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
  if (!year || !month || !day || !offset) {
    throw new Error("Could not calculate a safe Israel-local test time");
  }
  const offsetMinutes =
    (offset[1] === "+" ? 1 : -1) *
    (Number(offset[2]) * 60 + Number(offset[3]));
  return new Date(
    Date.UTC(year, month - 1, day, hour, minute) - offsetMinutes * 60_000,
  );
}

async function removeDisposableUser(userId: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Could not remove disposable briefing test user (${response.status})`);
  }
}

describeIf("daily briefing concurrent workers (isolated Supabase)", () => {
  beforeAll(async () => {
    if (
      projectRef(SUPABASE_URL) !== TEST_PROJECT_REF ||
      projectRef(SUPABASE_URL) === projectRef(APPLICATION_URL)
    ) {
      throw new Error("Daily briefing concurrency test requires a separate Supabase test project");
    }

    process.env.MAIL_FROM = "stepup-test@example.test";
    process.env.SESSION_SECRET = "daily-briefing-integration-test-secret-not-a-credential";
    process.env.DAILY_BRIEFING_SEND_HOUR = "0";
    mocks.sendEmailViaProvider.mockReset();
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });

    const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({
        email: fakeRecipient,
        password: `Disposable_${randomUUID()}!`,
        email_confirm: true,
        user_metadata: { full_name: "Daily briefing concurrency test" },
      }),
    });
    if (!createResponse.ok) {
      throw new Error(`Could not create disposable briefing user (${createResponse.status})`);
    }
    const created = (await createResponse.json()) as CreatedUser;
    if (!created.id) throw new Error("Disposable briefing user was created without an ID");
    therapistId = created.id;

    const profileResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(therapistId)}`,
      {
        method: "PATCH",
        headers: { ...serviceHeaders, Prefer: "return=representation" },
        body: JSON.stringify({
          email: fakeRecipient,
          profession: "בדיקת שליחה",
          subscription_status: "free",
          is_admin: false,
        created_at: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
        }),
      },
    );
    if (!profileResponse.ok || (await profileResponse.json()).length !== 1) {
      throw new Error("Could not configure the disposable daily briefing profile");
    }
  });

  afterAll(async () => {
    if (therapistId) await removeDisposableUser(therapistId);
    if (originalEnvironment.mailFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = originalEnvironment.mailFrom;
    if (originalEnvironment.sessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalEnvironment.sessionSecret;
    if (originalEnvironment.sendHour === undefined) delete process.env.DAILY_BRIEFING_SEND_HOUR;
    else process.env.DAILY_BRIEFING_SEND_HOUR = originalEnvironment.sendHour;
  });

  it("allows at most one provider send for the same recipient and local date", async () => {
    if (!therapistId) throw new Error("Disposable briefing user was not initialized");

    const now = todayAtIsraelMorning(8, 0);
    const [firstWorker, secondWorker] = await Promise.all([
      runDailyTherapistBriefings(createWorkerClient(therapistId), now),
      runDailyTherapistBriefings(createWorkerClient(therapistId), now),
    ]);
    expect(firstWorker.considered).toBe(1);
    expect(secondWorker.considered).toBe(1);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: deliveries, error } = await admin
      .from("daily_briefing_deliveries")
      .select("id, local_date, status, attempt_count")
      .eq("user_id", therapistId);
    if (error) throw error;

    expect(deliveries).toHaveLength(1);
    expect(deliveries?.[0]).toMatchObject({ status: "sent", attempt_count: 1 });
    expect(mocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    const providerRequest = mocks.sendEmailViaProvider.mock.calls[0][0];
    expect(providerRequest.body.to).toEqual([fakeRecipient]);
    expect(providerRequest.headers["Idempotency-Key"]).toBe(
      `daily-briefing/${therapistId}/${deliveries?.[0].local_date}`,
    );
  });
});
