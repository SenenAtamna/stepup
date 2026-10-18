import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.VITE_SUPABASE_URL = "https://production-ref.supabase.co";
process.env.SUPABASE_PRODUCTION_URL = "https://production-ref.supabase.co";
process.env.SUPABASE_TEST_URL = "https://test-ref.supabase.co";
process.env.SUPABASE_TEST_PROJECT_REF = "test-ref";
process.env.SUPABASE_TEST_ANON_KEY = "test-anon-key";
process.env.SUPABASE_TEST_SERVICE_ROLE_KEY = "test-service-key";

const tables = [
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
  "organization_memberships",
  "join_requests",
  "profiles",
];

let cleanFixture;
let recoverInterruptedRuns;
let originalFetch;
let rowsByTable;
const deletedAuthUsers = [];

function matches(row, params) {
  return [...params.entries()].every(([field, value]) => {
    if (field === "select") return true;
    if (value.startsWith("eq.")) return String(row[field]) === value.slice(3);
    if (value.startsWith("ilike.")) {
      const pattern = decodeURIComponent(value.slice(6)).replaceAll("*", "");
      return String(row[field] ?? "")
        .toLowerCase()
        .includes(pattern.toLowerCase());
    }
    return true;
  });
}

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

before(async () => {
  originalFetch = globalThis.fetch;
  ({ cleanFixture, recoverInterruptedRuns } =
    await import("./organization-browser-smoke.mjs"));
});

after(() => {
  globalThis.fetch = originalFetch;
});

test("partial fixture teardown removes exact organizations and all related clinic rows", async () => {
  const runTag = "organization_browser_regression_498";
  const organizations = [
    { id: "org-created", name: `clinic ${runTag}` },
    { id: "org-created-second", name: `school ${runTag}` },
    { id: "org-unrelated", name: "unrelated organization" },
  ];
  rowsByTable = new Map([
    ["organizations", organizations],
    [
      "children",
      [
        { id: "private-child", name: `patient ${runTag}` },
        { id: "private-child-unrelated", name: "unrelated patient" },
      ],
    ],
    [
      "sessions",
      [
        {
          id: "private-session",
          child_id: "private-child",
          observations: `note ${runTag}`,
        },
        {
          id: "private-session-unrelated",
          child_id: "private-child-unrelated",
          observations: "unrelated",
        },
      ],
    ],
    [
      "profiles",
      [
        { id: "therapist-a", organization_id: "org-created" },
        { id: "therapist-b", organization_id: "org-created-second" },
        { id: "unrelated-therapist", organization_id: "org-unrelated" },
      ],
    ],
    ...tables
      .filter((table) => table !== "profiles")
      .map((table) => [
        table,
        ["org-created", "org-created-second", "org-unrelated"].map(
          (organization_id, index) => ({
            id: `${table}-${index}`,
            organization_id,
            child_id: `child-${index}`,
          }),
        ),
      ]),
  ]);
  deletedAuthUsers.length = 0;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname.includes("/auth/v1/admin/users/")) {
      deletedAuthUsers.push(url.pathname.split("/").at(-1));
      return response({});
    }
    const table = url.pathname.split("/").at(-1);
    const rows = rowsByTable.get(table);
    if (!rows) return response({ message: `unexpected table ${table}` }, 404);
    const params = url.searchParams;
    const matching = rows.filter((row) => matches(row, params));
    if (options.method === "PATCH") {
      const values = JSON.parse(options.body);
      matching.forEach((row) => Object.assign(row, values));
      return response([]);
    }
    if (options.method === "DELETE") {
      rowsByTable.set(
        table,
        rows.filter((row) => !matching.includes(row)),
      );
      return response([]);
    }
    return response(matching);
  };

  await cleanFixture({
    runTag,
    cleanupIds: {
      organizations: ["org-created", "org-created-second"],
      children: ["child-0", "child-1"],
      privateChildren: [],
      users: ["therapist-a", "therapist-b"],
    },
  });

  const remainingOrganizations = rowsByTable
    .get("organizations")
    .filter(({ id }) => ["org-created", "org-created-second"].includes(id));
  assert.deepEqual(
    remainingOrganizations,
    [],
    "all and only the recorded organization IDs must be gone",
  );
  assert.deepEqual(
    rowsByTable.get("organizations").map(({ id }) => id),
    ["org-unrelated"],
    "cleanup must not delete organizations outside this run",
  );
  assert.deepEqual(
    rowsByTable.get("children").map(({ id }) => id),
    ["private-child-unrelated"],
  );
  assert.deepEqual(
    rowsByTable.get("sessions").map(({ id }) => id),
    ["private-session-unrelated"],
  );
  for (const table of tables) {
    assert.equal(
      rowsByTable
        .get(table)
        .filter(({ organization_id }) =>
          ["org-created", "org-created-second"].includes(organization_id),
        ).length,
      0,
      `${table} should contain no rows belonging to either test organization`,
    );
    assert.equal(
      rowsByTable
        .get(table)
        .filter(({ organization_id }) => organization_id === "org-unrelated")
        .length,
      1,
      `${table} should retain unrelated organization data`,
    );
  }
  assert.deepEqual(deletedAuthUsers.sort(), ["therapist-a", "therapist-b"]);
});

