import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("backfills managed classes without changing legacy labels and enforces SQL-level access and sync", () => {
  // Disposable local PostgreSQL only. This test never reads a database URL or live credentials.
  const root = mkdtempSync(join(tmpdir(), "organization-classes-"));
  const data = join(root, "pg");
  const sql = (text: string) => execFileSync("psql",
    ["-h", root, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", text],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").at(-1) ?? "";
  const orgA = "00000000-0000-0000-0000-000000000001";
  const orgB = "00000000-0000-0000-0000-000000000002";
  const childA = "00000000-0000-0000-0000-000000000011";
  const childA2 = "00000000-0000-0000-0000-000000000012";
  const childB = "00000000-0000-0000-0000-000000000013";
  const manager = "00000000-0000-0000-0000-000000000021";
  const therapist = "00000000-0000-0000-0000-000000000022";
  let started = false;

  try {
    execFileSync("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "--no-locale"], { stdio: "pipe" });
    execFileSync("pg_ctl", ["-D", data, "-l", join(root, "server.log"), "-o", `-k ${root} -c listen_addresses=''`, "-w", "start"], { stdio: "pipe" });
    started = true;
    sql(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create table public.organizations (
        id uuid primary key,
        clinic_deletion_in_progress boolean not null default false
      );
      create table public.organization_memberships (
        user_id uuid not null,
        organization_id uuid not null,
        status text not null,
        organization_role text not null
      );
      create table public.school_clinic_children (
        id uuid primary key,
        organization_id uuid not null references public.organizations(id) on delete cascade,
        class_name text not null,
        updated_at timestamptz not null default now()
      );
      create table public.school_clinic_audit_log (
        organization_id uuid not null,
        actor_id uuid,
        action text not null,
        entity_type text not null,
        entity_id uuid not null,
        before_data jsonb,
        after_data jsonb
      );
      insert into public.organizations (id) values ('${orgA}'), ('${orgB}');
      insert into public.organization_memberships values
        ('${manager}', '${orgA}', 'approved', 'manager'),
        ('${therapist}', '${orgA}', 'approved', 'therapist');
      insert into public.school_clinic_children (id, organization_id, class_name) values
        ('${childA}', '${orgA}', '  ג׳1  '),
        ('${childA2}', '${orgA}', 'ג׳1'),
        ('${childB}', '${orgB}', 'ג׳1');`);

    sql(readFileSync(new URL("../../../supabase/migrations/20261202100000_managed_organization_classes.sql", import.meta.url), "utf8"));

    const orgAClassId = sql(`select class_id::text from public.school_clinic_children where id='${childA}'`);
    expect(orgAClassId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(sql(`select class_id::text from public.school_clinic_children where id='${childA2}'`)).toBe(orgAClassId);
    expect(sql(`select (class_name = '  ג׳1  ')::text
      from public.school_clinic_children where id='${childA}'`)).toBe("true");
    expect(sql(`select name from public.organization_classes where id='${orgAClassId}'`)).toBe("ג׳1");
    expect(sql(`select count(*) from public.organization_classes where normalized_name='ג׳1'`)).toBe("2");
    expect(sql(`select count(distinct organization_id) from public.organization_classes where normalized_name='ג׳1'`)).toBe("2");

    expect(sql("select relrowsecurity from pg_class where oid='public.organization_classes'::regclass")).toBe("t");
    expect(sql("select has_table_privilege('authenticated', 'public.organization_classes', 'SELECT')")).toBe("f");
    expect(sql("select has_table_privilege('anon', 'public.organization_classes', 'SELECT')")).toBe("f");
    expect(sql(`select has_function_privilege('authenticated',
      'public.save_organization_class(uuid,uuid,uuid,text,text,text,boolean)', 'EXECUTE')`)).toBe("f");
    expect(sql(`select has_function_privilege('service_role',
      'public.save_organization_class(uuid,uuid,uuid,text,text,text,boolean)', 'EXECUTE')`)).toBe("t");

    expect(() => sql(`set role service_role;
      select (public.save_organization_class(
        '${orgA}', '${therapist}', null, 'קבוצה חדשה', 'group', null, true
      )).id;`)).toThrow();
    expect(() => sql(`set role service_role;
      select (public.save_organization_class(
        '${orgB}', '${manager}', null, 'קבוצה זרה', 'group', null, true
      )).id;`)).toThrow();

    const renamedClassId = sql(`set role service_role;
      select (public.save_organization_class(
        '${orgA}', '${manager}', '${orgAClassId}', 'גן חדש', 'class', '2026-2027', true
      )).id::text;`);
    expect(renamedClassId).toBe(orgAClassId);
    expect(sql(`select class_name from public.school_clinic_children where id='${childA}'`)).toBe("גן חדש");
    expect(sql(`select class_name from public.school_clinic_children where id='${childA2}'`)).toBe("גן חדש");
    expect(sql(`select count(*) from public.school_clinic_children where class_id='${orgAClassId}'`)).toBe("2");

    sql(`set role service_role;
      select (public.save_organization_class(
        '${orgA}', '${manager}', '${orgAClassId}', 'גן חדש', 'class', '2026-2027', false
      )).id;`);
    const replacementId = sql(`set role service_role;
      select (public.save_organization_class(
        '${orgA}', '${manager}', null, 'גן חדש', 'class', '2026-2027', true
      )).id::text;`);
    expect(replacementId).not.toBe(orgAClassId);
    expect(() => sql(`set role service_role;
      select (public.save_organization_class(
        '${orgA}', '${manager}', '${orgAClassId}', 'גן חדש', 'class', '2026-2027', true
      )).id;`)).toThrow();
    expect(sql("select count(*) from public.school_clinic_audit_log where entity_type='organization_class'")).toBe("3");
  } finally {
    if (started) execFileSync("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"], { stdio: "pipe" });
    rmSync(root, { recursive: true, force: true });
  }
});
