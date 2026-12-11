import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Squash: thư mục tạm / sinh ra
    "tmp/**",
    "src/generated/**",
    "test-results/**",
    "playwright-report/**",
    "uploads/**",
  ]),
]);

export default eslintConfig;
