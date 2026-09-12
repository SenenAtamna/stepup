import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { normalizeLegacyTrialProfiles } from "../src/lib/invite-user";

/**
 * Database-backed regression check for the legacy-trial entitlement migration.
 *
 * This test is intentionally environment-gated. When live Supabase credentials
 * are available it seeds one disposable profile and representative clinical
 * rows, runs the same normalizer used by the API server, and proves that only
 * entitlement fields changed. It never exercises the migration against a
 * shared or production profile.
 *
 * Required env: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && SERVICE_KEY);
const RUN_TAG = `legacy_trial_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

async function createDisposableUser(): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email: `${RUN_TAG}@stepupapp.co`,
      password: `Pw_${RUN_TAG}!`,
      email_confirm: true,
      user_metadata: { full_name: `בדיקת מיגרציית ניסיון ${RUN_TAG}` },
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

const describeIf = hasEnv ? describe : describe.skip;

describeIf("legacy trial entitlement migration (live integration)", () => {
  it(
    "preserves children, sessions, documents, and billing history",
    async () => {
      const client = createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      let userId: string | undefined;
      let childId: string | undefined;
      let sessionId: string | undefined;
      let fileId: string | undefined;
      let billingId: string | undefined;

      try {
        userId = await createDisposableUser();

        const profileUpdate = await client
          .from("profiles")
          .update({
            email: `${RUN_TAG}@stepupapp.co`,
            full_name: `בדיקת מיגרציית ניסיון ${RUN_TAG}`,
            subscription_status: "trial",
            subscription_expires_at: "2099-01-01T00:00:00.000Z",
            payment_method: "bit",
            payment_status: "paid",
            payment_notes: `legacy fixture ${RUN_TAG}`,
          })
          .eq("id", userId);
        if (profileUpdate.error) throw profileUpdate.error;

        const childInsert = await client
          .from("children")
          .insert({
            therapist_id: userId,
            name: `ילד מיגרציה ${RUN_TAG}`,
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
            observations: `תצפית קלינית ${RUN_TAG}`,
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
            file_name: `מסמך-${RUN_TAG}.txt`,
            file_url: `https://example.invalid/${RUN_TAG}.txt`,
            file_type: "text/plain",
            storage_path: `${childId}/${RUN_TAG}.txt`,
            extracted_text: `תוכן מסמך קליני ${RUN_TAG}`,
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
            notes: `היסטוריית חיוב ${RUN_TAG}`,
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

        await expect(normalizeLegacyTrialProfiles(client)).resolves.toBe(1);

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