#!/usr/bin/env node

import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  describeDependencyPreflightFailure,
  ensureDependenciesInstalled,
  isDependencyPreflightSuccessful,
  PREVIEW_BACKEND_REQUIRED_FILES,
  QA_E2E_ROOT_REQUIRED_FILES,
  validateBackendRuntimeDependencies,
} from "./dependency-preflight.mjs";
import { buildLocalQaAuthEnv } from "./qa-auth-fixture.mjs";

const PLAYWRIGHT_DEFAULT_PROJECT = "chromium";
const PLAYWRIGHT_DEFAULT_REPORTER = "line";
const LOCAL_DEFAULT_BASE_URL = "http://127.0.0.1:3000";
const LOCAL_DEFAULT_BACKEND_ORIGIN = "http://127.0.0.1:4000";
const QA_DB_DIR_RELATIVE = path.join("tmp", "qa-db-runs");
const QA_NEXT_DIST_ROOT_RELATIVE = path.join("tmp", "qa-next-runs");
const QA_PROD_RUNS_ROOT_RELATIVE = path.join("tmp", "qa-prod-runs");
const SOURCE_DB_RELATIVE = path.join("backend", "data", "gantt-bb.sqlite");
const SQLITE_SIDECAR_SUFFIXES = ["-wal", "-shm"];
const ALLOWED_MODES = new Set(["smoke", "nightly", "prod"]);
const DEFAULT_DB_BOOTSTRAP_STRATEGY = "copy-or-bootstrap";
const SAVED_STATE_PERFORMANCE_SPEC = "tests/e2e/saved-state-performance.spec.ts";
const PROJECT_OPEN_PERFORMANCE_SPEC = "tests/e2e/project-open-performance.spec.ts";

const parseArgs = (argv) => {
  const parsed = {
    mode: null,
    baseUrl: null,
    project: PLAYWRIGHT_DEFAULT_PROJECT,
    reporter: PLAYWRIGHT_DEFAULT_REPORTER,
    help: false,
    passThroughArgs: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--mode") {
      parsed.mode = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--base-url") {
      parsed.baseUrl = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--project") {
      parsed.project = argv[index + 1] ?? PLAYWRIGHT_DEFAULT_PROJECT;
      index += 1;
      continue;
    }
    if (arg === "--reporter") {
      parsed.reporter = argv[index + 1] ?? PLAYWRIGHT_DEFAULT_REPORTER;
      index += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    parsed.passThroughArgs.push(arg);
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/qa-e2e-isolated.mjs --mode smoke");
  console.log("  node scripts/qa-e2e-isolated.mjs --mode nightly");
  console.log("  node scripts/qa-e2e-isolated.mjs --mode prod --base-url <https://host>");
  console.log("Options:");
  console.log("  --project <playwright-project>   (default: chromium)");
  console.log("  --reporter <playwright-reporter> (default: line)");
  console.log("  --help");
};

const resolveRepoRoot = (cwd = process.cwd()) => {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error("Текущая директория не является git-репозиторием.");
  }
  return result.stdout.trim();
};

const normalizeBaseUrl = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withScheme);
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    throw new Error(`Некорректный --base-url: ${raw}`);
  }
};

const resolveSpecFiles = (mode) => {
  if (mode === "smoke") {
    return [
      "tests/e2e/auth.spec.ts",
      "tests/e2e/design-polish.spec.ts",
      "tests/e2e/pr-smoke.spec.ts",
      "tests/e2e/saved-state-performance.spec.ts",
      "tests/e2e/project-open-performance.spec.ts",
      "tests/e2e/project-crud-status.spec.ts",
    ];
  }
  if (mode === "nightly") {
    return [
      "tests/e2e/auth.spec.ts",
      "tests/e2e/nightly-full.spec.ts",
      "tests/e2e/project-crud-status.spec.ts",
    ];
  }
  if (mode === "prod") {
    return [
      "tests/e2e/project-crud-status.spec.ts",
      SAVED_STATE_PERFORMANCE_SPEC,
    ];
  }
  throw new Error(`Unsupported mode: ${mode}`);
};

const shouldUseIsolatedDb = (mode) => mode === "smoke" || mode === "nightly";

