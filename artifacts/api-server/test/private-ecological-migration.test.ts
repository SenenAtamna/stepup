import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const migrationUrl = new URL("../../../supabase/migrations/20261207130000_private_ecological_tala.sql", import.meta.url);

describe("private ecological migration safety invariants", () => {
  it("keeps private tables isolated and versions observations by author and profession", async () => {
    const sql = await readFile(migrationUrl, "utf8");
    expect(sql).toContain("CREATE TABLE public.private_ecological_contributions");
    expect(sql).toContain("UNIQUE (child_id, school_year, period, author_id, profession, version)");
    expect(sql).toContain("CREATE TABLE public.private_ecological_plans");
    expect(sql).not.toContain("organization_ecological_");
    expect(sql).toMatch(/REVOKE ALL ON public\.private_ecological_access,[\s\S]*?FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/UPDATE public\.private_ecological_(contributions|plans)/);
    expect(sql).not.toMatch(/DELETE FROM public\.private_ecological_(contributions|plans)/);
  });

  it("restricts merged plans to the owner and currently authorized sources", async () => {
    const sql = await readFile(migrationUrl, "utf8");
    expect(sql).toContain("ELSIF p_action = 'plan' AND NOT v_is_owner THEN");
    expect(sql).toContain("AND (v_is_owner OR plan.status = 'final')");
    expect(sql).toContain("WHERE active_access.child_id = p_child");
    expect(sql).toContain("active_access.status = 'accepted'");
    expect(sql).toContain("active_access.role = 'contributor'");
    expect(sql).toContain("jsonb_set(p_payload->'content', '{sources}', v_sources, true)");
    expect(sql).toContain("version + 1");
  });

  it("revokes access immediately and binds a code to the exact private child workspace", async () => {
    const sql = await readFile(migrationUrl, "utf8");
    expect(sql).toContain("SET status = 'revoked', revoked_at = now()");
    expect(sql).toContain("active_access.status = 'accepted'");
    expect(sql).toContain("v_code.resource_id <> v_child");
    expect(sql).toContain("p_resource_id <> p_child_id");
    expect(sql).toContain("organization_id IS NULL");
    expect(sql).toContain("never grants access to the child profile");
  });

  it("maps the supported staff labels to the canonical questionnaire professions", async () => {
    const sql = await readFile(migrationUrl, "utf8");
    expect(sql).toContain("speech[_ -]language");
    expect(sql).toContain("occupational[_ -]therap");
    expect(sql).toContain("physical[_ -]therap");
    expect(sql).toContain("class_teacher");
    expect(sql).toContain("behavior(al)?[_ -]analyst");
    expect(sql).toContain("emotional[_ -]therap");
    expect(sql).toContain("'kindergarten_teacher'");
  });
});