test("cleanup reports an organization that could not be deleted instead of silently passing", async () => {
  const id = "org-delete-fails";
  rowsByTable = new Map([
    ["organizations", [{ id, name: "organization_browser_cleanup_failure" }]],
    ...tables.map((table) => [table, []]),
  ]);
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname.includes("/auth/v1/admin/users/")) return response({});
    const table = url.pathname.split("/").at(-1);
    if (table === "organizations" && options.method === "DELETE") {
      return response({ message: "simulated deletion failure" }, 500);
    }
    if (table === "organizations") return response(rowsByTable.get(table));
    return response([]);
  };

  await assert.rejects(
    cleanFixture({
      runTag: "organization_browser_cleanup_failure",
      cleanupIds: {
        organizations: [id],
        children: [],
        privateChildren: [],
        users: [],
      },
    }),
    /cleanup was incomplete|still exists/,
  );
});

test("startup recovery cleans the recorded organization from an interrupted smoke run", async () => {
  const directory = await mkdtemp(
    join(tmpdir(), "organization-browser-recovery-test-"),
  );
  const runTag = "organization_browser_interrupted_test";
  const journalPath = join(
    directory,
    "organization-browser-smoke-interrupted.json",
  );
  const staleOrganization = { id: "org-interrupted", name: `clinic ${runTag}` };
  rowsByTable = new Map([
    ["organizations", [staleOrganization]],
    ...tables.map((table) => [table, []]),
  ]);
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const table = url.pathname.split("/").at(-1);
    const rows = rowsByTable.get(table) ?? [];
    const matching = rows.filter((row) => matches(row, url.searchParams));
    if (options.method === "DELETE") {
      rowsByTable.set(
        table,
        rows.filter((row) => !matching.includes(row)),
      );
      return response([]);
    }
    if (options.method === "PATCH") return response([]);
    return response(matching);
  };
  await writeFile(
    journalPath,
    JSON.stringify({
      runTag,
      pid: 2_147_483_647,
      cleanupIds: {
        organizations: [staleOrganization.id],
        children: [],
        privateChildren: [],
        users: [],
      },
      organizationIds: [staleOrganization.id],
      childIds: [],
      privateChildIds: [],
      userIds: [],
      privateSessionMarkers: [],
    }),
  );

  try {
    await recoverInterruptedRuns(directory);
    assert.deepEqual(rowsByTable.get("organizations"), []);
    await assert.rejects(
      import("node:fs/promises").then(({ access }) => access(journalPath)),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
