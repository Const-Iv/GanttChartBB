import fs from "node:fs";
import path from "node:path";

export const TRIZ_STATUS = {
  NOT_NEEDED: "not_needed",
  REQUIRED: "required",
  APPLIED: "applied",
};

export const TRIZ_TRIGGER_REASONS = {
  QA_REPEAT_STAGE: "qa_repeat_stage",
  QA_CHUNK_EXHAUSTED: "qa_chunk_exhausted",
  CROSS_MODULE_CONFLICT: "cross_module_conflict",
  HISTORICAL_RECURRENCE: "historical_recurrence",
};

const TOKEN_STOP_WORDS = new Set([
  "task",
  "tasks",
  "plan",
  "plans",
  "docs",
  "doc",
  "file",
  "files",
  "main",
  "page",
  "index",
  "history",
  "change",
  "changes",
  "log",
  "script",
  "scripts",
  "test",
  "tests",
  "src",
  "backend",
  "frontend",
  "core",
  "module",
  "modules",
  "mode",
  "feature",
  "fix",
  "refactor",
  "update",
  "данные",
  "задача",
  "задачи",
  "файл",
  "файлы",
  "правило",
  "правила",
  "план",
  "планы",
  "изменение",
  "изменения",
  "лог",
  "скрипт",
  "скрипты",
  "тест",
  "тесты",
]);

const ensureArray = (value) => (Array.isArray(value) ? value : []);

const normalizePath = (value) => (value ?? "").replace(/\\/g, "/").replace(/^\.\//, "");

const normalizeToken = (value) =>
  (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9а-яё_-]/gi, "")
    .replace(/[_-]+/g, "")
    .trim();

const isFailStatus = (value) => String(value ?? "").toUpperCase() === "FAIL";

const extractFirstFailedStage = (attempt) => {
  if (!attempt || typeof attempt !== "object") {
    return null;
  }
  if (typeof attempt.firstFailedStage === "string" && attempt.firstFailedStage.length > 0) {
    return attempt.firstFailedStage;
  }
  if (Array.isArray(attempt.failedStages) && attempt.failedStages.length > 0) {
    return attempt.failedStages[0] ?? null;
  }
  if (attempt.qaSummary && typeof attempt.qaSummary === "object") {
    if (typeof attempt.qaSummary.firstFailedStage === "string") {
      return attempt.qaSummary.firstFailedStage;
    }
    if (Array.isArray(attempt.qaSummary.failedStageKeys) && attempt.qaSummary.failedStageKeys.length > 0) {
      return attempt.qaSummary.failedStageKeys[0] ?? null;
    }
  }
  return null;
};

const toReasonSet = (value) => new Set(ensureArray(value).map((item) => String(item)));

export const classifyImpactZones = (changedFiles) => {
  const zones = new Set();

  for (const rawFilePath of ensureArray(changedFiles)) {
    const filePath = normalizePath(rawFilePath);

    if (
      filePath.startsWith("backend/src/routes/") ||
      filePath === "backend/src/index.js" ||
      filePath === "src/lib/api.ts" ||
      filePath.startsWith("backend/tests/contracts/")
    ) {
      zones.add("api");
      continue;
    }

    if (
      filePath.startsWith("src/app/") ||
      filePath.startsWith("src/components/") ||
      filePath.startsWith("public/") ||
      filePath.startsWith("Brandbook/")
    ) {
      zones.add("ui");
      continue;
    }

    if (
      filePath.startsWith("src/lib/") ||
      filePath.startsWith("backend/src/") ||
      filePath.startsWith("scripts/") ||
      filePath.startsWith("tests/")
    ) {
      zones.add("core");
    }
  }

  return Array.from(zones).sort();
};

export const detectCrossModuleConflict = (changedFiles) => {
  const zones = classifyImpactZones(changedFiles);
  if (zones.length < 2) {
    return null;
  }

  return {
    zones,
    zoneCount: zones.length,
  };
};

