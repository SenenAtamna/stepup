import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const managementOrigin = "https://api.supabase.com";

function sqlLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

export function projectRefFromUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Supabase URL must be a valid URL");
  }

  const match = url.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  if (!match) {
    throw new Error(
      "Supabase URL must identify a hosted Supabase project (*.supabase.co)",
    );
  }
  return match[1];
}

export function assertDesignatedTestProject(supabaseUrl, designatedRef) {
  if (!designatedRef) {
    throw new Error("SUPABASE_TEST_PROJECT_REF is required");
  }
  const urlRef = projectRefFromUrl(supabaseUrl);
  if (urlRef !== designatedRef) {
    throw new Error(
      "SUPABASE_TEST_URL does not match the designated test Supabase project",
    );
  }
  return urlRef;
}

export function assertIsolatedTestProject(
  testSupabaseUrl,
  applicationSupabaseUrl,
  designatedRef,
) {
  const testRef = assertDesignatedTestProject(testSupabaseUrl, designatedRef);
  const applicationRef = projectRefFromUrl(applicationSupabaseUrl);
  if (testRef === applicationRef) {
    throw new Error(
      "Refusing database test: the designated test Supabase project is the same as the StepUp application project",
    );
  }
  return testRef;
}

export function migrationIdentity(filename, sql) {
  const match = filename.match(/^(\d{8,14})_([a-z0-9_]+)\.sql$/i);
  if (!match) {
    throw new Error(
      `Migration ${filename} must use <timestamp>_<name>.sql naming`,
    );
  }
  return {
    filename,
    version: match[1],
    checksum: createHash("sha256").update(sql).digest("hex"),
  };
}

export function rowsFromManagementResponse(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.result)) return payload.result;
  return [];
}

export function uniquelyTrackedCliVersions(migrations, cliVersions) {
  const counts = new Map();
  for (const migration of migrations) {
    counts.set(migration.version, (counts.get(migration.version) ?? 0) + 1);
  }
  return new Set(
    [...cliVersions].filter((version) => counts.get(version) === 1),
  );
}

export async function applyWithClaim({ claim, wait, apply }) {
  if (!(await claim())) {
    await wait();
    return false;
  }
  await apply();
  return true;
}

export function schemaProbeName(migrations) {
  const digest = createHash("sha256")
    .update(
      migrations
        .map(({ filename, checksum }) => `${filename}:${checksum}`)
        .join("\n"),
    )
    .digest("hex")
    .slice(0, 24);
  return `replit_schema_probe_${digest}`;
}

export function shouldRefreshSchemaCache({
  migrationsChanged,
  probeMissing,
  forceRefresh,
}) {
  return Boolean(migrationsChanged || probeMissing || forceRefresh);
}

export function staleClaimRecoverySql(filename) {
  return `DELETE FROM supabase_migrations.replit_schema_migrations
   WHERE filename = ${sqlLiteral(filename)}
     AND status = 'applying'
     AND claimed_at < now() - interval '10 minutes'
   RETURNING filename;`;
}

