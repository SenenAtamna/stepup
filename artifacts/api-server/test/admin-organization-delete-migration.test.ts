import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261017090000_admin_delete_organization_atomically.sql",
    import.meta.url,
  ),
  "utf8",
);

describe("atomic admin organization deletion migration", () => {
  it("deletes dependent clinic data in FK order before clinic audit rows and the parent", () => {
    const order = [
      "school_clinic_document_deliveries",
      "school_clinic_reports",
      "school_clinic_parent_conversations",
      "school_clinic_child_profiles",
      "school_clinic_child_assignments",
      "school_clinic_goals",
      "school_clinic_sessions",
      "school_clinic_notes",
      "school_clinic_observations",
      "school_clinic_ieps",
      "school_clinic_children",
      "school_clinic_audit_log",
      "public.organizations",
    ].map((table) =>
      migration.indexOf(
        table === "public.organizations"
          ? "DELETE FROM public.organizations"
          : `DELETE FROM public.${table}`,
      ),
    );

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("preserves approved fallback memberships and explicitly attributes the public audit to the admin", () => {
    expect(migration).toContain("membership.status = 'approved'");
    expect(migration).toContain("membership.organization_id <> p_organization_id");
    expect(migration).toContain("ORDER BY membership.user_id, membership.created_at ASC");
    expect(migration).toContain("SET organization_id = fallback.organization_id");
    expect(migration).toContain("INSERT INTO public.audit_log");
    expect(migration).toContain("p_admin_id");
    expect(migration).toContain("'force_delete_organization'");
  });

  it("limits the database function to the service role and permits child-row deletion", () => {
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.admin_delete_organization(UUID, UUID)");
    expect(migration).toContain("TO service_role");
    expect(migration).toContain("IF TG_OP = 'DELETE' THEN");
    expect(migration).toContain("RETURN OLD;");
    expect(migration).not.toMatch(/auth\.admin\.deleteUser|DELETE FROM auth\.users/i);
  });
});
