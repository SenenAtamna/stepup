import { defineConfig } from "vitest/config";
import path from "path";

// These synthetic public values exist only while Vitest loads browser modules.
// Production builds still use vite.config.ts and the real required settings.
process.env.VITE_SUPABASE_URL ||= "https://stepup-unit-test.supabase.local";
process.env.VITE_SUPABASE_ANON_KEY ||= "stepup-unit-test-anon-key";

// Dedicated vitest config so tests don't load vite.config.ts, which intentionally
// throws when PORT / BASE_PATH are absent (those are dev-server-only concerns).
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(
        import.meta.dirname,
        "..",
        "..",
        "attached_assets",
      ),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    environment: "node",
  },
});
