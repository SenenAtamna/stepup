import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getPwaReminderEligibleUserIds,
  shouldIncludePwaReminderForUser,
} from "../src/lib/pwa-install-reminder";

type FakeProfile = {
  id: string;
  email: string | null;
  is_admin: boolean | null;
  profession: string | null;
  pwa_installed_at: string | null;
  pwa_last_standalone_at: string | null;
};

function makeAdminClient(
  profiles: FakeProfile[],
  users: Array<{
    id: string;
    email: string;
    email_confirmed_at: string | null;
    banned_until?: string | null;
    deleted_at?: string | null;
  }>,
  options: { profileError?: boolean } = {},
) {
  const listUsers = vi.fn(async () => ({ data: { users }, error: null }));
  const getUserById = vi.fn(async (id: string) => ({
    data: { user: users.find((user) => user.id === id) ?? null },
    error: null,
  }));
  const query = {
    select: vi.fn(() => query),
    in: vi.fn(async (_column: string, ids: string[]) => ({
      data: options.profileError
        ? null
        : profiles.filter((profile) => ids.includes(profile.id)),
      error: options.profileError ? new Error("profile lookup failed") : null,
    })),
  };
  const admin = {
    auth: { admin: { listUsers, getUserById } },
    from: vi.fn(() => query),
  } as unknown as SupabaseClient;
  return { admin, listUsers, getUserById, profileQuery: query };
}

function profile(
  id: string,
  overrides: Partial<FakeProfile> = {},
): FakeProfile {
  return {
    id,
    email: `${id}@example.test`,
    is_admin: false,
    profession: "קלינאות תקשורת",
    pwa_installed_at: null,
    pwa_last_standalone_at: null,
    ...overrides,
  };
}

function verifiedUser(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    email: `${id}@example.test`,
    email_confirmed_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("PWA install reminder eligibility", () => {
  it("includes only verified, active therapists with no install telemetry", async () => {
    const profiles = [
      profile("not-installed"),
      profile("app-installed", { pwa_installed_at: "2026-12-01T00:00:00Z" }),
      profile("standalone-used", { pwa_last_standalone_at: "2026-12-02T00:00:00Z" }),
      profile("admin", { is_admin: true }),
      profile("no-profession", { profession: null }),
      profile("email-mismatch", { email: "different@example.test" }),
      profile("unconfirmed"),
      profile("banned"),
    ];
    const { admin, listUsers } = makeAdminClient(profiles, [
      verifiedUser("not-installed"),
      verifiedUser("app-installed"),
      verifiedUser("standalone-used"),
      verifiedUser("admin"),
      verifiedUser("no-profession"),
      verifiedUser("email-mismatch"),
      verifiedUser("unconfirmed", { email_confirmed_at: null }),
      verifiedUser("banned", { banned_until: "2999-01-01T00:00:00Z" }),
    ]);

    const eligible = await getPwaReminderEligibleUserIds(
      profiles.map(({ id }) => id),
      { admin },
    );

    expect([...eligible]).toEqual(["not-installed"]);
    expect(listUsers).toHaveBeenCalledOnce();
  });

  it("checks a single user through Auth and fails closed without a user id", async () => {
    const { admin, getUserById } = makeAdminClient(
      [profile("eligible")],
      [verifiedUser("eligible")],
    );

    await expect(shouldIncludePwaReminderForUser(null, admin)).resolves.toBe(false);
    await expect(shouldIncludePwaReminderForUser("eligible", admin)).resolves.toBe(true);
    expect(getUserById).toHaveBeenCalledOnce();
  });

  it("omits the reminder when profile lookup fails", async () => {
    const { admin } = makeAdminClient(
      [profile("eligible")],
      [verifiedUser("eligible")],
      { profileError: true },
    );

    await expect(shouldIncludePwaReminderForUser("eligible", admin)).resolves.toBe(false);
  });

  it("uses bounded profile batches for large recipient sets", async () => {
    const ids = Array.from({ length: 201 }, (_, index) => `therapist-${index}`);
    const profiles = ids.map((id) => profile(id));
    const { admin, profileQuery } = makeAdminClient(profiles, []);

    const eligible = await getPwaReminderEligibleUserIds(ids, {
      admin,
      verifiedUserIds: new Set(ids),
    });

    expect(eligible.size).toBe(ids.length);
    expect(profileQuery.in).toHaveBeenCalledTimes(2);
  });
});
