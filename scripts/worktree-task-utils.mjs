import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CYRILLIC_TO_LATIN = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

const COMMIT_VERSION_PATTERN = /\b(Ver\.|MVP)\s+(\d+(?:\.\d+)?)/i;
export const COMMIT_MESSAGE_PREFIX = "Ver.";
const POST_MVP_START_VERSION = 4.0;
const DOC_ONLY_PATH_PATTERN = /^(Docs\/|plans\/|research\/|\.memory-bank\/|AGENTS\.md$|CODEX_MEMORY\.md$|\.cursorrules$|README\.md$)/i;
export const TASK_HISTORY_PATH = "Docs/task-history.md";

export const toIsoDateTime = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
};

export const createTaskId = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  const randomSuffix = crypto.randomBytes(2).toString("hex");
  return `${year}${month}${day}-${hours}${minutes}${seconds}-${randomSuffix}`;
};

export const transliterateCyrillic = (value) => {
  return value
    .toLowerCase()
    .split("")
    .map((char) => CYRILLIC_TO_LATIN[char] ?? char)
    .join("");
};

export const slugifyTaskTitle = (title, maxLength = 48, fallback = "task") => {
  const normalized = transliterateCyrillic(String(title ?? ""))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  const normalizedFallback = transliterateCyrillic(String(fallback ?? "task"))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  const safeFallback = normalizedFallback.length > 0 ? normalizedFallback : "task";
  const value = normalized.length > 0 ? normalized : safeFallback;
  return value.slice(0, maxLength).replace(/-+$/g, "") || safeFallback;
};

export const encodeBranchName = (branchName) => encodeURIComponent(branchName);
const MANAGED_TASK_CONTAINER_ID_PATTERN = /^\d{8}-\d{6}-[a-f0-9]{4}$/i;
export const TASK_CONTAINER_METADATA_ENTRY_PATTERN = /^(?:\.DS_Store|\.localized|Icon\r|\._.+)$/u;

export const resolveManagedWorktreesRoot = () => {
  return path.join(os.homedir(), ".codex", "worktrees");
};

export const buildTaskWorktreeFolderName = ({
  repoRoot,
  title,
  slug = "",
  maxProjectLength = 32,
  maxTaskLength = 48,
  maxLength = 96,
}) => {
  const projectName = slugifyTaskTitle(path.basename(path.resolve(repoRoot || ".")), maxProjectLength, "project");
  const taskName = slugifyTaskTitle(slug || title, maxTaskLength, "task");
  const combined = `${projectName}-${taskName}`.replace(/-{2,}/g, "-");
  return combined.slice(0, maxLength).replace(/-+$/g, "") || `${projectName}-task`;
};

export const buildTaskWorktreePath = ({
  repoRoot,
  taskId,
  title,
  slug = "",
  worktreesRoot = resolveManagedWorktreesRoot(),
}) => {
  return path.join(worktreesRoot, String(taskId || "").trim(), buildTaskWorktreeFolderName({
    repoRoot,
    title,
    slug,
  }));
};

export const resolveTaskWorktreeContainerPath = ({
  worktreePath,
  taskId,
  worktreesRoot = resolveManagedWorktreesRoot(),
}) => {
  const normalizedTaskId = String(taskId || "").trim();
  const normalizedWorktreePath = path.resolve(String(worktreePath || ""));
  const containerPath = path.dirname(normalizedWorktreePath);
  const expectedContainerPath = path.join(worktreesRoot, normalizedTaskId);
  return {
    containerPath,
    isManagedContainer:
      normalizedTaskId.length > 0 &&
      path.resolve(containerPath) === path.resolve(expectedContainerPath),
  };
};

const pruneEffectivelyEmptyDirectory = (directoryPath) => {
  if (!fs.existsSync(directoryPath)) {
    return {
      removed: false,
      reason: "container_missing",
      remainingEntries: [],
      ignoredEntries: [],
    };
  }

  const entries = fs.readdirSync(directoryPath, { withFileTypes: true });
  const ignoredEntries = [];
  const remainingEntries = [];

  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      const nestedResult = pruneEffectivelyEmptyDirectory(entryPath);
      if (fs.existsSync(entryPath)) {
        remainingEntries.push(entry.name);
      } else {
        ignoredEntries.push(...nestedResult.ignoredEntries.map((name) => `${entry.name}/${name}`));
      }
      continue;
    }

    if (entry.isFile() && TASK_CONTAINER_METADATA_ENTRY_PATTERN.test(entry.name)) {
      fs.rmSync(entryPath, { force: true });
      ignoredEntries.push(entry.name);
      continue;
    }

    remainingEntries.push(entry.name);
  }

  if (remainingEntries.length > 0) {
    return {
      removed: false,
      reason: "container_not_empty",
      remainingEntries,
      ignoredEntries,
    };
  }

  fs.rmdirSync(directoryPath);
  return {
    removed: true,
    reason: null,
    remainingEntries: [],
    ignoredEntries,
  };
};