export const detectQaRepeatStage = (qaAttempts, minRepeats = 2) => {
  const attempts = ensureArray(qaAttempts);
  if (attempts.length < minRepeats) {
    return null;
  }

  let repeatedStage = null;
  let repeatCount = 0;

  for (let index = attempts.length - 1; index >= 0; index -= 1) {
    const attempt = attempts[index];
    if (!isFailStatus(attempt?.status)) {
      break;
    }

    const stage = extractFirstFailedStage(attempt);
    if (!stage) {
      break;
    }

    if (repeatedStage === null) {
      repeatedStage = stage;
      repeatCount = 1;
      continue;
    }

    if (stage !== repeatedStage) {
      break;
    }

    repeatCount += 1;
  }

  if (!repeatedStage || repeatCount < minRepeats) {
    return null;
  }

  return {
    stage: repeatedStage,
    repeatCount,
  };
};

export const detectQaChunkExhausted = ({ chunkAttempts, qaPassed, minChunkSize = 3 }) => {
  if (qaPassed) {
    return null;
  }

  const attempts = ensureArray(chunkAttempts);
  if (attempts.length < minChunkSize) {
    return null;
  }

  const allFailed = attempts.every((attempt) => isFailStatus(attempt?.status));
  if (!allFailed) {
    return null;
  }

  return {
    attempts: attempts.length,
    minChunkSize,
  };
};

const extractTextTokens = (value) => {
  return String(value ?? "")
    .toLowerCase()
    .split(/[^a-z0-9а-яё]+/i)
    .map((token) => normalizeToken(token))
    .filter((token) => token.length >= 5 && !TOKEN_STOP_WORDS.has(token));
};

const buildSearchTokens = ({ title, changedFiles }) => {
  const tokenSet = new Set(extractTextTokens(title));

  for (const rawPath of ensureArray(changedFiles)) {
    const normalized = normalizePath(rawPath);
    const parts = normalized.split("/").filter((part) => part.length > 0);

    for (const part of parts) {
      const base = part.replace(/\.[^.]+$/g, "");
      const token = normalizeToken(base);
      if (token.length >= 5 && !TOKEN_STOP_WORDS.has(token)) {
        tokenSet.add(token);
      }
    }
  }

  return Array.from(tokenSet).slice(0, 30);
};

const readFileLowerCase = (filePath) => {
  if (!fs.existsSync(filePath)) {
    return "";
  }
  try {
    return fs.readFileSync(filePath, "utf8").toLowerCase();
  } catch {
    return "";
  }
};

const listPlanFiles = (repoRoot) => {
  const plansDir = path.join(repoRoot, "plans");
  if (!fs.existsSync(plansDir)) {
    return [];
  }

  const entries = fs.readdirSync(plansDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.endsWith(".md"))
    .filter((name) => !name.startsWith("_"))
    .map((name) => path.join(plansDir, name));
};

export const detectHistoricalRecurrence = ({ repoRoot, title, changedFiles, maxMatches = 5 }) => {
  if (!repoRoot) {
    return {
      matched: false,
      tokens: [],
      matches: [],
    };
  }

  const tokens = buildSearchTokens({ title, changedFiles });
  if (tokens.length === 0) {
    return {
      matched: false,
      tokens,
      matches: [],
    };
  }

  const matches = [];
  const sourceFiles = [
    ...listPlanFiles(repoRoot),
    path.join(repoRoot, "Docs", "qa-implementation-log.md"),
    path.join(repoRoot, "Docs", "change-ledger.md"),
  ];

  for (const sourcePath of sourceFiles) {
    const sourceContent = readFileLowerCase(sourcePath);
    if (sourceContent.length === 0) {
      continue;
    }

    for (const token of tokens) {
      if (!sourceContent.includes(token)) {
        continue;
      }

      matches.push({
        source: normalizePath(path.relative(repoRoot, sourcePath)),
        token,
      });
      break;
    }

    if (matches.length >= maxMatches) {
      break;
    }
  }

  return {
    matched: matches.length > 0,
    tokens,
    matches,
  };
};