const resolvePlaywrightRuns = ({ mode, specFiles }) => {
  const isolatedPerformanceSpecs = [SAVED_STATE_PERFORMANCE_SPEC, PROJECT_OPEN_PERFORMANCE_SPEC]
    .filter((specFile) => specFiles.includes(specFile));
  if (!new Set(["smoke", "prod"]).has(mode) || isolatedPerformanceSpecs.length === 0) {
    return [{ specFiles, workers: null }];
  }

  const regularSpecs = specFiles.filter((specFile) => !isolatedPerformanceSpecs.includes(specFile));
  return [
    ...(regularSpecs.length > 0 ? [{ specFiles: regularSpecs, workers: null }] : []),
    ...isolatedPerformanceSpecs.map((specFile) => ({ specFiles: [specFile], workers: 1 })),
  ];
};

/** @returns {Promise<number>} */
const allocateLocalPort = () => {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to resolve an available local QA port.")));
        return;
      }
      const { port } = address;
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
  });
};

/**
 * @returns {Promise<{
 *   frontendPort: number;
 *   backendPort: number;
 *   baseUrl: string;
 *   backendOrigin: string;
 * }>}
 */
const resolveIsolatedLocalRuntime = async () => {
  const frontendPort = await allocateLocalPort();
  let backendPort = await allocateLocalPort();
  while (Math.abs(backendPort - frontendPort) < 10) {
    backendPort = await allocateLocalPort();
  }

  return {
    frontendPort,
    backendPort,
    baseUrl: `http://127.0.0.1:${frontendPort}`,
    backendOrigin: `http://127.0.0.1:${backendPort}`,
  };
};

const resolveRunOptions = ({ parsed }) => {
  const mode = String(parsed.mode || "").trim().toLowerCase();
  if (!ALLOWED_MODES.has(mode)) {
    throw new Error(`--mode обязателен и должен быть одним из: smoke, nightly, prod.`);
  }

  const baseUrl = normalizeBaseUrl(parsed.baseUrl || (mode === "prod" ? null : LOCAL_DEFAULT_BASE_URL));
  if (mode === "prod" && !baseUrl) {
    throw new Error("Для --mode prod требуется --base-url.");
  }

  const requestedPerformanceSpec = process.env.QA_E2E_PERFORMANCE_SPEC?.trim();
  const specFiles = requestedPerformanceSpec === "project-open"
    ? [PROJECT_OPEN_PERFORMANCE_SPEC]
    : requestedPerformanceSpec === "saved-state"
      ? [SAVED_STATE_PERFORMANCE_SPEC]
      : resolveSpecFiles(mode);

  return {
    mode,
    baseUrl: baseUrl || LOCAL_DEFAULT_BASE_URL,
    reporter: parsed.reporter,
    project: parsed.project,
    passThroughArgs: parsed.passThroughArgs,
    specFiles,
    useIsolatedDb: shouldUseIsolatedDb(mode),
  };
};

const copySidecars = ({ sourceBasePath, targetBasePath }) => {
  const copied = [];
  SQLITE_SIDECAR_SUFFIXES.forEach((suffix) => {
    const sourcePath = `${sourceBasePath}${suffix}`;
    const targetPath = `${targetBasePath}${suffix}`;
    if (fs.existsSync(sourcePath)) {
      fs.copyFileSync(sourcePath, targetPath);
      copied.push(suffix);
    } else if (fs.existsSync(targetPath)) {
      fs.rmSync(targetPath, { force: true });
    }
  });
  return copied;
};

const createIsolatedDbTargetPath = ({ repoRoot, mode }) => {
  const dbRoot = path.join(repoRoot, QA_DB_DIR_RELATIVE);
  fs.mkdirSync(dbRoot, { recursive: true });
  const runId = `${mode}-${Date.now()}-${process.pid}`;
  return path.join(dbRoot, `${runId}.sqlite`);
};

