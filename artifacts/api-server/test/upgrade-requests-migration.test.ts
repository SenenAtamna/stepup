import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("multi-patient upgrade request migration", () => {
  it("creates the request queue with therapist-scoped RLS and server access", () => {
    const migration = readFileSync(
      new URL(
        "../../../supabase/migrations/20260912130000_multi_patient_upgrade_requests.sql",
        import.meta.url,
      ),
      "utf8",
    );

    expect(migration).toContain(
      "CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_requests",
    );
    expect(migration).toContain(
      "one_pending_multi_patient_request_per_therapist",
    );
    expect(migration).toContain(
      'CREATE POLICY "multi_patient_requests_select_policy"',
    );
    expect(migration).toContain(
      'CREATE POLICY "multi_patient_requests_insert_policy"',
    );
    expect(migration).toContain(
      "GRANT SELECT, INSERT, UPDATE ON TABLE public.multi_patient_upgrade_requests TO service_role",
    );
  });

  it("keeps admin decisions atomic and auditable", () => {
    const migration = readFileSync(
      new URL(
        "../../../supabase/migrations/20260912130000_multi_patient_upgrade_requests.sql",
        import.meta.url,
      ),
      "utf8",
    );

    expect(migration).toContain(
      "CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_request_decision_history",
    );
    expect(migration).toContain(
      "CREATE OR REPLACE FUNCTION public.admin_update_multi_patient_upgrade_request",
    );
    expect(migration).toContain("FOR UPDATE");
    expect(migration).toContain(
      "GRANT EXECUTE",
    );
  });
});