export const evaluateTrizTriggers = ({
  repoRoot,
  title,
  changedFiles,
  qaAttempts,
  chunkAttempts,
  qaPassed,
}) => {
  const reasons = [];
  const details = {};

  const crossModuleConflict = detectCrossModuleConflict(changedFiles);
  if (crossModuleConflict) {
    reasons.push(TRIZ_TRIGGER_REASONS.CROSS_MODULE_CONFLICT);
    details.crossModuleConflict = crossModuleConflict;
  }

  const qaRepeatStage = detectQaRepeatStage(qaAttempts);
  if (qaRepeatStage) {
    reasons.push(TRIZ_TRIGGER_REASONS.QA_REPEAT_STAGE);
    details.qaRepeatStage = qaRepeatStage;
  }

  const qaChunkExhausted = detectQaChunkExhausted({
    chunkAttempts,
    qaPassed,
  });
  if (qaChunkExhausted) {
    reasons.push(TRIZ_TRIGGER_REASONS.QA_CHUNK_EXHAUSTED);
    details.qaChunkExhausted = qaChunkExhausted;
  }

  const historicalRecurrence = detectHistoricalRecurrence({
    repoRoot,
    title,
    changedFiles,
  });
  if (historicalRecurrence.matched) {
    reasons.push(TRIZ_TRIGGER_REASONS.HISTORICAL_RECURRENCE);
    details.historicalRecurrence = historicalRecurrence;
  }

  return {
    reasons,
    details,
  };
};

export const ensureTrizDefaults = (state) => {
  const next = state;

  if (!Object.hasOwn(next, "trizStatus")) {
    next.trizStatus = TRIZ_STATUS.NOT_NEEDED;
  }
  if (!Array.isArray(next.trizTriggerReasons)) {
    next.trizTriggerReasons = [];
  }
  if (!Object.hasOwn(next, "trizTriggeredAt")) {
    next.trizTriggeredAt = null;
  }
  if (!Object.hasOwn(next, "trizLastAppliedAt")) {
    next.trizLastAppliedAt = null;
  }
  if (!Object.hasOwn(next, "trizLastSummary")) {
    next.trizLastSummary = null;
  }

  return next;
};

export const markTrizRequired = ({ state, reasons, timestamp, summary }) => {
  ensureTrizDefaults(state);

  const reasonSet = toReasonSet(state.trizTriggerReasons);
  const newReasons = [];
  for (const reason of ensureArray(reasons)) {
    const normalizedReason = String(reason);
    if (reasonSet.has(normalizedReason)) {
      continue;
    }
    reasonSet.add(normalizedReason);
    newReasons.push(normalizedReason);
  }

  state.trizTriggerReasons = Array.from(reasonSet);
  if (state.trizStatus !== TRIZ_STATUS.APPLIED) {
    state.trizStatus = TRIZ_STATUS.REQUIRED;
  }
  state.trizTriggeredAt = timestamp;
  if (summary) {
    state.trizLastSummary = String(summary);
  }

  return {
    newReasons,
    allReasons: state.trizTriggerReasons,
  };
};

export const markTrizApplied = ({ state, timestamp, summary }) => {
  ensureTrizDefaults(state);
  state.trizStatus = TRIZ_STATUS.APPLIED;
  state.trizLastAppliedAt = timestamp;
  if (summary) {
    state.trizLastSummary = String(summary);
  }
  return state;
};

const ensureTrizUsageLogFile = (repoRoot) => {
  const logPath = path.join(repoRoot, "Docs", "triz-usage-log.md");
  if (fs.existsSync(logPath)) {
    return logPath;
  }

  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  fs.writeFileSync(
    logPath,
    "# TRIZ Usage Log\n\nЖурнал срабатываний TRIZ-триггеров и зафиксированных TRIZ-решений.\n\n",
    "utf8",
  );

  return logPath;
};

const stringifyValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(", ") : "-";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
};

/** @param {{repoRoot: string; timestamp: string; taskId: string; branch: string; title: string; eventName: string; status: string; reasons: string[]; summary: string; details: unknown; writeEntry?: ((content: string) => string) | null}} input */
export const appendTrizUsageLog = ({
  repoRoot,
  timestamp,
  taskId,
  branch,
  title,
  eventName,
  status,
  reasons,
  summary,
  details,
  writeEntry = null,
}) => {
  const lines = [
    `## ${timestamp} — ${eventName}`,
    `- Task ID: ${stringifyValue(taskId)}`,
    `- Branch: ${stringifyValue(branch)}`,
    `- Title: ${stringifyValue(title)}`,
    `- Status: ${stringifyValue(status)}`,
    `- Reasons: ${stringifyValue(reasons)}`,
    `- Summary: ${stringifyValue(summary)}`,
    `- Details: ${stringifyValue(details)}`,
    "",
  ];

  const entry = `${lines.join("\n")}\n`;
  if (writeEntry) return writeEntry(entry);
  const logPath = ensureTrizUsageLogFile(repoRoot);
  fs.appendFileSync(logPath, entry, "utf8");
  return logPath;
};
