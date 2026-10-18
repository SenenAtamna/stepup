import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: [
      "./src/load-env.ts",
      "./test/setup-supabase-target.ts",
      "./test/setup-email-delivery.ts",
    ],
    include: ["test/**/*.test.ts"],
    // Live AI generations (gpt-5) routinely take 60-90s and have been observed
    // to spike to ~155s. A 120s per-test cap caused spurious timeouts (and a
    // confusing downstream FK error when afterAll cleaned up a child while the
    // request was still in flight). Give a generous ceiling for slow runs.
    testTimeout: 300_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    pool: "forks",
  },
});
