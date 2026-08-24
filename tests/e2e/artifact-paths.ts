import path from "node:path";

export const BROWSER_ORACLE_ARTIFACT_ROOT = ".agent-optimization/outputs/browser-oracles";
const UNIFIED_ADAPTIVE_OPTIMIZER_DIR = "unified-adaptive-optimizer";
const DEFAULT_RUN_KEY = "local";
const DEFAULT_ARTIFACT_FILE_NAME = "artifact.png";

type BrowserOracleEnvironment = {
  QA_E2E_DIST_KEY?: string;
  QA_E2E_MODE?: string;
};

const normalizePathSegment = (value: string, fallback: string) => {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();

  if (!normalized) {
    return fallback;
  }

  const baseName = path.basename(normalized);
  const sanitized = baseName
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "");

  return sanitized || fallback;
};

const normalizeArtifactFileName = (fileName: string) => {
  const sanitized = normalizePathSegment(path.basename(String(fileName ?? "")), DEFAULT_ARTIFACT_FILE_NAME);
  return sanitized.endsWith(".png") ? sanitized : `${sanitized}.png`;
};

export const resolveBrowserOracleRunKey = (
  env: BrowserOracleEnvironment = process.env as BrowserOracleEnvironment,
  pid: number = process.pid,
) => {
  const runKey = normalizePathSegment(env.QA_E2E_DIST_KEY ?? "", "");
  if (runKey) {
    return runKey;
  }

  const mode = normalizePathSegment(env.QA_E2E_MODE ?? "", DEFAULT_RUN_KEY);
  return normalizePathSegment(`${mode}-${pid}`, `${DEFAULT_RUN_KEY}-${pid}`);
};

export const buildBrowserOracleArtifactPath = (
  fileName: string,
  env: BrowserOracleEnvironment = process.env as BrowserOracleEnvironment,
  pid: number = process.pid,
) =>
  path.join(
    BROWSER_ORACLE_ARTIFACT_ROOT,
    resolveBrowserOracleRunKey(env, pid),
    UNIFIED_ADAPTIVE_OPTIMIZER_DIR,
    normalizeArtifactFileName(fileName),
  );
