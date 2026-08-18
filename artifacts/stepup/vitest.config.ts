import { defineConfig } from "vitest/config";
import path from "path";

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
