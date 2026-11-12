import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LEGACY_TRIAL_PROFILE_MIGRATION_SQL } from "../../stepup/src/utils/sql-templates";
import {
  normalizeLegacyTrialProfiles,
  runStartupLegacyTrialMigration,
} from "../src/lib/invite-user";

/**
 * Database-backed regression check for the legacy-trial entitlement migration.
 *
 * This test is intentionally environment-gated. When live Supabase credentials
 * are available it seeds one disposable profile and representative clinical
 * rows, runs the same normalizer used by the API server, and proves that only
 * entitlement fields changed. A separate test below executes the SQL setup
 * statement in a rolled-back transaction against the designated test project.
 * Neither path exercises the migration against a shared or production profile.
 *
 * Required env for the live API normalizer check:
 * VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * Required env for the isolated SQL check:
 * VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ACCESS_TOKEN,
 * SUPABASE_TEST_PROJECT_REF.
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const MANAGEMENT_ACCESS_TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const hasEnv = Boolean(SUPABASE_URL && SERVICE_KEY && TEST_PROJECT_REF);
const hasSqlEnv = Boolean(
  hasEnv && MANAGEMENT_ACCESS_TOKEN,
);
const RUN_TAG = `legacy_trial_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const fixtureTag = (label: string) => `${RUN_TAG}_${label}_${randomUUID()}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

async function createDisposableUser(runTag: string): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email: `${runTag}@stepupapp.co`,
      password: `Pw_${randomUUID()}!`,
      email_confirm: true,
      user_metadata: { full_name: `בדיקת מיגרציית ניסיון ${runTag}` },
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to create disposable user: ${response.status} ${await response.text()}`);
  }
  const created = (await response.json()) as { id?: string };
  if (!created.id) throw new Error("Disposable user was created without an id");
  return created.id;
}

async function deleteRows(table: string, filter: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  });
  if (!response.ok) {
    throw new Error(`Failed to clean ${table}: ${response.status} ${await response.text()}`);
  }
}

async function deleteAuthUser(userId: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Failed to clean Auth user: ${response.status} ${await response.text()}`);
  }
}

async function selectRows(
  client: ReturnType<typeof createClient>,
  table: string,
  column: string,
  value: string,
): Promise<Record<string, unknown>[]> {
  const { data, error } = await client.from(table).select("*").eq(column, value).order("id");
  if (error) throw error;
  return (data ?? []) as Record<string, unknown>[];
}

describe("legacy trial startup migration wiring", () => {
  it("skips profile updates for an empty configured scope", async () => {
    const client = {
      from() {
        throw new Error("an empty startup scope must not update profiles");
      },
    };

    await expect(runStartupLegacyTrialMigration(client as any, " ,  , ")).resolves.toEqual({
      profileIds: [],
      changedCount: 0,
    });
  });

  it("deduplicates and trims the configured scope while reporting changed rows", async () => {
    let scopedIds: string[] | undefined;
    const client = {
      from(table: string) {
        expect(table).toBe("profiles");
        return {
          update() {
            return {
              eq() {
                return {
                  in(column: string, ids: string[]) {
                    expect(column).toBe("id");
                    scopedIds = ids;
                    return {
                      select: async () => ({
                        data: [{ id: "changed-profile" }],
                        error: null,
                      }),
                    };
                  },
                };
              },
            };
          },
        };
      },
    };

    const previousScope = process.env["LEGACY_TRIAL_PROFILE_IDS"];
    process.env["LEGACY_TRIAL_PROFILE_IDS"] =
      " first-profile, second-profile, first-profile, , second-profile ";
    try {
      await expect(runStartupLegacyTrialMigration(client as any)).resolves.toEqual({
        profileIds: ["first-profile", "second-profile"],
        changedCount: 1,
      });
    } finally {
      if (previousScope === undefined) {
        delete process.env["LEGACY_TRIAL_PROFILE_IDS"];
      } else {
        process.env["LEGACY_TRIAL_PROFILE_IDS"] = previousScope;
      }
    }
    expect(scopedIds).toEqual(["first-profile", "second-profile"]);
  });
});

async function executeTestDatabaseSql(query: string): Promise<void> {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${TEST_PROJECT_REF}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${MANAGEMENT_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Isolated test-database SQL failed: ${response.status} ${await response.text()}`,
    );
  }
}

const describeIf = hasEnv ? describe : describe.skip;
const describeSqlIf = hasSqlEnv ? describe : describe.skip;

describeIf("legacy trial entitlement migration (live integration)", () => {
  it(
    "updates only the scoped trial profile, preserves clinical data, and is idempotent",
    async () => {
      const runTag = fixtureTag("normalizer");
      const projectUrl = new URL(SUPABASE_URL);
      expect(projectUrl.hostname).toBe(`${TEST_PROJECT_REF}.supabase.co`);

      const client = createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      let userId: string | undefined;
      let unrelatedUserId: string | undefined;
      let childId: string | undefined;
      let sessionId: string | undefined;
      let fileId: string | undefined;
      let billingId: string | undefined;

      try {
        userId = await createDisposableUser(runTag);
        unrelatedUserId = await createDisposableUser(`${runTag}_unrelated`);

        const profileUpdate = await client
          .from("profiles")
          .update({
            email: `${runTag}@stepupapp.co`,
            full_name: `בדיקת מיגרציית ניסיון ${runTag}`,
            subscription_status: "trial",
            subscription_expires_at: "2099-01-01T00:00:00.000Z",
            payment_method: "bit",
            payment_status: "paid",
            payment_notes: `legacy fixture ${runTag}`,
          })
          .eq("id", userId);
        if (profileUpdate.error) throw profileUpdate.error;

        const unrelatedProfileUpdate = await client
          .from("profiles")
          .update({
            email: `${runTag}_unrelated@stepupapp.co`,
            full_name: `בדיקת חשבון לא קשור ${runTag}`,
            subscription_status: "trial",
            subscription_expires_at: "2099-02-01",
            payment_method: "bank_transfer",
            payment_status: "paid",
            payment_notes: `unrelated fixture ${runTag}`,
          })
          .eq("id", unrelatedUserId);
        if (unrelatedProfileUpdate.error) throw unrelatedProfileUpdate.error;

        const childInsert = await client
          .from("children")
          .insert({
            therapist_id: userId,
            name: `ילד מיגרציה ${runTag}`,
            gender: "זכר",
            age: 8,
            diagnosis: "בדיקת שימור נתונים",
            background: "נתון קליני שצריך להישאר ללא שינוי",
            yearly_goals: [{ id: "goal-1", description: "מטרה שנשמרת" }],
          })
          .select("id")
          .single();
        if (childInsert.error) throw childInsert.error;
        childId = childInsert.data.id as string;

        const sessionInsert = await client
          .from("sessions")
          .insert({
            child_id: childId,
            observations: `תצפית קלינית ${runTag}`,
            date: "2026-09-01T10:00:00.000Z",
          })
          .select("id")
          .single();
        if (sessionInsert.error) throw sessionInsert.error;
        sessionId = sessionInsert.data.id as string;

        const fileInsert = await client
          .from("child_files")
          .insert({
            child_id: childId,
            file_name: `מסמך-${runTag}.txt`,
            file_url: `https://example.invalid/${runTag}.txt`,
            file_type: "text/plain",
            storage_path: `${childId}/${runTag}.txt`,
            extracted_text: `תוכן מסמך קליני ${runTag}`,
          })
          .select("id")
          .single();
        if (fileInsert.error) throw fileInsert.error;
        fileId = fileInsert.data.id as string;

        const billingInsert = await client
          .from("billing_history")
          .insert({
            therapist_id: userId,
            action_type: "subscription_change",
            old_value: "trial",
            new_value: "free",
            notes: `היסטוריית חיוב ${runTag}`,
          })
          .select("id")
          .single();
        if (billingInsert.error) throw billingInsert.error;
        billingId = billingInsert.data.id as string;

        const before = {
          children: await selectRows(client, "children", "id", childId),
          sessions: await selectRows(client, "sessions", "id", sessionId),
          documents: await selectRows(client, "child_files", "id", fileId),
          billingHistory: await selectRows(client, "billing_history", "id", billingId),
        };

        await expect(normalizeLegacyTrialProfiles(client, [userId])).resolves.toBe(1);
        await expect(normalizeLegacyTrialProfiles(client, [userId])).resolves.toBe(0);

        const { data: profile, error: profileError } = await client
          .from("profiles")
          .select(
            "subscription_status, subscription_expires_at, payment_method, payment_status, payment_notes",
          )
          .eq("id", userId)
          .single();
        if (profileError) throw profileError;
        expect(profile).toEqual({
          subscription_status: "free",
          subscription_expires_at: null,
          payment_method: null,
          payment_status: "unpaid",
          payment_notes: null,
        });

        const { data: unrelatedProfile, error: unrelatedProfileError } = await client
          .from("profiles")
          .select(
            "subscription_status, subscription_expires_at, payment_method, payment_status, payment_notes",
          )
          .eq("id", unrelatedUserId)
          .single();
        if (unrelatedProfileError) throw unrelatedProfileError;
        expect({ ...unrelatedProfile, subscription_expires_at: unrelatedProfile.subscription_expires_at?.slice(0, 10) }).toEqual({
          subscription_status: "trial",
          subscription_expires_at: "2099-02-01",
          payment_method: "bank_transfer",
          payment_status: "paid",
          payment_notes: `unrelated fixture ${runTag}`,
        });

        const after = {
          children: await selectRows(client, "children", "id", childId),
          sessions: await selectRows(client, "sessions", "id", sessionId),
          documents: await selectRows(client, "child_files", "id", fileId),
          billingHistory: await selectRows(client, "billing_history", "id", billingId),
        };
        expect(after).toEqual(before);
      } finally {
        if (billingId) await deleteRows("billing_history", `id=eq.${billingId}`);
        if (fileId) await deleteRows("child_files", `id=eq.${fileId}`);
        if (sessionId) await deleteRows("sessions", `id=eq.${sessionId}`);
        if (childId) await deleteRows("children", `id=eq.${childId}`);
        if (userId) {
          await deleteRows("profiles", `id=eq.${userId}`);
          await deleteAuthUser(userId);
        }
        if (unrelatedUserId) {
          await deleteRows("profiles", `id=eq.${unrelatedUserId}`);
          await deleteAuthUser(unrelatedUserId);
        }
      }
    },
    60_000,
  );
});


describeSqlIf("legacy trial entitlement SQL (isolated test database)", () => {
  it(
    "executes the setup UPDATE without changing clinical snapshots",
    async () => {
      const runTag = fixtureTag("sql");
      const projectUrl = new URL(SUPABASE_URL);
      expect(projectUrl.hostname).toBe(`${TEST_PROJECT_REF}.supabase.co`);

      const client = createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      let userId: string | undefined;
      let childId: string | undefined;
      let sessionId: string | undefined;
      let fileId: string | undefined;
      let billingId: string | undefined;

      try {
        userId = await createDisposableUser(runTag);

        const profileUpdate = await client
          .from("profiles")
          .update({
            email: `${runTag}@stepupapp.co`,
            full_name: `בדיקת SQL מיגרציית ניסיון ${runTag}`,
            subscription_status: "trial",
            subscription_expires_at: "2099-01-01T00:00:00.000Z",
            payment_method: "bit",
            payment_status: "paid",
            payment_notes: `legacy SQL fixture ${runTag}`,
          })
          .eq("id", userId);
        if (profileUpdate.error) throw profileUpdate.error;

        const childInsert = await client
          .from("children")
          .insert({
            therapist_id: userId,
            name: `ילד SQL מיגרציה ${runTag}`,
            gender: "זכר",
            age: 8,
            diagnosis: "בדיקת שימור נתונים",
            background: "נתון קליני שצריך להישאר ללא שינוי",
            yearly_goals: [{ id: "goal-sql", description: "מטרה שנשמרת" }],
          })
          .select("id")
          .single();
        if (childInsert.error) throw childInsert.error;
        childId = childInsert.data.id as string;

        const sessionInsert = await client
          .from("sessions")
          .insert({
            child_id: childId,
            observations: `תצפית קלינית SQL ${runTag}`,
            date: "2026-09-01T10:00:00.000Z",
          })
          .select("id")
          .single();
        if (sessionInsert.error) throw sessionInsert.error;
        sessionId = sessionInsert.data.id as string;

        const fileInsert = await client
          .from("child_files")
          .insert({
            child_id: childId,
            file_name: `מסמך-SQL-${runTag}.txt`,
            file_url: `https://example.invalid/${runTag}.txt`,
            file_type: "text/plain",
            storage_path: `${childId}/${runTag}.txt`,
            extracted_text: `תוכן מסמך קליני SQL ${runTag}`,
          })
          .select("id")
          .single();
        if (fileInsert.error) throw fileInsert.error;
        fileId = fileInsert.data.id as string;

        const billingInsert = await client
          .from("billing_history")
          .insert({
            therapist_id: userId,
            action_type: "subscription_change",
            old_value: "trial",
            new_value: "free",
            notes: `היסטוריית חיוב SQL ${runTag}`,
          })
          .select("id")
          .single();
        if (billingInsert.error) throw billingInsert.error;
        billingId = billingInsert.data.id as string;

        const before = {
          children: await selectRows(client, "children", "id", childId),
          sessions: await selectRows(client, "sessions", "id", sessionId),
          documents: await selectRows(client, "child_files", "id", fileId),
          billingHistory: await selectRows(client, "billing_history", "id", billingId),
        };

        await executeTestDatabaseSql(`BEGIN;
${LEGACY_TRIAL_PROFILE_MIGRATION_SQL}
DO $$
DECLARE
  migrated_profile public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO migrated_profile
  FROM public.profiles
  WHERE id = '${userId}'::uuid;

  IF lower(coalesce(migrated_profile.subscription_status, '')) <> 'free'
     OR migrated_profile.subscription_expires_at IS NOT NULL
     OR migrated_profile.payment_method IS NOT NULL
     OR lower(coalesce(migrated_profile.payment_status, '')) <> 'unpaid'
     OR migrated_profile.payment_notes IS NOT NULL THEN
    RAISE EXCEPTION 'legacy trial SQL did not produce a permanent unpaid free profile';
  END IF;
END
$$;
ROLLBACK;`);

        const after = {
          children: await selectRows(client, "children", "id", childId),
          sessions: await selectRows(client, "sessions", "id", sessionId),
          documents: await selectRows(client, "child_files", "id", fileId),
          billingHistory: await selectRows(client, "billing_history", "id", billingId),
        };
        expect(after).toEqual(before);
      } finally {
        if (billingId) await deleteRows("billing_history", `id=eq.${billingId}`);
        if (fileId) await deleteRows("child_files", `id=eq.${fileId}`);
        if (sessionId) await deleteRows("sessions", `id=eq.${sessionId}`);
        if (childId) await deleteRows("children", `id=eq.${childId}`);
        if (userId) {
          await deleteRows("profiles", `id=eq.${userId}`);
          await deleteAuthUser(userId);
        }
      }
    },
    60_000,
  );
});