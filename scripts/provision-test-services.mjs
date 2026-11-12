import { randomUUID } from "node:crypto";
import { assertIsolatedTestProject } from "./sync-test-supabase-schema.mjs";

// Persistent synthetic infrastructure for suites that expect an administrator.
// No application credentials are used, even when test configuration is missing.
export async function provisionTestServices() {
  const url = process.env.SUPABASE_TEST_URL;
  const key = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY;
  assertIsolatedTestProject(url, process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL, process.env.SUPABASE_TEST_PROJECT_REF);
  if (!key) throw new Error("Missing test service-role key");
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  async function api(path, method = "GET", body) {
    const res = await fetch(`${url}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!res.ok) throw new Error(`Test provisioning ${method} ${path.split("?")[0]} failed (${res.status})`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const admins = await api("/rest/v1/profiles?is_admin=eq.true&select=id,email&limit=1");
  if (!admins.length) {
    const email = `aitest_admin_${randomUUID()}@example.test`;
    const user = await api("/auth/v1/admin/users", "POST", { email, password: randomUUID() + "!Aa1", email_confirm: true });
    try {
      // The profile trigger protects privilege updates; create the synthetic
      // admin profile via the service role instead of weakening that trigger.
      await api(`/rest/v1/profiles?id=eq.${user.id}`, "DELETE");
      await api("/rest/v1/profiles", "POST", {
        id: user.id, email, full_name: "Isolated test administrator",
        is_admin: true, payment_exempt: true, subscription_status: "active",
      });
    } catch (error) {
      await api(`/auth/v1/admin/users/${user.id}`, "DELETE");
      throw error;
    }
  }
  const buckets = await api("/storage/v1/bucket");
  for (const id of ["child-documents", "school-clinic-documents"]) {
    if (!buckets.some(b => b.id === id)) {
      await api("/storage/v1/bucket", "POST", { id, name: id, public: false });
    }
  }
  console.log("[test-services] Synthetic admin and private document buckets ready");
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  provisionTestServices().catch(error => { console.error(error.message); process.exitCode = 1; });
}
