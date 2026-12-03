import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import { readFileSync } from "node:fs";

const sourceFiles = ["**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"];
const baseline = JSON.parse(
  readFileSync(new URL("./scripts/any-baseline.json", import.meta.url), "utf8"),
);
const baselineFiles = Object.keys(baseline.counts);

function asWarnings(rules = {}) {
  return Object.fromEntries(
    Object.entries(rules).map(([name, configuration]) => {
      const [severity, ...options] = Array.isArray(configuration)
        ? configuration
        : [configuration];
      return [name, [severity === "off" ? "off" : "warn", ...options]];
    }),
  );
}

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "**/static-build/**",
      "generated-artifacts/**",
      ".local/**",
      "attached_assets/**",
      ".agents/**",
      "docs/**",
      "screenshots/**",
      "**/*.generated.ts",
      "**/*.d.ts",
    ],
  },
  {
    files: sourceFiles,
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    ...js.configs.recommended,
    files: sourceFiles,
    rules: asWarnings(js.configs.recommended.rules),
  },
  ...tseslint.configs.recommended.map((configuration) => ({
    ...configuration,
    files: sourceFiles,
    rules: asWarnings(configuration.rules),
  })),
  {
    files: ["**/*.{jsx,tsx}"],
    plugins: reactHooks.configs.recommended[0].plugins,
    rules: asWarnings(reactHooks.configs.recommended[0].rules),
  },
  {
    files: ["**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    files: baselineFiles,
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];
