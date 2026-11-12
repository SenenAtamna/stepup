import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("persists isolated overrides with SQL authorization, atomic audit, defaults and data preservation", () => {
  // Disposable local PostgreSQL only. Never reads a connection URL or live credentials.
  const root = mkdtempSync(join(tmpdir(), "capability-sql-"));
  const data = join(root, "pg");
  const sql = (text: string) => execFileSync("psql",
    ["-h", root, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", text],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const a = "00000000-0000-0000-0000-000000000001";
  const b = "00000000-0000-0000-0000-000000000002";
  const admin = "00000000-0000-0000-0000-000000000003";
  const member = "00000000-0000-0000-0000-000000000004";
  const asUser = (id: string, text: string) => sql(`set role authenticated; set request.jwt.claim.sub = '${id}'; ${text}`);
  let started = false;
  try {
    execFileSync("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "--no-locale"], { stdio: "pipe" });
    execFileSync("pg_ctl", ["-D", data, "-l", join(root, "server.log"), "-o", `-k ${root} -c listen_addresses=''`, "-w", "start"], { stdio: "pipe" });
    started = true;
    sql(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      create table profiles (id uuid primary key, is_admin boolean);
      create table organizations (id uuid primary key);
      create table organization_memberships (user_id uuid, organization_id uuid, status text);
      grant select on profiles, organization_memberships to authenticated;
      insert into profiles values ('${admin}', true), ('${member}', false);
      insert into organizations values ('${a}'), ('${b}');
      insert into organization_memberships values ('${member}', '${a}', 'approved'), ('${member}', '${b}', 'approved');
      create table fixture_extra_data (organization_id uuid, body text);
      insert into fixture_extra_data values ('${a}', 'preserved');`);
    sql(readFileSync(new URL("../../../supabase/migrations/20261112100000_organization_capabilities.sql", import.meta.url), "utf8"));
    sql("insert into organization_capability_registry(key) values ('fixture_extra')");
    expect(() => asUser(member, `select set_organization_capabilities('${a}', '{"fixture_extra":true}')`)).toThrow();
    expect(() => asUser(member, `insert into organization_capability_overrides values ('${a}', 'fixture_extra', true)`)).toThrow();
    expect(() => asUser(admin, `insert into organization_capability_overrides values ('${a}', 'fixture_extra', true)`)).toThrow();
    expect(() => asUser(admin, `select set_organization_capabilities('${a}', '{"unknown":true}')`)).toThrow();
    expect(() => asUser(admin, `select set_organization_capabilities('${a}', '{"fixture_extra":"true"}')`)).toThrow();
    asUser(admin, `select set_organization_capabilities('${a}', '{"fixture_extra":true}')`);
    expect(sql(`select enabled from organization_capability_overrides where organization_id='${a}'`)).toBe("t");
    expect(sql(`select count(*) from organization_capability_overrides where organization_id='${b}'`)).toBe("0");
    expect(sql("select default_enabled from organization_capability_registry")).toBe("f");
    expect(sql("select old_enabled||':'||new_enabled from organization_capability_audit")).toBe("false:true");
    expect(() => asUser(admin, `select set_organization_capabilities('${a}', '{"fixture_extra":false,"zz_unknown":true}')`)).toThrow();
    expect(sql(`select enabled from organization_capability_overrides where organization_id='${a}'`)).toBe("t");
    asUser(admin, `select set_organization_capabilities('${a}', '{"fixture_extra":true}')`);
    expect(sql("select count(*) from organization_capability_audit")).toBe("1");
    asUser(admin, `select set_organization_capabilities('${a}', '{"fixture_extra":false}')`);
    expect(sql("select count(*) from organization_capability_audit where administrator_id is not null and changed_at is not null")).toBe("2");
    expect(sql("select body from fixture_extra_data")).toBe("preserved");
    expect(asUser(member, "select count(*) from organization_capability_audit").split("\n").at(-1)).toBe("0");
    sql(`delete from organization_memberships where organization_id='${a}'`);
    expect(asUser(member, `select count(*) from organization_capability_overrides where organization_id='${a}'`).split("\n").at(-1)).toBe("0");
    expect(() => asUser(admin, "delete from organization_capability_audit")).toThrow();
    sql(`delete from organizations where id='${a}'`);
    expect(sql("select count(*) from organization_capability_audit")).toBe("2");
  } finally {
    if (started) execFileSync("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"], { stdio: "pipe" });
    rmSync(root, { recursive: true, force: true });
  }
});
