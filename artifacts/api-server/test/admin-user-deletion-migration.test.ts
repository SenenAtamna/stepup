import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("admin user deletion migration", () => {
  it("preserves system history while allowing referenced users to be deleted", () => {
    const migration = readFileSync(
      new URL(
        "../../../supabase/migrations/20260829150000_allow_admin_user_deletion.sql",
        import.meta.url,
      ),
      "utf8",
    );

    for (const table of ["audit_log", "billing_history", "price_quotes", "system_messages"]) {
      expect(migration).toContain(`public.${table}`);
      expect(migration).toContain("ON DELETE SET NULL");
    }
    expect(migration).toContain("ALTER COLUMN admin_id DROP NOT NULL");
  });

  it("allows Supabase Auth cascades to remove locked sessions without weakening client protection", () => {
    const migration = readFileSync(
      new URL(
        "../../../supabase/migrations/20260901100000_allow_auth_cascade_locked_sessions.sql",
        import.meta.url,
      ),
      "utf8",
    );

    expect(migration).toContain("auth.role() = 'service_role'");
    expect(migration).toContain("session_user = 'supabase_auth_admin'");
    expect(migration).toContain("locked sessions cannot be deleted");
  });
});