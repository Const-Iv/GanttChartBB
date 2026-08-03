import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  allocateLocalPort,
  buildRunnerEnv,
  cleanupQaNextArtifacts,
  cleanupIsolatedDb,
  normalizeBaseUrl,
  parseArgs,
  prepareIsolatedDb,
  resolveIsolatedLocalRuntime,
  resolveRunOptions,
  resolveSpecFiles,
  shouldUseIsolatedDb,
} from "./qa-e2e-isolated.mjs";

describe("qa-e2e-isolated helpers", () => {
  it("parses known args and keeps passthrough args", () => {
    const parsed = parseArgs([
      "--mode",
      "smoke",
      "--project",
      "chromium",
      "--reporter",
      "line",
      "--grep",
      "CRUD",
    ]);

    expect(parsed.mode).toBe("smoke");
    expect(parsed.project).toBe("chromium");
    expect(parsed.reporter).toBe("line");
    expect(parsed.passThroughArgs).toEqual(["--grep", "CRUD"]);
  });

  it("normalizes base url and strips trailing slash", () => {
    expect(normalizeBaseUrl("https://vibe.bbooster.io/gant/")).toBe("https://vibe.bbooster.io/gant");
  });

  it("resolves smoke mode options with isolated DB", () => {
    const options = resolveRunOptions({
      parsed: {
        mode: "smoke",
        baseUrl: null,
        reporter: "line",
        project: "chromium",
        passThroughArgs: [],
        help: false,
      },
    });

    expect(options.mode).toBe("smoke");
    expect(options.baseUrl).toBe("http://127.0.0.1:3000");
    expect(options.useIsolatedDb).toBe(true);
    expect(options.specFiles).toContain("tests/e2e/project-crud-status.spec.ts");
  });

  it("requires base url for prod mode", () => {
    expect(() =>
      resolveRunOptions({
        parsed: {
          mode: "prod",
          baseUrl: null,
          reporter: "line",
          project: "chromium",
          passThroughArgs: [],
          help: false,
        },
      }),
    ).toThrowError(/--base-url/);
  });

  it("resolves spec files by mode", () => {
    expect(resolveSpecFiles("smoke")).toEqual([
      "tests/e2e/auth.spec.ts",
      "tests/e2e/design-polish.spec.ts",
      "tests/e2e/pr-smoke.spec.ts",
      "tests/e2e/project-crud-status.spec.ts",
    ]);
    expect(resolveSpecFiles("nightly")).toEqual([
      "tests/e2e/auth.spec.ts",
      "tests/e2e/nightly-full.spec.ts",
      "tests/e2e/project-crud-status.spec.ts",
    ]);
    expect(resolveSpecFiles("prod")).toEqual(["tests/e2e/project-crud-status.spec.ts"]);
  });

  it("marks only local modes as isolated", () => {
    expect(shouldUseIsolatedDb("smoke")).toBe(true);
    expect(shouldUseIsolatedDb("nightly")).toBe(true);
    expect(shouldUseIsolatedDb("prod")).toBe(false);
  });

  it("builds local mode env with isolated DB path", () => {
    const env = buildRunnerEnv({
      mode: "smoke",
      baseUrl: "http://127.0.0.1:3101",
      dbPath: "/tmp/qa-db.sqlite",
      backendOrigin: "http://127.0.0.1:4101",
      frontendPort: 3101,
      backendPort: 4101,
      qaDistKey: "smoke-1785508649620-56671",
      parentEnv: {},
    });

    expect(env.QA_E2E_MODE).toBe("smoke");
    expect(env.QA_SKIP_WEBSERVER).toBe("0");
    expect(env.QA_E2E_DB_PATH).toBe("/tmp/qa-db.sqlite");
    expect(env.QA_BACKEND_ORIGIN).toBe("http://127.0.0.1:4101");
    expect(env.QA_FRONTEND_PORT).toBe("3101");
    expect(env.QA_BACKEND_PORT).toBe("4101");
    expect(env.QA_E2E_DIST_KEY).toBe("smoke-1785508649620-56671");
    expect(env.NEXT_PUBLIC_API_URL).toBe("http://127.0.0.1:4101");
    expect(env.AUTH_ENABLED).toBe("1");
    expect(env.AUTH_USERS_JSON).toContain("qa-owner");
    expect(env.AUTH_SESSION_SECRET).toBeTruthy();
    expect(env.FRONTEND_ORIGIN).toBe("http://127.0.0.1:3101");
    expect(env.QA_AUTH_USERNAME).toBe("qa-owner");
    expect(env.QA_AUTH_PASSWORD).toBeTruthy();
  });

  it("builds prod mode env without isolated DB path", () => {
    const env = buildRunnerEnv({
      mode: "prod",
      baseUrl: "https://vibe.bbooster.io/gant",
      dbPath: null,
      createdProjectsFile: "/tmp/qa-created-projects.txt",
      parentEnv: { QA_E2E_DB_PATH: "/tmp/old.sqlite" },
    });

    expect(env.QA_E2E_MODE).toBe("prod");
    expect(env.QA_SKIP_WEBSERVER).toBe("1");
    expect(env.QA_BACKEND_ORIGIN).toBe("https://vibe.bbooster.io/gant");
    expect(env.QA_CREATED_PROJECTS_FILE).toBe("/tmp/qa-created-projects.txt");
    expect(Object.hasOwn(env, "QA_E2E_DB_PATH")).toBe(false);
  });

  it("allocates local ports for isolated runtime", async () => {
    const singlePort = await allocateLocalPort();
    const runtime = await resolveIsolatedLocalRuntime();

    expect(singlePort).toBeGreaterThan(0);
    expect(runtime.frontendPort).toBeGreaterThan(0);
    expect(runtime.backendPort).toBeGreaterThan(0);
    expect(runtime.frontendPort).not.toBe(runtime.backendPort);
    expect(runtime.baseUrl).toBe(`http://127.0.0.1:${runtime.frontendPort}`);
    expect(runtime.backendOrigin).toBe(`http://127.0.0.1:${runtime.backendPort}`);
  });

  it("bootstraps a fresh isolated db when the source sqlite is absent", () => {
    const result = prepareIsolatedDb({
      repoRoot: process.cwd(),
      mode: "nightly",
      sourceDbRelativePath: path.join("tmp", "missing-source-db.sqlite"),
    });

    try {
      expect(result.sourceKind).toBe("bootstrap");
      expect(result.sourceDbPath).toBeNull();
      expect(result.copiedSidecars).toEqual([]);
      expect(fs.existsSync(result.targetDbPath)).toBe(true);
    } finally {
      expect(cleanupIsolatedDb(result.targetDbPath)).toEqual([]);
    }
  });

  it("removes isolated next dist artifacts for the current mode", () => {
    const repoRoot = fs.mkdtempSync(path.join(process.cwd(), "tmp", "qa-next-artifacts-test-"));
    const smokeDistDir = path.join(repoRoot, "tmp", "qa-next-runs", "smoke");
    const nightlyDistDir = path.join(repoRoot, "tmp", "qa-next-runs", "nightly");
    fs.mkdirSync(smokeDistDir, { recursive: true });
    fs.mkdirSync(nightlyDistDir, { recursive: true });

    try {
      expect(cleanupQaNextArtifacts({ repoRoot, mode: "smoke" })).toEqual([]);
      expect(fs.existsSync(smokeDistDir)).toBe(false);
      expect(fs.existsSync(nightlyDistDir)).toBe(true);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });
});