const bootstrapFreshDb = ({ repoRoot, targetDbPath }) => {
  const backendDbCliPath = path.join(repoRoot, "backend", "src", "db-cli.js");
  const result = spawnSync(
    process.execPath,
    [backendDbCliPath, "migrate", "--db-path", targetDbPath, "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        DB_PATH: targetDbPath,
      },
    },
  );

  if (result.error) {
    throw new Error(`failed to bootstrap fresh QA DB: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stderr = [result.stderr, result.stdout]
      .map((value) => String(value || "").trim())
      .filter(Boolean)
      .join("\n");
    throw new Error(`failed to bootstrap fresh QA DB: ${stderr || `exit code ${result.status}`}`);
  }
};

const prepareIsolatedDb = ({
  repoRoot,
  mode,
  sourceDbRelativePath = SOURCE_DB_RELATIVE,
  bootstrapStrategy = DEFAULT_DB_BOOTSTRAP_STRATEGY,
}) => {
  const sourceDbPath = path.join(repoRoot, sourceDbRelativePath);
  const targetDbPath = createIsolatedDbTargetPath({ repoRoot, mode });

  if (bootstrapStrategy === "copy-or-bootstrap" && fs.existsSync(sourceDbPath)) {
    fs.copyFileSync(sourceDbPath, targetDbPath);
    const copiedSidecars = copySidecars({
      sourceBasePath: sourceDbPath,
      targetBasePath: targetDbPath,
    });

    return {
      sourceDbPath,
      sourceKind: "copy",
      targetDbPath,
      copiedSidecars,
    };
  }

  if (bootstrapStrategy !== "copy-or-bootstrap") {
    throw new Error(`Unsupported bootstrap strategy: ${bootstrapStrategy}`);
  }

  bootstrapFreshDb({
    repoRoot,
    targetDbPath,
  });

  return {
    sourceDbPath: fs.existsSync(sourceDbPath) ? sourceDbPath : null,
    sourceKind: "bootstrap",
    targetDbPath,
    copiedSidecars: [],
  };
};

const cleanupIsolatedDb = (dbPath) => {
  const errors = [];
  for (const candidate of [dbPath, ...SQLITE_SIDECAR_SUFFIXES.map((suffix) => `${dbPath}${suffix}`)]) {
    if (!fs.existsSync(candidate)) {
      continue;
    }
    try {
      fs.rmSync(candidate, { force: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${candidate}: ${message}`);
    }
  }
  return errors;
};

const cleanupQaNextArtifacts = ({ repoRoot, mode }) => {
  const targetPath = path.join(repoRoot, QA_NEXT_DIST_ROOT_RELATIVE, mode);
  if (!fs.existsSync(targetPath)) {
    return [];
  }

  try {
    fs.rmSync(targetPath, { recursive: true, force: true });
    return [];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [`${targetPath}: ${message}`];
  }
};

export { cleanupQaNextArtifacts };

const readQaTsconfigSnapshot = ({ repoRoot }) => {
  const configPath = path.join(repoRoot, "tsconfig.json");
  return {
    configPath,
    source: fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : null,
  };
};

const restoreQaGeneratedTsconfig = ({ repoRoot, qaDistKey, baselineSource }) => {
  const configPath = path.join(repoRoot, "tsconfig.json");
  const currentSource = fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : null;
  if (currentSource === baselineSource) {
    return "unchanged";
  }
  if (baselineSource === null || currentSource === null) {
    throw new Error("tsconfig.json появился или исчез во время isolated QA; файл оставлен без изменений.");
  }

  let baselineConfig;
  let currentConfig;
  try {
    baselineConfig = JSON.parse(baselineSource);
    currentConfig = JSON.parse(currentSource);
  } catch {
    throw new Error("tsconfig.json изменился во время isolated QA и не прошёл безопасный JSON read-back; файл оставлен без изменений.");
  }

  const qaDistKeys = Array.isArray(qaDistKey) ? qaDistKey : [qaDistKey];
  const generatedIncludes = new Set(
    qaDistKeys.flatMap((key) => [
      `${QA_NEXT_DIST_ROOT_RELATIVE}/${key}/types/**/*.ts`,
      `${QA_NEXT_DIST_ROOT_RELATIVE}/${key}/dev/types/**/*.ts`,
    ]),
  );
  const currentIncludes = Array.isArray(currentConfig.include) ? currentConfig.include : [];
  currentConfig.include = currentIncludes.filter((entry) => !generatedIncludes.has(entry));

  if (JSON.stringify(currentConfig) !== JSON.stringify(baselineConfig)) {
    throw new Error("tsconfig.json получил drift вне exact isolated QA include paths; файл оставлен без изменений.");
  }

  fs.writeFileSync(configPath, baselineSource, "utf8");
  return "restored";
};

