import { pathToFileURL } from "node:url";

// Read-only PostgREST probes: no recipient data, delivery claims, or emails.
export const dailyBriefingColumns = {
  daily_briefing_preferences: "user_id,enabled,updated_at",
  daily_briefing_unsubscribe_tokens: "token_hash,user_id,created_at",
  daily_briefing_deliveries: "id,user_id,local_date,status,attempt_count,snapshot,next_attempt_at,last_error,created_at,updated_at,sent_at",
};

export async function checkDailyBriefingSchema({ url, serviceRoleKey, fetchImpl = fetch }) {
  if (!url || !serviceRoleKey) {
    throw new Error("Daily briefing readiness requires a Supabase URL and service-role key");
  }
  for (const [table, columns] of Object.entries(dailyBriefingColumns)) {
    const endpoint = new URL(`/rest/v1/${table}`, url);
    endpoint.searchParams.set("select", columns);
    endpoint.searchParams.set("limit", "0");
    const response = await fetchImpl(endpoint, {
      method: "GET",
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      // Do not log provider text, URLs, credentials, or rows.
      const code = /^[A-Z0-9]+$/.test(body.code ?? "") ? body.code : "unknown";
      throw new Error(`Daily briefing schema not ready: ${table} (HTTP ${response.status}, ${code})`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkDailyBriefingSchema({
    url: process.env.SUPABASE_PRODUCTION_URL || process.env.VITE_SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }).then(() => console.log("Daily briefing schema ready: all three tables readable; no rows fetched or emails sent"))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
