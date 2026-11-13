import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildQaBackendEnv, cleanupLegacyQaDistDirs, resolveQaDevServerConfig } from "./qa-dev-server.mjs";

describe("qa-dev-server helpers", () => {
  it("always routes a QA backend to its isolated DB instead of an inherited working DB", () => {
    const config = resolveQaDevServerConfig({}, "/tmp/gantt-bb");
    const env = buildQaBackendEnv(config, { DB_PATH: "/private/working.sqlite", QA_E2E_DB_PATH: "/tmp/qa.sqlite" });
    expect(env.DB_PATH).toBe("/tmp/qa.sqlite");
    expect(env.BACKEND_HOST).toBe("127.0.0.1");
    expect(env.PORT).toBe("4000");
  });

  it("resolves a relative QA path from the repository and preserves normal preview DB selection", () => {
    const config = resolveQaDevServerConfig({}, "/tmp/gantt-bb");
    expect(buildQaBackendEnv(config, { QA_E2E_DB_PATH: "tmp/isolated.sqlite" }).DB_PATH).toBe("/tmp/gantt-bb/tmp/isolated.sqlite");
    expect(buildQaBackendEnv(config, { DB_PATH: "/private/preview.sqlite" }).DB_PATH).toBe("/private/preview.sqlite");
    expect(buildQaBackendEnv(config, {}).DB_PATH).toBeUndefined();
  });

  it("resolves isolated frontend/backend ports from env", () => {
    const config = resolveQaDevServerConfig(
      {
        QA_E2E_MODE: "smoke",
        QA_FRONTEND_PORT: "3101",
        QA_BACKEND_PORT: "4101",
        QA_BACKEND_ORIGIN: "http://127.0.0.1:4101",
        NEXT_PUBLIC_API_URL: "http://127.0.0.1:4101",
      },
      "/tmp/gantt-bb",
    );

    expect(config.repoRoot).toBe("/tmp/gantt-bb");
    expect(config.backendCwd).toBe("/tmp/gantt-bb/backend");
    expect(config.frontendPort).toBe(3101);
    expect(config.backendPort).toBe(4101);
    expect(config.host).toBe("127.0.0.1");
    expect(config.backendOrigin).toBe("http://127.0.0.1:4101");
    expect(config.frontendDistDir).toBe("tmp/qa-next-runs/smoke");
  });

  it("falls back to default local ports", () => {
    const config = resolveQaDevServerConfig({}, "/tmp/gantt-bb");

    expect(config.frontendPort).toBe(3000);
    expect(config.backendPort).toBe(4000);
    expect(config.host).toBe("127.0.0.1");
    expect(config.backendOrigin).toBe("http://127.0.0.1:4000");
    expect(config.frontendDistDir).toBe("tmp/qa-next-runs/local");
  });

  it("isolates the Next dist directory by runner key", () => {
    const config = resolveQaDevServerConfig(
      {
        QA_E2E_MODE: "smoke",
        QA_E2E_DIST_KEY: "smoke-1785508649620-56671",
      },
      "/tmp/gantt-bb",
    );

    expect(config.frontendDistDir).toBe("tmp/qa-next-runs/smoke-1785508649620-56671");
  });

  it("removes only legacy frontend-backend dist directories", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-bb-qa-dist-"));
    const qaDistRoot = path.join(repoRoot, "tmp", "qa-next-runs");
    const legacyDistDir = path.join(qaDistRoot, "frontend-3001-backend-4001");
    const smokeDistDir = path.join(qaDistRoot, "smoke");
    fs.mkdirSync(legacyDistDir, { recursive: true });
    fs.mkdirSync(smokeDistDir, { recursive: true });

    try {
      const removedEntries = cleanupLegacyQaDistDirs(repoRoot);

      expect(removedEntries).toEqual([legacyDistDir]);
      expect(fs.existsSync(legacyDistDir)).toBe(false);
      expect(fs.existsSync(smokeDistDir)).toBe(true);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });
});
