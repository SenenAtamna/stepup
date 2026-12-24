import { afterEach, describe, expect, it, vi } from "vitest";

const ENV_KEYS = [
  "SUPABASE_TEST_URL",
  "SUPABASE_TEST_ANON_KEY",
  "SUPABASE_TEST_SERVICE_ROLE_KEY",
  "SUPABASE_TEST_PROJECT_REF",
  "SUPABASE_PRODUCTION_URL",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

const originalEnv = new Map<string, string | undefined>();

afterEach(async () => {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalEnv.clear();
  await vi.resetModules();
});

describe("Supabase test target setup", () => {
  it.each(["", "   "])(
    "uses the non-empty application URL fallback when SUPABASE_PRODUCTION_URL is %j",
    async (productionUrl) => {
      for (const key of ENV_KEYS) {
        originalEnv.set(key, process.env[key]);
      }

      process.env.SUPABASE_TEST_URL = "https://isolated-ci-test.supabase.co";
      process.env.SUPABASE_TEST_ANON_KEY = "synthetic-test-anon-key";
      process.env.SUPABASE_TEST_SERVICE_ROLE_KEY =
        "synthetic-test-service-role-key";
      process.env.SUPABASE_TEST_PROJECT_REF = "isolated-ci-test";
      process.env.SUPABASE_PRODUCTION_URL = productionUrl;
      process.env.VITE_SUPABASE_URL = "https://stepup-app.supabase.co";

      await vi.resetModules();
      await import("./setup-supabase-target");

      expect(process.env.SUPABASE_PRODUCTION_URL).toBe(
        "https://stepup-app.supabase.co",
      );
      expect(process.env.VITE_SUPABASE_URL).toBe(
        "https://isolated-ci-test.supabase.co",
      );
      expect(process.env.VITE_SUPABASE_ANON_KEY).toBe(
        "synthetic-test-anon-key",
      );
      expect(process.env.SUPABASE_SERVICE_ROLE_KEY).toBe(
        "synthetic-test-service-role-key",
      );
    },
  );
});
