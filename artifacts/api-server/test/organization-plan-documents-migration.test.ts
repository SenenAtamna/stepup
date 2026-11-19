import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("keeps organization plan documents isolated, version-checked, and unavailable to direct client reads", () => {
  const root = mkdtempSync(join(tmpdir(), "organization-plan-documents-"));
  const data = join(root, "pg");
  const sql = (text: string) => execFileSync("psql",
    ["-h", root, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", text],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").at(-1) ?? "";
  const orgA = "00000000-0000-0000-0000-000000000001";
  const orgB = "00000000-0000-0000-0000-000000000002";
  const childA = "00000000-0000-0000-0000-000000000011";
  const childB = "00000000-0000-0000-0000-000000000012";
  const userA = "00000000-0000-0000-0000-000000000021";
  const userB = "00000000-0000-0000-0000-000000000022";
  let started = false;

  try {
    execFileSync("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "--no-locale"], { stdio: "pipe" });
    execFileSync("pg_ctl", ["-D", data, "-l", join(root, "server.log"), "-o", `-k ${root} -c listen_addresses=''`, "-w", "start"], { stdio: "pipe" });
    started = true;
    sql(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create table public.organizations (
        id uuid primary key,
        clinic_deletion_in_progress boolean not null default false
      );
      create table public.school_clinic_children (
        id uuid primary key,
        organization_id uuid not null references public.organizations(id) on delete cascade,
        updated_at timestamptz not null default now()
      );
      create table public.profiles (id uuid primary key references auth.users(id), is_admin boolean not null default false);
      create table public.organization_memberships (user_id uuid, organization_id uuid, status text, organization_role text);
      create table public.school_clinic_child_assignments (
        organization_id uuid, child_id uuid, therapist_id uuid, status text
      );
      create table public.organization_ecological_plans (
        id uuid, organization_id uuid, child_id uuid, school_year text
      );
      create table public.organization_ecological_contributions (
        id uuid, organization_id uuid, child_id uuid, school_year text
      );
      create table public.school_clinic_audit_log (
        organization_id uuid, actor_id uuid, action text, entity_type text, entity_id uuid,
        before_data jsonb, after_data jsonb
      );
      create function public.school_clinic_write_audit() returns trigger language plpgsql as $$
      begin
        insert into public.school_clinic_audit_log(organization_id, actor_id, action, entity_type, entity_id)
        values (coalesce(new.organization_id, old.organization_id), auth.uid(), lower(tg_op), tg_table_name, coalesce(new.id, old.id));
        if tg_op = 'DELETE' then return old; end if;
        return new;
      end; $$;
      insert into organizations values ('${orgA}'), ('${orgB}');
      insert into school_clinic_children values ('${childA}', '${orgA}'), ('${childB}', '${orgB}');
      insert into auth.users values ('${userA}'), ('${userB}');
      insert into profiles values ('${userA}', false), ('${userB}', false);
      insert into organization_memberships values
        ('${userA}', '${orgA}', 'approved', 'manager'), ('${userB}', '${orgA}', 'approved', 'therapist');`);

    sql(readFileSync(new URL("../../../supabase/migrations/20261113100000_organization_plan_documents.sql", import.meta.url), "utf8"));
    sql(readFileSync(new URL("../../../supabase/migrations/20261113130000_child_overarching_goals.sql", import.meta.url), "utf8"));
    sql(readFileSync(new URL("../../../supabase/migrations/20261113140000_organization_educational_settings.sql", import.meta.url), "utf8"));
    sql(readFileSync(new URL("../../../supabase/migrations/20261119100000_child_active_tracks_and_plan_archives.sql", import.meta.url), "utf8"));

    expect(sql(`select active_track from public.school_clinic_children where id='${childA}'`)).toBe("ecological_tala");

    expect(sql(`set role service_role;
      select cardinality((public.set_organization_educational_settings(
        '${orgA}', '${userA}', ARRAY['special_ed_kindergarten','mainstream_personal_eligibility']
      )).enabled_setting_types);`)).toBe("2");
    expect(sql(`set role service_role;
      select setting_type from public.set_school_clinic_child_educational_setting(
        '${orgA}', '${childA}', '2026-2027', 'special_ed_kindergarten', '${userA}'
      );`)).toBe("special_ed_kindergarten");
    sql(`insert into public.organization_ecological_plans(id, organization_id, child_id, school_year)
      values ('00000000-0000-0000-0000-000000000031', '${orgA}', '${childA}', '2026-2027');
      insert into public.organization_ecological_contributions(id, organization_id, child_id, school_year)
      values ('00000000-0000-0000-0000-000000000032', '${orgA}', '${childA}', '2026-2027');`);
    expect(() => sql(`set role service_role;
      select public.set_organization_educational_settings(
        '${orgA}', '${userB}', ARRAY['special_ed_kindergarten']
      );`)).toThrow();
    expect(() => sql(`set role service_role;
      select public.set_organization_educational_settings(
        '${orgA}', '${userA}', ARRAY['mainstream_personal_eligibility']
      );`)).toThrow();
    expect(sql(`set role service_role;
      select setting_type from public.set_school_clinic_child_educational_setting(
        '${orgA}', '${childA}', '2026-2027', 'mainstream_personal_eligibility', '${userA}'
      );`)).toBe("mainstream_personal_eligibility");
    expect(sql(`select count(*) from public.organization_ecological_plans
      where organization_id='${orgA}' and child_id='${childA}' and archived_at is not null`)).toBe("1");
    expect(sql(`select count(*) from public.organization_ecological_contributions
      where organization_id='${orgA}' and child_id='${childA}' and archived_at is not null`)).toBe("1");
    expect(sql(`select active_track from public.school_clinic_children where id='${childA}'`)).toBe("tachi");

    const save = (args: {
      organization: string; child: string; type: string; discipline: string | null;
      actor: string; expectedVersion: number; status?: string;
    }) => `set role service_role;
      select version from public.save_organization_plan_document(
        '${args.organization}', '${args.child}', '${args.type}', '2026-2027', 'beginning',
        ${args.discipline ? `'${args.discipline}'` : "null"}, '${args.actor}',
        '{"values":{"discipline_role":"קלינאי/ת תקשורת"}}'::jsonb,
        '${args.status ?? "draft"}', ${args.expectedVersion}
      );`;

    expect(sql(save({
      organization: orgA, child: childA, type: "individual_discipline_tala",
      discipline: "speech_language_therapy", actor: userA, expectedVersion: 0,
    }))).toBe("1");
    expect(sql(save({
      organization: orgA, child: childA, type: "individual_discipline_tala",
      discipline: "speech_language_therapy", actor: userA, expectedVersion: 1, status: "submitted",
    }))).toBe("2");
    expect(() => sql(save({
      organization: orgA, child: childA, type: "individual_discipline_tala",
      discipline: "speech_language_therapy", actor: userA, expectedVersion: 1,
    }))).toThrow();

    expect(sql(`set role service_role;
      select setting_type from public.set_school_clinic_child_educational_setting(
        '${orgA}', '${childA}', '2026-2027', 'special_ed_kindergarten', '${userA}'
      );`)).toBe("special_ed_kindergarten");
    expect(() => sql(save({
      organization: orgA, child: childA, type: "tachi_inclusion_plan",
      discipline: null, actor: userA, expectedVersion: 0,
    }))).toThrow();
    expect(sql(`set role service_role;
      select setting_type from public.set_school_clinic_child_educational_setting(
        '${orgA}', '${childA}', '2026-2027', 'mainstream_personal_eligibility', '${userA}'
      );`)).toBe("mainstream_personal_eligibility");

    expect(sql(save({
      organization: orgA, child: childA, type: "tachi_inclusion_plan",
      discipline: null, actor: userA, expectedVersion: 0, status: "submitted",
    }))).toBe("1");
    expect(() => sql(`set role service_role;
      select status from public.approve_organization_tachi_plan(
        '${orgA}', '${childA}', (select id from public.organization_plan_documents
          where organization_id='${orgA}' and child_id='${childA}' and document_type='tachi_inclusion_plan'), '${userB}'
      );`)).toThrow();
    expect(sql(`set role service_role;
      select status from public.approve_organization_tachi_plan(
        '${orgA}', '${childA}', (select id from public.organization_plan_documents
          where organization_id='${orgA}' and child_id='${childA}' and document_type='tachi_inclusion_plan'), '${userA}'
      );`)).toBe("approved");
    expect(() => sql(`set role service_role;
      insert into public.organization_ecological_plans(id, organization_id, child_id, school_year)
      values ('${orgA}', '${orgA}', '${childA}', '2026-2027');`)).toThrow();
    expect(sql(`set role service_role;
      select setting_type from public.set_school_clinic_child_educational_setting(
        '${orgA}', '${childA}', '2026-2027', 'special_ed_kindergarten', '${userA}'
      );`)).toBe("special_ed_kindergarten");
    expect(sql(`select active_track from public.school_clinic_children where id='${childA}'`)).toBe("ecological_tala");
    expect(sql(`select count(*) from public.organization_plan_documents
      where organization_id='${orgA}' and child_id='${childA}' and document_type='tachi_inclusion_plan'
        and archived_at is not null and status='approved'`)).toBe("1");
    expect(sql(`select count(*) from public.organization_plan_documents
      where organization_id='${orgA}' and child_id='${childA}' and document_type='individual_discipline_tala'
        and archived_at is null`)).toBe("1");
    expect(sql(`set role service_role;
      select jsonb_array_length(public.get_organization_child_track_archive('${orgA}', '${childA}', '${userA}') -> 'documents');`)).toBe("1");
    expect(sql(`set role service_role;
      select jsonb_array_length(public.get_organization_child_track_archive('${orgA}', '${childA}', '${userA}') -> 'ecologicalPlans');`)).toBe("1");
    expect(() => sql(`set role service_role;
      update public.organization_plan_documents set content='{"values":{"tampered":true}}'::jsonb
      where organization_id='${orgA}' and child_id='${childA}' and document_type='tachi_inclusion_plan';`)).toThrow();
    expect(() => sql(`set role service_role;
      update public.organization_ecological_plans set school_year='tampered'
      where organization_id='${orgA}' and child_id='${childA}';`)).toThrow();
    expect(sql(save({
      organization: orgA, child: childA, type: "child_overarching_goals",
      discipline: null, actor: userA, expectedVersion: 0,
    }))).toBe("1");
    expect(sql(save({
      organization: orgA, child: childA, type: "child_overarching_goals",
      discipline: null, actor: userA, expectedVersion: 1, status: "submitted",
    }))).toBe("2");
    expect(sql(save({
      organization: orgA, child: childA, type: "individual_discipline_tala",
      discipline: "speech_language_therapy", actor: userB, expectedVersion: 0,
    }))).toBe("1");
    expect(() => sql(save({
      organization: orgA, child: childB, type: "individual_discipline_tala",
      discipline: "speech_language_therapy", actor: userA, expectedVersion: 0,
    }))).toThrow();

    expect(sql(`select count(*) from public.organization_plan_documents
      where organization_id='${orgA}' and child_id='${childA}' and document_type='individual_discipline_tala'`)).toBe("2");
    expect(sql(`select count(*) from public.organization_plan_documents
      where organization_id='${orgB}'`)).toBe("0");
    expect(sql(`select count(*) from public.organization_plan_documents
      where organization_id='${orgA}' and child_id='${childA}' and document_type='child_overarching_goals'`)).toBe("1");
    expect(() => sql(`set role authenticated; select count(*) from public.organization_plan_documents`)).toThrow();
  } finally {
    if (started) execFileSync("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"], { stdio: "pipe" });
    rmSync(root, { recursive: true, force: true });
  }
});
