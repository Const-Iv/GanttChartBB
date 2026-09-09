import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    // Functional completion budget; explicit performance assertions stay unchanged.
    testTimeout: 30_000,
    include: [
      "src/**/*.test.{ts,tsx}",
      "scripts/**/*.test.ts",
      ".agents/skills/**/*.test.ts",
    ],
    exclude: ["tests/e2e/**", "backend/tests/**"],
  },
});