export { restoreQaGeneratedTsconfig };

const createProdCreatedProjectsRegistryPath = ({ repoRoot }) => {
  const targetDir = path.join(repoRoot, QA_PROD_RUNS_ROOT_RELATIVE);
  fs.mkdirSync(targetDir, { recursive: true });
  return path.join(targetDir, `prod-created-projects-${Date.now()}-${process.pid}.txt`);
};

const ensureQaE2EDependencies = ({ repoRoot, useIsolatedDb }) => {
  const rootPreflight = ensureDependenciesInstalled({
    repoRoot,
    requiredFiles: QA_E2E_ROOT_REQUIRED_FILES,
    installArgs: ["ci"],
    label: "qa-e2e/root",
    stdio: "inherit",
  });
  if (!isDependencyPreflightSuccessful(rootPreflight.status)) {
    const reason = describeDependencyPreflightFailure(rootPreflight);
    throw new Error(`Не удалось подготовить root-зависимости для QA E2E: ${reason}`);
  }

  if (!useIsolatedDb) {
    return;
  }

  const backendPreflight = ensureDependenciesInstalled({
    repoRoot,
    requiredFiles: PREVIEW_BACKEND_REQUIRED_FILES,
    installArgs: ["--prefix", "backend", "ci"],
    label: "qa-e2e/backend",
    stdio: "inherit",
    validateDependencies: validateBackendRuntimeDependencies,
  });
  if (!isDependencyPreflightSuccessful(backendPreflight.status)) {
    const reason = describeDependencyPreflightFailure(backendPreflight);
    throw new Error(`Не удалось подготовить backend-зависимости для QA E2E: ${reason}`);
  }
};