export const removeTaskWorktreeContainer = ({
  worktreePath,
  taskId,
  worktreesRoot = resolveManagedWorktreesRoot(),
}) => {
  const { containerPath, isManagedContainer } = resolveTaskWorktreeContainerPath({
    worktreePath,
    taskId,
    worktreesRoot,
  });

  if (!isManagedContainer) {
    return {
      removed: false,
      reason: "not_managed_task_container",
      containerPath,
      remainingEntries: [],
    };
  }

  if (!fs.existsSync(containerPath)) {
    return {
      removed: false,
      reason: "container_missing",
      containerPath,
      remainingEntries: [],
    };
  }

  const result = pruneEffectivelyEmptyDirectory(containerPath);
  return {
    ...result,
    containerPath,
  };
};

export const pruneEmptyManagedTaskContainers = ({
  worktreesRoot = resolveManagedWorktreesRoot(),
} = {}) => {
  if (!fs.existsSync(worktreesRoot)) {
    return {
      removedTaskIds: [],
      removedContainerPaths: [],
      skipped: [],
    };
  }

  const removedTaskIds = [];
  const removedContainerPaths = [];
  const skipped = [];

  for (const entry of fs.readdirSync(worktreesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !MANAGED_TASK_CONTAINER_ID_PATTERN.test(entry.name)) {
      continue;
    }

    const containerPath = path.join(worktreesRoot, entry.name);
    const result = pruneEffectivelyEmptyDirectory(containerPath);
    if (result.removed) {
      removedTaskIds.push(entry.name);
      removedContainerPaths.push(containerPath);
      continue;
    }

    skipped.push({
      taskId: entry.name,
      containerPath,
      reason: result.reason,
      remainingEntries: result.remainingEntries,
      ignoredEntries: result.ignoredEntries,
    });
  }

  return {
    removedTaskIds,
    removedContainerPaths,
    skipped,
  };
};

export const parseCommitVersionFromLine = (line) => {
  if (!line) {
    return null;
  }
  const match = line.match(COMMIT_VERSION_PATTERN);
  if (!match) {
    return null;
  }
  const parsed = Number.parseFloat(match[2]);
  if (Number.isNaN(parsed)) {
    return null;
  }
  return {
    prefix: match[1],
    version: parsed,
  };
};

export const formatCommitVersion = (versionNumber) => {
  return versionNumber.toFixed(2);
};

export const nextCommitVersionFromLogLine = (line) => {
  const parsed = parseCommitVersionFromLine(line);
  if (!parsed) {
    return formatCommitVersion(POST_MVP_START_VERSION);
  }
  if (parsed.prefix.toLowerCase() !== COMMIT_MESSAGE_PREFIX.toLowerCase()) {
    return formatCommitVersion(POST_MVP_START_VERSION);
  }
  const current = parsed.version;
  const incremented = Math.round((current + 0.01) * 100) / 100;
  return formatCommitVersion(incremented);
};

export const inferCommitType = ({ title, changedFiles }) => {
  const normalizedTitle = (title ?? "").toLowerCase();
  const files = Array.isArray(changedFiles) ? changedFiles : [];
  const docOnly = files.length > 0 && files.every((filePath) => DOC_ONLY_PATH_PATTERN.test(filePath));

  if (docOnly) {
    return "docs";
  }

  if (/\bfix\b|bug|ошиб|исправ/i.test(normalizedTitle)) {
    return "fix";
  }
  if (/refactor|рефактор/i.test(normalizedTitle)) {
    return "refactor";
  }
  if (/docs?|документ/i.test(normalizedTitle)) {
    return "docs";
  }
  return "feat";
};

const DEFAULT_DESCRIPTION_BY_TYPE = {
  feat: "implement task scope changes",
  fix: "fix task implementation issues",
  docs: "update task documentation and logs",
  refactor: "refactor task implementation flow",
};

