import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["backend/src/**/*.js", "scripts/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["src/app/page.tsx"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "react/no-unescaped-entities": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-qa-preview-*/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Isolated local QA and design-review preview artifacts.
    "tmp/**",
    // Sealed local-only cleanup backups must remain outside repository lint scope.
    "runtime/preserved-worktree-artifacts/**",
    // Worktree-local BMAD specs and visual prototypes are generated scratch artifacts.
    "_bmad-output/**",
    // Local backup/symlink artifacts (ignored by git as well).
    ".claude/settings.json",
    ".claude/worktrees/**",
    "src/app/page (*).tsx",
  ]),
]);

export default eslintConfig;
