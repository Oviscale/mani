import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // CommonJS files (such as scripts/ovi-build-gate.cjs, loaded by next.config.ts) must use
    // require(); the TypeScript preset's ban on require() imports only fits ES modules.
    // Without this, `npm run lint` - which is `eslint .`, the whole repo, not just src -
    // fails on main with five no-require-imports errors in a file that is tracked and used.
    files: ["**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  globalIgnores([
    ".next/**",
    ".vercel/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);
