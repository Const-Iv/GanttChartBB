const LOCAL_QA_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);
const DEFAULT_LOCAL_QA_BASE_URL = "http://127.0.0.1:3000/gant";
const CURRENT_QA_PREFIX = "Codex QA ";
const CURRENT_QA_PROJECT_ID_PREFIX = "codex-qa-project-";
const LEGACY_QA_PATTERNS = [/^QA project\b/i, /^QA debug\b/i];

export const normalizeQaBaseUrl = (value, fallback = DEFAULT_LOCAL_QA_BASE_URL) => {
  const raw = String(value ?? "").trim() || fallback;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(withScheme);
  return parsed.toString().replace(/\/+$/, "");
};

export const isLocalQaBaseUrl = (value) => {
  const parsed = new URL(normalizeQaBaseUrl(value));
  return LOCAL_QA_HOSTNAMES.has(parsed.hostname);
};

export const isQaProjectName = (name, options = {}) => {
  const includeLegacy = options.includeLegacy === true;
  const normalized = typeof name === "string" ? name.trim() : "";
  if (!normalized) {
    return false;
  }
  if (normalized.startsWith(CURRENT_QA_PREFIX)) {
    return true;
  }
  if (!includeLegacy) {
    return false;
  }
  return LEGACY_QA_PATTERNS.some((pattern) => pattern.test(normalized));
};

export const createQaProjectName = (options = {}) => {
  const label = String(options.label ?? "project").trim() || "project";
  const now = options.now ?? Date.now();
  const randomFactory = typeof options.random === "function" ? options.random : Math.random;
  const suffix = randomFactory().toString(36).slice(2, 7) || "qa";
  return `${CURRENT_QA_PREFIX}${label} ${now}-${suffix}`;
};

export const isQaProjectId = (value) => {
  const normalized = typeof value === "string" ? value.trim() : "";
  return normalized.startsWith(CURRENT_QA_PROJECT_ID_PREFIX);
};

export const createQaProjectId = (options = {}) => {
  const now = options.now ?? Date.now();
  const randomFactory = typeof options.random === "function" ? options.random : Math.random;
  const suffix = randomFactory().toString(36).slice(2, 8) || "qa";
  return `${CURRENT_QA_PROJECT_ID_PREFIX}${now}-${suffix}`;
};

export const assertQaWorkspaceSafety = (options = {}) => {
  const baseUrl = options.baseUrl ?? process.env.QA_BASE_URL;
  const qaDbPath = options.qaDbPath ?? process.env.QA_E2E_DB_PATH ?? null;
  if (qaDbPath) {
    return;
  }
  if (!isLocalQaBaseUrl(baseUrl)) {
    return;
  }
  throw new Error(
    "Локальный Playwright QA, который создает временные проекты, запрещен без isolated DB. Используйте `npm run qa:smoke:pr`, `npm run qa:e2e:nightly` или задайте `QA_E2E_DB_PATH`."
  );
};

export {
  CURRENT_QA_PREFIX,
  CURRENT_QA_PROJECT_ID_PREFIX,
  DEFAULT_LOCAL_QA_BASE_URL,
  LEGACY_QA_PATTERNS,
  LOCAL_QA_HOSTNAMES,
};
