import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  allocateLocalPort,
  buildPlaywrightRunEnv,
  buildRunnerEnv,
  cleanupQaNextArtifacts,
  cleanupIsolatedDb,
  normalizeBaseUrl,
  parseArgs,
  prepareIsolatedDb,
  resolvePlaywrightRuns,
  resolveIsolatedLocalRuntime,
  resolveRunOptions,
  resolveSpecFiles,
  restoreQaGeneratedTsconfig,
  shouldUseIsolatedDb,
} from "./qa-e2e-isolated.mjs";

describe("qa-e2e-isolated helpers", () => {
  beforeEach(() => {
    vi.stubEnv("QA_E2E_PERFORMANCE_SPEC", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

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
    vi.stubEnv("QA_E2E_PERFORMANCE_SPEC", "");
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

  it.each(["saved-state", "project-open"])("selects the explicit %s performance scope", scope => {
    vi.stubEnv("QA_E2E_PERFORMANCE_SPEC", scope);
    const options = resolveRunOptions({
      parsed: parseArgs(["--mode", "smoke"]),
    });
    const specName = scope === "saved-state" ? "saved-state-performance" : "project-open-performance";
    expect(options.specFiles).toEqual([`tests/e2e/${specName}.spec.ts`]);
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
      "tests/e2e/saved-state-performance.spec.ts",
      "tests/e2e/project-open-performance.spec.ts",
      "tests/e2e/project-crud-status.spec.ts",
    ]);
    expect(resolveSpecFiles("nightly")).toEqual([
      "tests/e2e/auth.spec.ts",
      "tests/e2e/nightly-full.spec.ts",
      "tests/e2e/project-crud-status.spec.ts",
    ]);
    expect(resolveSpecFiles("prod")).toEqual([
      "tests/e2e/project-crud-status.spec.ts",
      "tests/e2e/saved-state-performance.spec.ts",
    ]);
  });

  it("runs performance oracles separately with one worker", () => {
    const runs = resolvePlaywrightRuns({
      mode: "smoke",
      specFiles: resolveSpecFiles("smoke"),
    });

    expect(runs).toEqual([
      {
        specFiles: [
          "tests/e2e/auth.spec.ts",
          "tests/e2e/design-polish.spec.ts",
          "tests/e2e/pr-smoke.spec.ts",
          "tests/e2e/project-crud-status.spec.ts",
        ],
        workers: null,
      },
      {
        specFiles: ["tests/e2e/saved-state-performance.spec.ts"],
        workers: 1,
      },
      {
        specFiles: ["tests/e2e/project-open-performance.spec.ts"],
        workers: 1,
      },
    ]);
  });

  it("runs the production saved-state canary separately with one worker", () => {
    const runs = resolvePlaywrightRuns({
      mode: "prod",
      specFiles: resolveSpecFiles("prod"),
    });

    expect(runs).toEqual([
      {
        specFiles: ["tests/e2e/project-crud-status.spec.ts"],
        workers: null,
      },
      {
        specFiles: ["tests/e2e/saved-state-performance.spec.ts"],
        workers: 1,
      },
    ]);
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

  it("forces a production frontend for the project-open performance oracle", () => {
    const env = buildPlaywrightRunEnv({
      options: {
        mode: "smoke",
        baseUrl: "http://127.0.0.1:3101",
      },
      run: {
        specFiles: ["tests/e2e/project-open-performance.spec.ts"],
        workers: 1,
      },
      dbPath: "/tmp/qa-db.sqlite",
      runtime: {
        baseUrl: "http://127.0.0.1:3101",
        backendOrigin: "http://127.0.0.1:4101",
        frontendPort: 3101,
        backendPort: 4101,
      },
      qaDistKey: "smoke-1785508649620-56671",
      parentEnv: {},
    });

    expect(env.QA_E2E_FRONTEND_MODE).toBe("production");
  });

  it("forces a production frontend for the saved-state performance oracle", () => {
    const env = buildPlaywrightRunEnv({
      options: {
        mode: "smoke",
        baseUrl: "http://127.0.0.1:3101",
      },
      run: {
        specFiles: ["tests/e2e/saved-state-performance.spec.ts"],
        workers: 1,
      },
      dbPath: "/tmp/qa-db.sqlite",
      runtime: {
        baseUrl: "http://127.0.0.1:3101",
        backendOrigin: "http://127.0.0.1:4101",
        frontendPort: 3101,
        backendPort: 4101,
      },
      qaDistKey: "smoke-1785508649620-56671",
      parentEnv: {},
    });

    expect(env.QA_E2E_FRONTEND_MODE).toBe("production");
  });

  it("keeps regular smoke runs in their configured frontend mode", () => {
    const env = buildPlaywrightRunEnv({
      options: {
        mode: "smoke",
        baseUrl: "http://127.0.0.1:3101",
      },
      run: {
        specFiles: ["tests/e2e/pr-smoke.spec.ts"],
        workers: null,
      },
      dbPath: "/tmp/qa-db.sqlite",
      runtime: {
        baseUrl: "http://127.0.0.1:3101",
        backendOrigin: "http://127.0.0.1:4101",
        frontendPort: 3101,
        backendPort: 4101,
      },
      qaDistKey: "smoke-1785508649620-56671",
      parentEnv: {},
    });

    expect(env.QA_E2E_FRONTEND_MODE).toBeUndefined();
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
    expect(env.QA_SAVED_STATE_CATALOG_BUDGET_MS).toBe("2000");
    expect(env.QA_SAVED_STATE_SAVE_BUDGET_MS).toBe("8000");
    expect(env.QA_SAVED_STATE_LOAD_BUDGET_MS).toBe("5000");
    expect(env.QA_SAVED_STATE_DOWNLOAD_BUDGET_MS).toBe("2000");
    expect(Object.hasOwn(env, "QA_E2E_DB_PATH")).toBe(false);
  });

  it("allocates local ports for isolated runtime", async () => {
    const singlePort = await allocateLocalPort();
    const runtime = await resolveIsolatedLocalRuntime();

    expect(singlePort).toBeGreaterThan(0);
    expect(runtime.frontendPort).toBeGreaterThan(0);
    expect(runtime.backendPort).toBeGreaterThan(0);
    expect(Math.abs(runtime.frontendPort - runtime.backendPort)).toBeGreaterThanOrEqual(10);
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

  it("restores tsconfig when Next adds only current isolated QA type paths", () => {
    const repoRoot = fs.mkdtempSync(path.join(process.cwd(), "tmp", "qa-tsconfig-restore-test-"));
    const configPath = path.join(repoRoot, "tsconfig.json");
    const qaDistKey = "smoke-1786002514419-16160";
    const baselineSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts", "tmp/qa-next-runs/preview-*/types/**/*.ts"],
    }, null, 2)}\n`;
    const generatedSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        "tmp/qa-next-runs/preview-*/types/**/*.ts",
        `tmp/qa-next-runs/${qaDistKey}/types/**/*.ts`,
        `tmp/qa-next-runs/${qaDistKey}/dev/types/**/*.ts`,
      ],
    }, null, 2)}\n`;
    fs.writeFileSync(configPath, generatedSource, "utf8");

    try {
      expect(restoreQaGeneratedTsconfig({ repoRoot, qaDistKey, baselineSource })).toBe("restored");
      expect(fs.readFileSync(configPath, "utf8")).toBe(baselineSource);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it("restores tsconfig after multiple isolated Playwright run directories", () => {
    const repoRoot = fs.mkdtempSync(path.join(process.cwd(), "tmp", "qa-tsconfig-multi-run-test-"));
    const configPath = path.join(repoRoot, "tsconfig.json");
    const qaDistKeys = ["smoke-1786002514419-16160-1", "smoke-1786002514419-16160-2"];
    const baselineSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts"],
    }, null, 2)}\n`;
    const generatedSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        ...qaDistKeys.flatMap((key) => [
          `tmp/qa-next-runs/${key}/types/**/*.ts`,
          `tmp/qa-next-runs/${key}/dev/types/**/*.ts`,
        ]),
      ],
    }, null, 2)}\n`;
    fs.writeFileSync(configPath, generatedSource, "utf8");

    try {
      expect(restoreQaGeneratedTsconfig({ repoRoot, qaDistKey: qaDistKeys, baselineSource }))
        .toBe("restored");
      expect(fs.readFileSync(configPath, "utf8")).toBe(baselineSource);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it("restores tsconfig when a failed isolated run generated only part of its type paths", () => {
    const repoRoot = fs.mkdtempSync(path.join(process.cwd(), "tmp", "qa-tsconfig-partial-run-test-"));
    const configPath = path.join(repoRoot, "tsconfig.json");
    const qaDistKeys = ["smoke-1786002514419-16160-1", "smoke-1786002514419-16160-2"];
    const baselineSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts"],
    }, null, 2)}\n`;
    const generatedSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        `tmp/qa-next-runs/${qaDistKeys[0]}/types/**/*.ts`,
        `tmp/qa-next-runs/${qaDistKeys[0]}/dev/types/**/*.ts`,
      ],
    }, null, 2)}\n`;
    fs.writeFileSync(configPath, generatedSource, "utf8");

    try {
      expect(restoreQaGeneratedTsconfig({ repoRoot, qaDistKey: qaDistKeys, baselineSource }))
        .toBe("restored");
      expect(fs.readFileSync(configPath, "utf8")).toBe(baselineSource);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it("leaves tsconfig untouched and blocks cleanup when other config drift is present", () => {
    const repoRoot = fs.mkdtempSync(path.join(process.cwd(), "tmp", "qa-tsconfig-block-test-"));
    const configPath = path.join(repoRoot, "tsconfig.json");
    const qaDistKey = "nightly-1786002514419-16160";
    const baselineSource = `${JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts"],
    }, null, 2)}\n`;
    const driftedSource = `${JSON.stringify({
      compilerOptions: { strict: false },
      include: [
        "next-env.d.ts",
        `tmp/qa-next-runs/${qaDistKey}/types/**/*.ts`,
        `tmp/qa-next-runs/${qaDistKey}/dev/types/**/*.ts`,
      ],
    }, null, 2)}\n`;
    fs.writeFileSync(configPath, driftedSource, "utf8");

    try {
      expect(() => restoreQaGeneratedTsconfig({ repoRoot, qaDistKey, baselineSource }))
        .toThrowError(/drift вне exact isolated QA include paths/);
      expect(fs.readFileSync(configPath, "utf8")).toBe(driftedSource);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });
});