async function queryDatabase(projectRef, accessToken, query, label) {
  const response = await fetch(
    `${managementOrigin}/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query }),
    },
  );

  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json();
      const message =
        typeof payload?.message === "string"
          ? payload.message
          : typeof payload?.error === "string"
            ? payload.error
            : "";
      if (message) detail = `: ${message.slice(0, 300)}`;
    } catch {
      // Keep failures useful without ever echoing request headers or SQL.
    }
    throw new Error(
      `${label} failed (Supabase Management API ${response.status})${detail}`,
    );
  }
  if (response.status === 204) return [];
  return rowsFromManagementResponse(await response.json());
}

async function waitForMigration(projectRef, accessToken, filename, checksum) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const rows = await queryDatabase(
      projectRef,
      accessToken,
      `SELECT checksum, status
       FROM supabase_migrations.replit_schema_migrations
       WHERE filename = ${sqlLiteral(filename)};`,
      `Waiting for ${filename}`,
    );
    const row = rows[0];
    if (!row) {
      throw new Error(
        `Concurrent migration ${filename} failed or released its claim`,
      );
    }
    if (row.checksum !== checksum) {
      throw new Error(
        `Concurrent migration ${filename} has a different checksum`,
      );
    }
    if (row.status === "applied") return true;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`Timed out waiting for concurrent migration ${filename}`);
}

async function loadMigrations() {
  const filenames = (await readdir(migrationsDir))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  return Promise.all(
    filenames.map(async (filename) => {
      const sql = await readFile(path.join(migrationsDir, filename), "utf8");
      return { ...migrationIdentity(filename, sql), sql };
    }),
  );
}

async function main() {
  const repairIndex = process.argv.indexOf("--repair");
  const repairFilename =
    repairIndex === -1 ? null : (process.argv[repairIndex + 1] ?? null);
  const recoverIndex = process.argv.indexOf("--recover-stale");
  const recoverFilename =
    recoverIndex === -1 ? null : (process.argv[recoverIndex + 1] ?? null);
  const forceSchemaRefresh = process.argv.includes("--refresh-schema-cache");
  if (repairIndex !== -1 && !repairFilename) {
    throw new Error("--repair requires one exact migration filename");
  }
  if (recoverIndex !== -1 && !recoverFilename) {
    throw new Error("--recover-stale requires one exact migration filename");
  }
  if (repairFilename && recoverFilename) {
    throw new Error("--repair and --recover-stale cannot be combined");
  }
  if (forceSchemaRefresh && (repairFilename || recoverFilename)) {
    throw new Error(
      "--refresh-schema-cache cannot be combined with migration repair or recovery",
    );
  }

  const accessToken = process.env.SUPABASE_ACCESS_TOKEN;
  const supabaseUrl = process.env.SUPABASE_TEST_URL;
  const applicationSupabaseUrl =
    process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL;
  const designatedRef = process.env.SUPABASE_TEST_PROJECT_REF;
  const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY;
  if (
    !accessToken ||
    !supabaseUrl ||
    !applicationSupabaseUrl ||
    !designatedRef ||
    !serviceRoleKey
  ) {
    throw new Error(
      "Test schema sync requires SUPABASE_ACCESS_TOKEN, SUPABASE_TEST_URL, SUPABASE_TEST_SERVICE_ROLE_KEY, SUPABASE_PRODUCTION_URL (or VITE_SUPABASE_URL), and SUPABASE_TEST_PROJECT_REF",
    );
  }

  const projectRef = assertIsolatedTestProject(
    supabaseUrl,
    applicationSupabaseUrl,
    designatedRef,
  );
  const migrations = await loadMigrations();
  console.log(
    `[test-schema] Synchronizing ${migrations.length} repository migrations with the configured test Supabase project`,
  );

  const trackedRows = await queryDatabase(
    projectRef,
    accessToken,
    `
      CREATE SCHEMA IF NOT EXISTS supabase_migrations;
      CREATE TABLE IF NOT EXISTS supabase_migrations.replit_schema_migrations (
        filename text PRIMARY KEY,
        version text NOT NULL,
        checksum text NOT NULL,
        status text NOT NULL DEFAULT 'applied',
        claimed_at timestamptz,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE supabase_migrations.replit_schema_migrations
        ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'applied';
      ALTER TABLE supabase_migrations.replit_schema_migrations
        ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
      SELECT filename, version, checksum, status, claimed_at
      FROM supabase_migrations.replit_schema_migrations;
    `,
    "Reading migration history",
  );

  const cliHistoryTable = await queryDatabase(
    projectRef,
    accessToken,
    `SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'supabase_migrations'
        AND table_name = 'schema_migrations'
    ) AS present;`,
    "Checking Supabase migration history",
  );
  const cliRows = cliHistoryTable[0]?.present
    ? await queryDatabase(
        projectRef,
        accessToken,
        "SELECT version FROM supabase_migrations.schema_migrations;",
        "Reading Supabase migration history",
      )
    : [];

  const tracked = new Map(
    trackedRows.map((row) => [
      row.filename,
      { checksum: row.checksum, status: row.status },
    ]),
  );
  const cliVersions = uniquelyTrackedCliVersions(
    migrations,
    new Set(cliRows.map((row) => String(row.version))),
  );
  if (
    repairFilename &&
    !migrations.some((migration) => migration.filename === repairFilename)
  ) {
    throw new Error(`Cannot repair unknown migration ${repairFilename}`);
  }
  if (
    recoverFilename &&
    !migrations.some((migration) => migration.filename === recoverFilename)
  ) {
    throw new Error(`Cannot recover unknown migration ${recoverFilename}`);
  }
  let applied = 0;
  let schemaChanged = false;
  if (recoverFilename) {
    const recovered = await queryDatabase(
      projectRef,
      accessToken,
      staleClaimRecoverySql(recoverFilename),
      `Recovering ${recoverFilename}`,
    );
    if (recovered.length === 0) {
      throw new Error(
        `${recoverFilename} has no applying claim older than 10 minutes`,
      );
    }
    tracked.delete(recoverFilename);
    schemaChanged = true;
    console.log(`[test-schema] released stale claim ${recoverFilename}`);
  }

  for (const migration of migrations) {
    const recorded = tracked.get(migration.filename);
    if (recorded?.checksum && recorded.checksum !== migration.checksum) {
      throw new Error(
        `Applied migration ${migration.filename} has changed; add a new migration instead`,
      );
    }
    if (recorded?.status === "applied") {
      console.log(`[test-schema] already applied ${migration.filename}`);
      continue;
    }
    if (recorded?.status === "applying") {
      await waitForMigration(
        projectRef,
        accessToken,
        migration.filename,
        migration.checksum,
      );
      schemaChanged = true;
      console.log(
        `[test-schema] concurrent apply completed ${migration.filename}`,
      );
      continue;
    }
    if (
      cliVersions.has(migration.version) ||
      migration.filename === repairFilename
    ) {
      await queryDatabase(
        projectRef,
        accessToken,
        `INSERT INTO supabase_migrations.replit_schema_migrations
          (filename, version, checksum, status)
         VALUES (
          ${sqlLiteral(migration.filename)},
          ${sqlLiteral(migration.version)},
          ${sqlLiteral(migration.checksum)},
          'applied'
         )
         ON CONFLICT (filename) DO NOTHING;`,
        `Recording ${migration.filename}`,
      );
      schemaChanged = true;
      console.log(
        `[test-schema] adopted existing migration ${migration.filename}`,
      );
      continue;
    }

    const didApply = await applyWithClaim({
      claim: async () => {
        const rows = await queryDatabase(
          projectRef,
          accessToken,
          `INSERT INTO supabase_migrations.replit_schema_migrations
            (filename, version, checksum, status, claimed_at)
           VALUES (
            ${sqlLiteral(migration.filename)},
            ${sqlLiteral(migration.version)},
            ${sqlLiteral(migration.checksum)},
            'applying',
            now()
           )
           ON CONFLICT (filename) DO NOTHING
           RETURNING filename;`,
          `Claiming ${migration.filename}`,
        );
        return rows.length > 0;
      },
      wait: () =>
        waitForMigration(
          projectRef,
          accessToken,
          migration.filename,
          migration.checksum,
        ),
      apply: async () => {
        try {
          await queryDatabase(
            projectRef,
            accessToken,
            `BEGIN;
${migration.sql}
UPDATE supabase_migrations.replit_schema_migrations
SET status = 'applied', applied_at = now()
WHERE filename = ${sqlLiteral(migration.filename)}
  AND checksum = ${sqlLiteral(migration.checksum)}
  AND status = 'applying';
COMMIT;`,
            `Applying ${migration.filename}`,
          );
        } catch (error) {
          await queryDatabase(
            projectRef,
            accessToken,
            `DELETE FROM supabase_migrations.replit_schema_migrations
             WHERE filename = ${sqlLiteral(migration.filename)}
               AND checksum = ${sqlLiteral(migration.checksum)}
               AND status = 'applying';`,
            `Releasing ${migration.filename}`,
          ).catch(() => undefined);
          throw error;
        }
      },
    });
    if (!didApply) {
      console.log(
        `[test-schema] concurrent apply completed ${migration.filename}`,
      );
      continue;
    }
    applied += 1;
    schemaChanged = true;
    console.log(`[test-schema] applied ${migration.filename}`);
  }

  const probeUrl = `${supabaseUrl}/rest/v1/rpc/${schemaProbeName(migrations)}`;
  const refreshSchemaCache = ({ reloadConfig = false } = {}) => queryDatabase(
    projectRef,
    accessToken,
    `CREATE OR REPLACE FUNCTION public.${schemaProbeName(migrations)}()
     RETURNS boolean
     LANGUAGE sql
     SECURITY DEFINER
     SET search_path = public, pg_temp
     AS $$ SELECT true $$;
     REVOKE ALL ON FUNCTION public.${schemaProbeName(migrations)}()
       FROM PUBLIC, anon, authenticated;
     GRANT EXECUTE ON FUNCTION public.${schemaProbeName(migrations)}()
       TO service_role;
      ${reloadConfig ? "NOTIFY pgrst, 'reload config';" : ""}
     NOTIFY pgrst, 'reload schema';`,
    "Refreshing PostgREST schema cache",
  );
  const waitForProbe = async ({ allowMissing = false } = {}) => {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      let response;
      try {
        response = await fetch(probeUrl, {
          method: "POST",
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: "{}",
          signal: AbortSignal.timeout(5_000),
        });
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      if (response.ok) return "ready";
      if (allowMissing && response.status === 404) {
        const payload = await response.json().catch(() => null);
        if (payload?.code === "PGRST202") return "missing";
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return "timeout";
  };

  let cacheStatus;
  let cacheRefreshed = false;
  if (shouldRefreshSchemaCache({
    migrationsChanged: schemaChanged,
    probeMissing: false,
    forceRefresh: forceSchemaRefresh,
  })) {
    await refreshSchemaCache({ reloadConfig: forceSchemaRefresh });
    cacheRefreshed = true;
    cacheStatus = await waitForProbe();
  } else {
    cacheStatus = await waitForProbe({ allowMissing: true });
    if (shouldRefreshSchemaCache({
      migrationsChanged: false,
      probeMissing: cacheStatus === "missing",
    })) {
      await refreshSchemaCache();
      cacheRefreshed = true;
      cacheStatus = await waitForProbe();
    }
  }
  if (cacheStatus !== "ready") {
    throw new Error(
      "PostgREST did not expose the current schema before timeout",
    );
  }
  if (cacheRefreshed) {
    console.log(
      `[test-schema] Complete (${applied} applied); PostgREST schema cache is ready`,
    );
  } else {
    console.log(
      `[test-schema] Complete (${applied} applied); existing PostgREST schema cache is ready`,
    );
  }
  const { provisionTestServices } = await import("./provision-test-services.mjs");
  await provisionTestServices();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[test-schema] ${error.message}`);
    process.exitCode = 1;
  });
}
