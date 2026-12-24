import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";

it("passes isolated diagnostics storage and HTTP contracts", () => {
  const result = spawnSync(process.execPath, ["--test", "backend/tests/contracts/diagnostics-store.test.mjs", "backend/tests/contracts/diagnostics-http.test.mjs", "backend/tests/contracts/diagnostics-report.test.mjs"], {
    cwd: process.cwd(), encoding: "utf8", timeout: 20000, stdio: "pipe",
  });
  expect(result.status, result.stdout + result.stderr).toBe(0);
});
