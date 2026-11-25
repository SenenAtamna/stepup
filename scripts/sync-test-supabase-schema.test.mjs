import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyWithClaim,
  assertDesignatedTestProject,
  assertIsolatedTestProject,
  migrationIdentity,
  projectRefFromUrl,
  rowsFromManagementResponse,
  shouldRefreshSchemaCache,
  schemaProbeName,
  staleClaimRecoverySql,
  uniquelyTrackedCliVersions,
} from "./sync-test-supabase-schema.mjs";

describe("test Supabase schema synchronization", () => {
  it("derives the management project reference only from hosted Supabase URLs", () => {
    assert.equal(
      projectRefFromUrl("https://project-ref.supabase.co"),
      "project-ref",
    );
    assert.throws(
      () => projectRefFromUrl("https://example.com"),
      /hosted Supabase project/,
    );
  });

  it("refuses to synchronize a project other than the designated test project", () => {
    assert.equal(
      assertDesignatedTestProject("https://test-ref.supabase.co", "test-ref"),
      "test-ref",
    );
    assert.throws(
      () =>
        assertDesignatedTestProject(
          "https://production-ref.supabase.co",
          "test-ref",
        ),
      /does not match/,
    );
  });

  it("refuses to synchronize the StepUp application project as the test project", () => {
    assert.equal(
      assertIsolatedTestProject(
        "https://test-ref.supabase.co",
        "https://production-ref.supabase.co",
        "test-ref",
      ),
      "test-ref",
    );
    assert.throws(
      () =>
        assertIsolatedTestProject(
          "https://production-ref.supabase.co",
          "https://production-ref.supabase.co",
          "production-ref",
        ),
      /same as the StepUp application project/,
    );
  });

  it("uses stable migration identities and rejects ambiguous filenames", () => {
    const first = migrationIdentity("20260912120000_support.sql", "SELECT 1;");
    const second = migrationIdentity("20260912120000_support.sql", "SELECT 2;");
    assert.equal(first.version, "20260912120000");
    assert.notEqual(first.checksum, second.checksum);
    assert.throws(
      () => migrationIdentity("support.sql", "SELECT 1;"),
      /<timestamp>_<name>\.sql/,
    );
  });

  it("accepts both management response shapes", () => {
    assert.equal(
      rowsFromManagementResponse([{ filename: "one.sql" }]).length,
      1,
    );
    assert.equal(
      rowsFromManagementResponse({ result: [{ filename: "one.sql" }] }).length,
      1,
    );
  });

  it("does not infer ambiguous date-only migrations from CLI history", () => {
    const migrations = [
      { version: "20260822" },
      { version: "20260822" },
      { version: "20260912120000" },
    ];
    assert.deepEqual(
      [
        ...uniquelyTrackedCliVersions(
          migrations,
          new Set(["20260822", "20260912120000"]),
        ),
      ],
      ["20260912120000"],
    );
  });

  it("allows only one concurrent synchronizer to apply a migration", async () => {
    let claimed = false;
    let applyCount = 0;
    let releaseWaiter;
    const applied = new Promise((resolve) => {
      releaseWaiter = resolve;
    });
    const run = () =>
      applyWithClaim({
        claim: async () => {
          if (claimed) return false;
          claimed = true;
          return true;
        },
        wait: () => applied,
        apply: async () => {
          applyCount += 1;
          releaseWaiter();
        },
      });

    assert.deepEqual(await Promise.all([run(), run()]), [true, false]);
    assert.equal(applyCount, 1);
  });

  it("fails a claim loser when the owner does not complete the migration", async () => {
    await assert.rejects(
      applyWithClaim({
        claim: async () => false,
        wait: async () => {
          throw new Error("owner released claim");
        },
        apply: async () => {
          throw new Error("must not apply");
        },
      }),
      /owner released claim/,
    );
  });

  it("uses a stable checksum-specific PostgREST probe name", () => {
    const first = schemaProbeName([
      { filename: "20260913_example.sql", checksum: "one" },
    ]);
    const second = schemaProbeName([
      { filename: "20260913_example.sql", checksum: "two" },
    ]);
    assert.match(first, /^replit_schema_probe_[a-f0-9]{24}$/);
    assert.notEqual(first, second);
  });

  it("refreshes the PostgREST schema cache only after changes or a missing probe", () => {
    assert.equal(
      shouldRefreshSchemaCache({
        migrationsChanged: false,
        probeMissing: false,
      }),
      false,
    );
    assert.equal(
      shouldRefreshSchemaCache({
        migrationsChanged: true,
        probeMissing: false,
      }),
      true,
    );
    assert.equal(
      shouldRefreshSchemaCache({
        migrationsChanged: false,
        probeMissing: true,
      }),
      true,
    );
    assert.equal(
      shouldRefreshSchemaCache({
        migrationsChanged: false,
        probeMissing: false,
        forceRefresh: true,
      }),
      true,
    );
  });

  it("recovers only old applying claims without marking them applied", () => {
    const sql = staleClaimRecoverySql("20260913_example.sql");
    assert.match(sql, /status = 'applying'/);
    assert.match(sql, /interval '10 minutes'/);
    assert.doesNotMatch(sql, /UPDATE|status = 'applied'/);
  });
});
