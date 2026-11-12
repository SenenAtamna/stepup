import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDailyBriefingSchema, dailyBriefingColumns } from "./check-daily-briefing-schema.mjs";

test("probes every scheduler column without fetching recipients or sending mail", async () => {
  const tables = [];
  await checkDailyBriefingSchema({
    url: "https://example.invalid",
    serviceRoleKey: "test-only",
    fetchImpl: async (url, options) => {
      const table = url.pathname.split("/").pop();
      tables.push(table);
      assert.equal(options.method, "GET");
      assert.equal(url.searchParams.get("limit"), "0");
      assert.equal(url.searchParams.get("select"), dailyBriefingColumns[table]);
      assert.equal(options.headers.Authorization, "Bearer test-only");
      return new Response("[]", { status: 200 });
    },
  });
  assert.deepEqual(tables, Object.keys(dailyBriefingColumns));
});

for (const code of ["PGRST205", "42703", "42501"]) {
  test(`fails closed on ${code}, without exposing provider details`, async () => {
    await assert.rejects(checkDailyBriefingSchema({
      url: "https://example.invalid",
      serviceRoleKey: "test-only",
      fetchImpl: async () => new Response(JSON.stringify({ code, message: "private detail" }), { status: 400 }),
    }), (error) => error.message.includes(code) && !error.message.includes("private detail"));
  });
}

test("detects missing unsubscribe and delivery tables, not just preferences", async () => {
  for (const missing of Object.keys(dailyBriefingColumns).slice(1)) {
    await assert.rejects(checkDailyBriefingSchema({
      url: "https://example.invalid",
      serviceRoleKey: "test-only",
      fetchImpl: async (url) => url.pathname.endsWith(missing)
        ? new Response('{"code":"PGRST205"}', { status: 404 })
        : new Response("[]"),
    }), new RegExp(missing));
  }
});

test("requires credentials and propagates network failure", async () => {
  await assert.rejects(checkDailyBriefingSchema({}), /requires/);
  await assert.rejects(checkDailyBriefingSchema({
    url: "https://example.invalid", serviceRoleKey: "test-only",
    fetchImpl: async () => { throw new Error("network unavailable"); },
  }), /network unavailable/);
});