const runQaCleanupByRegistry = ({ repoRoot, baseUrl, projectIdFile, phase }) => {
  const scriptPath = path.join(repoRoot, "scripts", "qa-cleanup-projects.mjs");
  const args = [scriptPath, "--base-url", baseUrl, "--project-id-file", projectIdFile];

  console.log(`[qa-e2e-isolated] QA cleanup by registry (${phase})`);
  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });

  if (result.error) {
    throw new Error(`qa cleanup by registry failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`qa cleanup by registry failed (${result.status}) during ${phase}`);
  }
};

/**
 * @param {{
 *   mode: string;
 *   baseUrl: string;
 *   dbPath: string | null;
 *   parentEnv: Record<string, string | undefined>;
 *   qaDistKey?: string | null;
 *   backendOrigin?: string;
 *   frontendPort?: number | null;
 *   backendPort?: number | null;
 *   createdProjectsFile?: string | null;
 * }} params
 * @returns {Record<string, string | undefined>}
 */
const buildRunnerEnv = ({
  mode,
  baseUrl,
  dbPath,
  parentEnv,
  qaDistKey = null,
  backendOrigin = LOCAL_DEFAULT_BACKEND_ORIGIN,
  frontendPort = null,
  backendPort = null,
  createdProjectsFile = null,
}) => {
  const env = {
    ...parentEnv,
    QA_E2E_MODE: mode,
    QA_BASE_URL: baseUrl,
    QA_SKIP_WEBSERVER: mode === "prod" ? "1" : "0",
  };

  if (qaDistKey) {
    env.QA_E2E_DIST_KEY = qaDistKey;
  }

  if (mode === "prod") {
    env.QA_BACKEND_ORIGIN = normalizeBaseUrl(baseUrl);
    env.QA_SAVED_STATE_CATALOG_BUDGET_MS = "2000";
    env.QA_SAVED_STATE_SAVE_BUDGET_MS = "8000";
    env.QA_SAVED_STATE_LOAD_BUDGET_MS = "5000";
    env.QA_SAVED_STATE_DOWNLOAD_BUDGET_MS = "2000";
    if (createdProjectsFile) {
      env.QA_CREATED_PROJECTS_FILE = createdProjectsFile;
    }
    delete env.QA_E2E_DB_PATH;
    return env;
  }

  env.QA_BACKEND_ORIGIN = backendOrigin;
  env.QA_E2E_DB_PATH = dbPath;
  env.NEXT_PUBLIC_API_URL = backendOrigin;
  Object.assign(env, buildLocalQaAuthEnv(baseUrl));
  if (Number.isInteger(frontendPort) && frontendPort > 0) {
    env.QA_FRONTEND_PORT = String(frontendPort);
  }
  if (Number.isInteger(backendPort) && backendPort > 0) {
    env.QA_BACKEND_PORT = String(backendPort);
  }
  return env;
};

/**
 * @param {{
 *   options: { mode: string; baseUrl: string };
 *   run: { specFiles: string[]; workers: number | null };
 *   dbPath: string | null;
 *   runtime: {
 *     baseUrl: string;
 *     backendOrigin: string;
 *     frontendPort: number;
 *     backendPort: number;
 *   } | null;
 *   qaDistKey?: string | null;
 *   createdProjectsFile?: string | null;
 *   parentEnv?: Record<string, string | undefined>;
 * }} params
 */
const buildPlaywrightRunEnv = ({
  options,
  run,
  dbPath,
  runtime,
  qaDistKey = null,
  createdProjectsFile = null,
  parentEnv = process.env,
}) => {
  const env = buildRunnerEnv({
    mode: options.mode,
    baseUrl: runtime?.baseUrl ?? options.baseUrl,
    dbPath,
    backendOrigin: runtime?.backendOrigin ?? LOCAL_DEFAULT_BACKEND_ORIGIN,
    frontendPort: runtime?.frontendPort ?? null,
    backendPort: runtime?.backendPort ?? null,
    createdProjectsFile,
    qaDistKey,
    parentEnv,
  });

  if (
    options.mode !== "prod"
    && run.specFiles.some((specFile) => (
      specFile === PROJECT_OPEN_PERFORMANCE_SPEC || specFile === SAVED_STATE_PERFORMANCE_SPEC
    ))
  ) {
    env.QA_E2E_FRONTEND_MODE = "production";
  }

  return env;
};

const runPlaywright = ({ repoRoot, options, run, dbPath, runtime, qaDistKey = null, createdProjectsFile = null }) => {
  const localCommand = path.join(
    repoRoot,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "playwright.cmd" : "playwright",
  );
  const command = fs.existsSync(localCommand)
    ? localCommand
    : process.platform === "win32" ? "playwright.cmd" : "playwright";
  const args = [
    "test",
    ...run.specFiles,
    "--project",
    options.project,
    "--reporter",
    options.reporter,
    "--pass-with-no-tests",
    ...(run.workers ? ["--workers", String(run.workers)] : []),
    ...options.passThroughArgs,
  ];

  const result = spawnSync(command, args, {
    cwd: repoRoot,
    stdio: "inherit",
    env: buildPlaywrightRunEnv({
      options,
      run,
      dbPath,
      runtime,
      createdProjectsFile,
      qaDistKey,
      parentEnv: process.env,
    }),
  });

  if (result.error) {
    throw new Error(`playwright test failed to start: ${result.error.message}`);
  }
  return typeof result.status === "number" ? result.status : 1;
};

const run = async () => {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    printUsage();
    return;
  }

  const options = resolveRunOptions({ parsed });
  const repoRoot = resolveRepoRoot();
  let isolatedDbPath = null;
  let prodCreatedProjectsFile = null;
  const qaDistKeyBase = options.useIsolatedDb ? `${options.mode}-${Date.now()}-${process.pid}` : null;
  const qaDistKeys = [];
  const qaTsconfigSnapshot = options.useIsolatedDb ? readQaTsconfigSnapshot({ repoRoot }) : null;
  let exitCode = 0;

  try {
    ensureQaE2EDependencies({
      repoRoot,
      useIsolatedDb: options.useIsolatedDb,
    });

    if (options.useIsolatedDb) {
      const copyResult = prepareIsolatedDb({
        repoRoot,
        mode: options.mode,
      });
      isolatedDbPath = copyResult.targetDbPath;
      if (copyResult.sourceKind === "bootstrap") {
        console.log("[qa-e2e-isolated] Source DB missing, bootstrapped fresh QA schema.");
      }
      console.log(`[qa-e2e-isolated] Isolated DB: ${copyResult.targetDbPath}`);
      console.log(`[qa-e2e-isolated] Sidecars copied: ${copyResult.copiedSidecars.join(", ") || "none"}`);
    } else {
      console.log("[qa-e2e-isolated] Running in prod mode without local DB copy.");
      prodCreatedProjectsFile = createProdCreatedProjectsRegistryPath({ repoRoot });
    }

    const playwrightRuns = resolvePlaywrightRuns(options);
    for (let runIndex = 0; runIndex < playwrightRuns.length; runIndex += 1) {
      const playwrightRun = playwrightRuns[runIndex];
      const runtime = options.useIsolatedDb ? await resolveIsolatedLocalRuntime() : null;
      const qaDistKey = qaDistKeyBase ? `${qaDistKeyBase}-${runIndex + 1}` : null;
      if (qaDistKey) qaDistKeys.push(qaDistKey);
      if (runtime) {
        console.log(`[qa-e2e-isolated] Frontend URL: ${runtime.baseUrl}`);
        console.log(`[qa-e2e-isolated] Backend origin: ${runtime.backendOrigin}`);
      }
      exitCode = runPlaywright({
        repoRoot,
        options,
        run: playwrightRun,
        dbPath: isolatedDbPath,
        runtime,
        qaDistKey,
        createdProjectsFile: prodCreatedProjectsFile,
      });
      if (exitCode !== 0) break;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[qa-e2e-isolated] ${message}`);
    exitCode = 1;
  }

  if (options.mode === "prod") {
    try {
      runQaCleanupByRegistry({
        repoRoot,
        baseUrl: options.baseUrl,
        projectIdFile: prodCreatedProjectsFile,
        phase: "post-run",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[qa-e2e-isolated] ${message}`);
      exitCode = 1;
    }
  }

  if (isolatedDbPath) {
    const cleanupErrors = cleanupIsolatedDb(isolatedDbPath);
    if (cleanupErrors.length > 0) {
      console.error("[qa-e2e-isolated] Failed to cleanup isolated DB files:");
      cleanupErrors.forEach((entry) => console.error(`- ${entry}`));
      exitCode = 1;
    }
  }

  if (options.useIsolatedDb) {
    const cleanupErrors = qaDistKeys.flatMap((qaDistKey) =>
      cleanupQaNextArtifacts({ repoRoot, mode: qaDistKey })
    );
    if (cleanupErrors.length > 0) {
      console.error("[qa-e2e-isolated] Failed to cleanup isolated Next artifacts:");
      cleanupErrors.forEach((entry) => console.error(`- ${entry}`));
      exitCode = 1;
    }

    try {
      const tsconfigStatus = restoreQaGeneratedTsconfig({
        repoRoot,
        qaDistKey: qaDistKeys,
        baselineSource: qaTsconfigSnapshot?.source ?? null,
      });
      if (tsconfigStatus === "restored") {
        console.log("[qa-e2e-isolated] Restored generated tsconfig include paths.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[qa-e2e-isolated] ${message}`);
      exitCode = 1;
    }
  }

  if (prodCreatedProjectsFile && fs.existsSync(prodCreatedProjectsFile)) {
    try {
      fs.rmSync(prodCreatedProjectsFile, { force: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[qa-e2e-isolated] Failed to remove prod QA registry: ${message}`);
      exitCode = 1;
    }
  }

  process.exit(exitCode);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[qa-e2e-isolated] ${message}`);
    process.exit(1);
  });
}

export {
  allocateLocalPort,
  bootstrapFreshDb,
  buildPlaywrightRunEnv,
  buildRunnerEnv,
  cleanupIsolatedDb,
  createIsolatedDbTargetPath,
  normalizeBaseUrl,
  parseArgs,
  prepareIsolatedDb,
  resolveIsolatedLocalRuntime,
  resolvePlaywrightRuns,
  resolveRunOptions,
  resolveSpecFiles,
  shouldUseIsolatedDb,
};
