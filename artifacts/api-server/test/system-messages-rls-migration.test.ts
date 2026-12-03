import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261205100000_system_message_therapist_access.sql",
    import.meta.url,
  ),
  "utf8",
);

describe("system message access migration", () => {
  it("replaces permissive policies and enables RLS on both message tables", () => {
    expect(migration).toContain("FROM pg_policies");
    expect(migration).toContain("'system_messages', 'message_reads'");
    expect(migration).toContain("ALTER TABLE public.system_messages ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain("ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain("REVOKE ALL ON TABLE public.system_messages FROM PUBLIC, anon, authenticated");
    expect(migration).toContain("REVOKE ALL ON TABLE public.message_reads FROM PUBLIC, anon, authenticated");
  });

  it("limits message reads to all or an approved matching organization", () => {
    expect(migration).toContain("p_target_type = 'all'");
    expect(migration).toContain("p_target_type = 'organization_id'");
    expect(migration).toContain("p_target_type IN ('clinic', 'school')");
    expect(migration).toContain("membership.status = 'approved'");
    expect(migration).toContain("organization.type = p_target_type");
  });

  it("allows system-message creation only to an authenticated administrator", () => {
    expect(migration).toContain("CREATE POLICY system_messages_insert_for_admins");
    expect(migration).toContain("public.system_message_is_admin()");
    expect(migration).toContain("AND admin_id = auth.uid()");
    expect(migration).toContain("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.system_messages TO authenticated");
  });

  it("scopes read receipts to the owner and a message that owner may read", () => {
    expect(migration).toContain("CREATE POLICY message_reads_select_for_owner_or_admin");
    expect(migration).toContain("CREATE POLICY message_reads_insert_for_owner");
    expect(migration).toContain("user_id = auth.uid()");
    expect(migration).toContain("public.system_message_recipient_can_read");
    expect(migration).toContain("GRANT SELECT, INSERT ON TABLE public.message_reads TO authenticated");
    expect(migration).not.toContain("GRANT UPDATE ON TABLE public.message_reads TO authenticated");
  });

  it("enables realtime refreshes and requests a PostgREST schema reload", () => {
    expect(migration).toContain("ALTER PUBLICATION supabase_realtime ADD TABLE public.system_messages");
    expect(migration).toContain("ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reads");
    expect(migration.trim().endsWith("NOTIFY pgrst, 'reload schema';")).toBe(true);
  });
});