export const inferCommitDescription = ({ type, title }) => {
  const normalizedTitle = (title ?? "").toLowerCase();
  const asciiWords = normalizedTitle
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1);

  if (asciiWords.length >= 3) {
    return asciiWords.slice(0, 7).join(" ");
  }

  const normalizedType = ["feat", "fix", "docs", "refactor"].includes(type) ? type : "feat";
  return DEFAULT_DESCRIPTION_BY_TYPE[normalizedType];
};

/**
 * @param {string} rawPath
 * @returns {string}
 */
const normalizePorcelainPath = (rawPath) => {
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return "";
  }

  const unquoted =
    trimmed.startsWith("\"") && trimmed.endsWith("\"")
      ? trimmed.slice(1, -1).replaceAll('\\"', '"')
      : trimmed;

  return unquoted.replace(/\\/g, "/");
};

/**
 * @param {string | null | undefined} statusOutput
 * @returns {string}
 */
export const normalizePorcelainStatusOutput = (statusOutput) => {
  return (statusOutput ?? "")
    .replaceAll("\r\n", "\n")
    .replace(/\n+$/g, "");
};

/**
 * @param {string | null | undefined} statusOutput
 * @returns {Array<{
 *   raw: string;
 *   indexStatus: string;
 *   worktreeStatus: string;
 *   path: string;
 *   originalPath: string | null;
 *   isUntracked: boolean;
 *   hasStagedChange: boolean;
 *   hasUnstagedChange: boolean;
 * }>}
 */
export const parsePorcelainStatusEntries = (statusOutput) => {
  return normalizePorcelainStatusOutput(statusOutput)
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length >= 3)
    .map((line) => {
      const indexStatus = line[0] ?? " ";
      const worktreeStatus = line[1] ?? " ";
      const payload = line.slice(3).trim();
      const renameParts = payload.includes("->")
        ? payload.split("->").map((part) => normalizePorcelainPath(part)).filter(Boolean)
        : null;
      const originalPath = renameParts && renameParts.length > 1 ? renameParts[0] : null;
      const path = renameParts?.at(-1) ?? normalizePorcelainPath(payload);
      const isUntracked = indexStatus === "?" && worktreeStatus === "?";

      return {
        raw: line,
        indexStatus,
        worktreeStatus,
        path,
        originalPath,
        isUntracked,
        hasStagedChange: !isUntracked && indexStatus !== " ",
        hasUnstagedChange: !isUntracked && worktreeStatus !== " ",
      };
    })
    .filter((entry) => entry.path.length > 0);
};

/**
 * @param {string | null | undefined} statusOutput
 * @returns {string[]}
 */
export const parseChangedFilesFromPorcelain = (statusOutput) => {
  return parsePorcelainStatusEntries(statusOutput).map((entry) => entry.path);
};

/**
 * @param {{ statusOutput?: string | null; allowedFiles?: string[] }} params
 * @returns {{ changedFiles: string[]; allowedDirtyFiles: string[]; blockingFiles: string[] }}
 */
export const splitDirtyFilesByAllowlist = ({ statusOutput, allowedFiles = [] }) => {
  const changedFiles = parseChangedFilesFromPorcelain(statusOutput);
  const allowSet = new Set(allowedFiles.map((filePath) => filePath.replace(/\\/g, "/")));
  const blockingFiles = changedFiles.filter((filePath) => !allowSet.has(filePath));
  const allowedDirtyFiles = changedFiles.filter((filePath) => allowSet.has(filePath));

  return {
    changedFiles,
    allowedDirtyFiles,
    blockingFiles,
  };
};

const normalizeHistoryValue = (value) => {
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (value && typeof value === "object") {
    return JSON.stringify(value);
  }
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  return String(value);
};

export const formatHistoryEventBlock = ({ eventName, timestamp, fields }) => {
  const lines = [`### ${eventName} — ${timestamp}`];
  const entries = Object.entries(fields ?? {});

  for (const [key, value] of entries) {
    lines.push(`- ${key}: ${normalizeHistoryValue(value)}`);
  }

  return `${lines.join("\n")}\n`;
};

export const formatTaskSectionHeader = ({
  taskId,
  title,
  branch,
  worktreePath,
  createdAt,
  baseRef,
  startedSha,
}) => {
  return [
    `## Task ${taskId} — ${title}`,
    `<!-- TASK:${taskId} -->`,
    `- Task ID: \`${taskId}\``,
    `- Title: ${title}`,
    `- Branch: \`${branch}\``,
    `- Worktree Path: \`${worktreePath}\``,
    `- Created At: ${createdAt}`,
    `- Base Ref: \`${baseRef}\``,
    `- Start SHA: \`${startedSha}\``,
    "",
  ].join("\n");
};
