#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { toIsoDateTime } from "./worktree-task-utils.mjs";
import { collectTaskHistoryFromRuntime, resolveHistoryPath } from "./worktree-history.mjs";

const TEMPLATE_PLAN_FILES = new Set(["_template.md", "_feature_template.md", "_bugfix_template.md"]);
const LEDGER_DIR_SEGMENTS = ["codex-task-pipeline", "ledger"];
const LEDGER_INDEX_FILE = "index.json";
const DEFAULT_LIST_LIMIT = 30;
const UNKNOWN_VALUE = "unknown";

const normalizeSpaces = (value) => value.replace(/\s+/g, " ").trim();

const normalizeKey = (value) => {
  return value
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_а-яё-]/gi, "")
    .replace(/-/g, "_");
};

const normalizePath = (value) => value.replace(/\\/g, "/").replace(/^\.\//, "");

const toRepoRelativePath = (repoRoot, absolutePath) => {
  const relative = path.relative(repoRoot, absolutePath);
  return normalizePath(relative);
};

const parseBooleanFlag = (value) => value === true || value === "true" || value === "1";

const isShortSha = (value) => /^[0-9a-f]{7,40}$/i.test(value);

const runCommand = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
    maxBuffer: options.maxBuffer ?? 64 * 1024 * 1024,
    env: process.env,
  });

  if (result.error) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (options.allowFailure) {
    return result;
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed (${result.status}): ${result.stderr.trim()}`);
  }
  return result;
};

const runGit = (repoRoot, args, options = {}) => {
  return runCommand("git", args, {
    cwd: repoRoot,
    allowFailure: options.allowFailure,
    stdio: options.stdio,
  });
};

export const resolveRepoRoot = (cwd = process.cwd()) => {
  const result = runCommand("git", ["rev-parse", "--show-toplevel"], {
    cwd,
  });
  return result.stdout.trim();
};

export const resolveGitCommonDir = (repoRoot) => {
  const result = runGit(repoRoot, ["rev-parse", "--git-common-dir"]);
  const raw = result.stdout.trim();
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
};

export const resolveLedgerIndexPath = ({ commonDir }) => {
  return path.join(commonDir, ...LEDGER_DIR_SEGMENTS, LEDGER_INDEX_FILE);
};

const ensureParentDir = (filePath) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
};

const writeJson = (filePath, payload) => {
  ensureParentDir(filePath);
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
};

const readFileIfExists = (filePath) => {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return fs.readFileSync(filePath, "utf8");
};

const parseDateToEpoch = (value) => {
  if (!value) {
    return Number.NaN;
  }

  const normalized = String(value)
    .trim()
    .replace(/\s+MSK$/i, " +03:00")
    .replace(/\s+UTC$/i, " +00:00");

  const direct = Date.parse(normalized);
  if (!Number.isNaN(direct)) {
    return direct;
  }

  const isoLike = normalized.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?::\d{2})?$/);
  if (isoLike) {
    const fallback = Date.parse(`${isoLike[1]}T${isoLike[2]}:00`);
    if (!Number.isNaN(fallback)) {
      return fallback;
    }
  }

  const dateOnly = normalized.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnly) {
    const fallback = Date.parse(`${dateOnly[1]}T00:00:00`);
    if (!Number.isNaN(fallback)) {
      return fallback;
    }
  }

  return Number.NaN;
};

const formatDateForOutput = (value) => {
  if (!value) {
    return null;
  }
  const epoch = parseDateToEpoch(value);
  if (Number.isNaN(epoch)) {
    return String(value);
  }
  return toIsoDateTime(new Date(epoch));
};

const formatDateForMarkdown = (value) => {
  if (!value) {
    return "-";
  }
  const formatted = formatDateForOutput(value);
  return formatted || "-";
};

const scoreTextIntersection = (tokens, message) => {
  if (tokens.length === 0 || !message) {
    return 0;
  }
  const normalized = message.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (normalized.includes(token)) {
      score += 1;
    }
  }
  return score;
};

const normalizePlanStatus = (content) => {
  if (/- \[x\] Завершено/m.test(content)) {
    return "completed";
  }
  if (/- \[x\] В процессе/m.test(content)) {
    return "in_progress";
  }
  if (/- \[x\] Не начато/m.test(content)) {
    return "not_started";
  }
  return UNKNOWN_VALUE;
};

const normalizeTaskKind = (typeValue, titleValue = "") => {
  const source = `${typeValue ?? ""} ${titleValue}`.toLowerCase();

  if (/bugfix|\bfix\b|исправ|ошиб/.test(source)) {
    return "fix";
  }
  if (/\bfeat\b|feature|фич/.test(source)) {
    return "feature";
  }
  if (/refactor|рефактор/.test(source)) {
    return "refactor";
  }
  if (/docs?|документ|process\/docs/.test(source)) {
    return "docs";
  }
  if (/behavior-change|поведен|behavior/.test(source)) {
    return "behavior-change";
  }

  return UNKNOWN_VALUE;
};

const parsePlanTitle = (content, planName) => {
  const titleMatch = content.match(/^(?:Название задачи|Название bugfix-задачи):\s*(.+)$/m);
  if (titleMatch && titleMatch[1]) {
    return normalizeSpaces(titleMatch[1]);
  }

  const headingMatch = content.match(/^#\s+(.+)$/m);
  if (headingMatch && headingMatch[1]) {
    return normalizeSpaces(headingMatch[1]);
  }

  return planName;
};

const parsePlanType = (content) => {
  const match = content.match(/^Тип задачи:\s*(.+)$/m);
  if (!match || !match[1]) {
    return UNKNOWN_VALUE;
  }
  return normalizeSpaces(match[1]);
};

const parsePlanDate = (content) => {
  const match = content.match(/^Дата создания:\s*(.+)$/m);
  if (!match || !match[1]) {
    return null;
  }
  return normalizeSpaces(match[1]);
};

const parsePlanFilenameDate = (planName) => {
  const match = planName.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{4})-/);
  if (!match) {
    return null;
  }
  const datePart = `${match[1]}-${match[2]}-${match[3]}`;
  const hour = match[4].slice(0, 2);
  const minute = match[4].slice(2, 4);
  return `${datePart} ${hour}:${minute}`;
};

const extractPlanSlugTokens = (planName) => {
  const withoutExt = planName.replace(/\.md$/i, "");
  const withoutPrefix = withoutExt
    .replace(/^\d{4}-\d{2}-\d{2}-\d{4}-/, "")
    .replace(/\.plan$/i, "")
    .replace(/_[0-9a-f]{6,}$/i, "");

  const rawTokens = withoutPrefix
    .toLowerCase()
    .split(/[^a-z0-9а-яё]+/i)
    .filter((token) => token.length >= 3);

  const stopWords = new Set(["plan", "task", "worktree", "multi", "change", "mode", "only"]);
  return rawTokens.filter((token) => !stopWords.has(token));
};

export const parsePlanDocument = ({ content, planPath }) => {
  const planName = path.basename(planPath);
  const title = parsePlanTitle(content, planName);
  const type = parsePlanType(content);
  const createdAt = parsePlanDate(content) || parsePlanFilenameDate(planName);
  const status = normalizePlanStatus(content);
  const kind = normalizeTaskKind(type, title);
  const slugTokens = extractPlanSlugTokens(planName);

  return {
    planPath: normalizePath(planPath),
    planName,
    title,
    type,
    kind,
    status,
    createdAt,
    createdAtEpoch: parseDateToEpoch(createdAt),
    slugTokens,
  };
};

const collectPlanEntries = (repoRoot) => {
  const plansDir = path.join(repoRoot, "plans");
  if (!fs.existsSync(plansDir)) {
    return [];
  }

  const files = fs
    .readdirSync(plansDir)
    .filter((fileName) => fileName.endsWith(".md"))
    .filter((fileName) => !TEMPLATE_PLAN_FILES.has(fileName));

  const plans = [];
  for (const fileName of files) {
    const absolutePath = path.join(plansDir, fileName);
    const content = fs.readFileSync(absolutePath, "utf8");
    const parsed = parsePlanDocument({
      content,
      planPath: toRepoRelativePath(repoRoot, absolutePath),
    });
    plans.push(parsed);
  }

  return plans;
};

const normalizeHeaderValue = (value) => {
  return value.replace(/^`|`$/g, "").trim();
};

const parseTaskSectionHeader = (line) => {
  const match = line.match(/^## Task\s+(\S+)\s+—\s+(.+)$/);
  if (!match) {
    return null;
  }
  return {
    taskId: match[1],
    title: normalizeSpaces(match[2]),
  };
};

const parseHistoryEventHeader = (line) => {
  const match = line.match(/^###\s+(.+?)\s+—\s+(.+)$/);
  if (!match) {
    return null;
  }
  return {
    name: normalizeSpaces(match[1]),
    timestamp: normalizeSpaces(match[2]),
  };
};

const parseBulletLine = (line) => {
  const match = line.match(/^-\s+([^:]+):\s*(.*)$/);
  if (!match) {
    return null;
  }
  return {
    key: normalizeKey(match[1]),
    value: normalizeHeaderValue(match[2] || ""),
  };
};

export const parseTaskHistoryDocument = (content) => {
  const tasks = [];
  const lines = content.split(/\r?\n/);
  let currentTask = null;
  let currentEvent = null;

  const flushTask = () => {
    if (currentTask) {
      tasks.push(currentTask);
    }
    currentTask = null;
    currentEvent = null;
  };

  for (const line of lines) {
    const taskHeader = parseTaskSectionHeader(line);
    if (taskHeader) {
      flushTask();
      currentTask = {
        taskId: taskHeader.taskId,
        title: taskHeader.title,
        fields: {},
        events: [],
      };
      continue;
    }

    if (!currentTask) {
      continue;
    }

    if (/^<!--\s*\/TASK:/.test(line)) {
      flushTask();
      continue;
    }

    const eventHeader = parseHistoryEventHeader(line);
    if (eventHeader) {
      currentEvent = {
        name: eventHeader.name,
        timestamp: eventHeader.timestamp,
        fields: {},
      };
      currentTask.events.push(currentEvent);
      continue;
    }

    const bullet = parseBulletLine(line);
    if (!bullet) {
      continue;
    }

    if (currentEvent) {
      currentEvent.fields[bullet.key] = bullet.value;
    } else {
      currentTask.fields[bullet.key] = bullet.value;
    }
  }

  flushTask();
  return tasks;
};

const collectTaskHistory = (repoRoot) => {
  try {
    const runtimeTasks = collectTaskHistoryFromRuntime({ repoRoot });
    if (runtimeTasks.length > 0) {
      return runtimeTasks;
    }
  } catch {
    // Fallback to docs history below.
  }

  const historyPath = resolveHistoryPath(repoRoot);
  const content = readFileIfExists(historyPath);
  if (!content) {
    return [];
  }
  return parseTaskHistoryDocument(content);
};

const collectTaskStates = (commonDir) => {
  const statesDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  if (!fs.existsSync(statesDir)) {
    return [];
  }

  const states = [];
  for (const fileName of fs.readdirSync(statesDir)) {
    if (!fileName.endsWith(".json")) {
      continue;
    }
    const statePath = path.join(statesDir, fileName);
    try {
      const raw = fs.readFileSync(statePath, "utf8");
      const parsed = JSON.parse(raw);
      states.push(parsed);
    } catch (error) {
      states.push({
        invalid: true,
        statePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return states;
};

export const parseWorktreePorcelain = (content) => {
  const lines = content.split(/\r?\n/);
  const worktrees = [];
  let current = null;

  const flush = () => {
    if (current) {
      worktrees.push(current);
    }
    current = null;
  };

  for (const line of lines) {
    if (line.startsWith("worktree ")) {
      flush();
      current = {
        path: line.slice("worktree ".length),
        head: null,
        branch: null,
        detached: false,
      };
      continue;
    }

    if (!current || line.length === 0) {
      continue;
    }

    if (line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length);
      continue;
    }

    if (line.startsWith("branch ")) {
      current.branch = line
        .slice("branch ".length)
        .replace(/^refs\/heads\//, "");
      continue;
    }

    if (line === "detached") {
      current.detached = true;
      continue;
    }

    if (line.startsWith("locked")) {
      current.locked = true;
      continue;
    }

    if (line.startsWith("prunable")) {
      current.prunable = true;
      continue;
    }
  }

  flush();
  return worktrees;
};

const collectActiveWorktrees = (repoRoot) => {
  const result = runGit(repoRoot, ["worktree", "list", "--porcelain"]);
  const parsed = parseWorktreePorcelain(result.stdout);

  return parsed.map((worktree) => {
    const status = runCommand("git", ["-C", worktree.path, "status", "--porcelain"], {
      allowFailure: true,
    });

    const dirtyEntries = status.status === 0
      ? status.stdout
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
      : [];

    return {
      ...worktree,
      dirty: dirtyEntries.length > 0,
      dirtyEntries,
      statusError: status.status === 0 ? null : status.stderr.trim() || `exit ${String(status.status)}`,
    };
  });
};

const detectMainRef = (repoRoot) => {
  const remoteCheck = runGit(repoRoot, ["show-ref", "--verify", "--quiet", "refs/remotes/origin/main"], {
    allowFailure: true,
  });
  if (remoteCheck.status === 0) {
    return "origin/main";
  }

  const localCheck = runGit(repoRoot, ["show-ref", "--verify", "--quiet", "refs/heads/main"], {
    allowFailure: true,
  });
  if (localCheck.status === 0) {
    return "main";
  }

  return null;
};

const collectMainCommits = (repoRoot, mainRef) => {
  if (!mainRef) {
    return new Set();
  }
  const result = runGit(repoRoot, ["rev-list", mainRef]);
  return new Set(
    result.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
};

export const parseCommitMessageMeta = (message) => {
  const normalized = String(message || "");
  const lower = normalized.toLowerCase();

  let qaResult = UNKNOWN_VALUE;
  if (/\|\s*билд\s+прошел/i.test(normalized)) {
    qaResult = "pass";
  } else if (/\|\s*билд\s+не\s+прошел/i.test(normalized)) {
    qaResult = "fail";
  }

  let kind = UNKNOWN_VALUE;
  const typeMatch = normalized.match(/\b(feat|fix|docs|refactor):/i);
  if (typeMatch) {
    const commitType = typeMatch[1].toLowerCase();
    if (commitType === "feat") {
      kind = "feature";
    } else if (commitType === "fix") {
      kind = "fix";
    } else if (commitType === "docs") {
      kind = "docs";
    } else if (commitType === "refactor") {
      kind = "refactor";
    }
  }

  if (kind === UNKNOWN_VALUE) {
    if (/behavior-change|поведен/.test(lower)) {
      kind = "behavior-change";
    } else if (/\bfix\b|исправ|bug/.test(lower)) {
      kind = "fix";
    }
  }

  return {
    qaResult,
    kind,
  };
};

export const isStableCommit = ({ onMain, qaResult }) => {
  return Boolean(onMain) && qaResult === "pass";
};

const collectCommitHeaders = (repoRoot) => {
  const result = runGit(repoRoot, [
    "log",
    "--branches",
    "--remotes",
    "--tags",
    "--date=iso-strict",
    "--pretty=format:%H%x1f%h%x1f%cI%x1f%s",
  ]);
  const lines = result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return lines.map((line) => {
    const [sha, shortSha, committedAt, message] = line.split("\x1f");
    return {
      sha,
      shortSha,
      committedAt,
      message,
    };
  });
};

const collectCommitDiffStats = (repoRoot, sha) => {
  const result = runGit(repoRoot, ["show", "--numstat", "--format=", sha]);
  const lines = result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const commitFiles = [];
  let insertions = 0;
  let deletions = 0;

  for (const line of lines) {
    const parts = line.split("\t");
    if (parts.length < 3) {
      continue;
    }
    const [insRaw, delRaw, filePathRaw] = parts;
    const filePath = normalizePath(filePathRaw);
    commitFiles.push(filePath);

    const ins = Number.parseInt(insRaw, 10);
    const del = Number.parseInt(delRaw, 10);
    if (!Number.isNaN(ins)) {
      insertions += ins;
    }
    if (!Number.isNaN(del)) {
      deletions += del;
    }
  }

  return {
    commitFiles: [...new Set(commitFiles)],
    insertions,
    deletions,
  };
};

const parseQaLogPlanCommitMap = (repoRoot) => {
  const qaLogPath = path.join(repoRoot, "Docs", "qa-implementation-log.md");
  const content = readFileIfExists(qaLogPath);
  if (!content) {
    return new Map();
  }

  const map = new Map();
  const lines = content.split(/\r?\n/);
  let pendingPlan = null;

  for (const line of lines) {
    const planMatch = line.match(/^- Plan:\s+`([^`]+)`/);
    if (planMatch) {
      pendingPlan = normalizePath(planMatch[1]);
      continue;
    }

    const commitMatch = line.match(/^- Commit:\s+`([^`]+)`/);
    if (!commitMatch || !pendingPlan) {
      continue;
    }

    const raw = commitMatch[1].trim();
    pendingPlan = pendingPlan.replace(/^\.\//, "");

    if (/^n\/a$/i.test(raw)) {
      pendingPlan = null;
      continue;
    }

    const shaToken = raw.split(/\s+/)[0];
    if (!isShortSha(shaToken)) {
      pendingPlan = null;
      continue;
    }

    map.set(pendingPlan, shaToken);
    pendingPlan = null;
  }

  return map;
};

const expandCommitSha = (repoRoot, sha) => {
  if (!sha || !isShortSha(sha)) {
    return null;
  }
  const result = runGit(repoRoot, ["rev-parse", `${sha}^{commit}`], {
    allowFailure: true,
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout.trim();
};

const selectEntryTimestamp = (entry, order) => {
  const preferred = order === "created" ? entry.createdAt : entry.committedAt;
  const fallback = order === "created" ? entry.committedAt : entry.createdAt;
  const preferredEpoch = parseDateToEpoch(preferred);
  if (!Number.isNaN(preferredEpoch)) {
    return preferredEpoch;
  }
  const fallbackEpoch = parseDateToEpoch(fallback);
  if (!Number.isNaN(fallbackEpoch)) {
    return fallbackEpoch;
  }
  return Number.MIN_SAFE_INTEGER;
};

const entryComparator = (order) => (left, right) => {
  const leftTs = selectEntryTimestamp(left, order);
  const rightTs = selectEntryTimestamp(right, order);
  if (leftTs !== rightTs) {
    return rightTs - leftTs;
  }

  const leftSha = left.commitSha || "";
  const rightSha = right.commitSha || "";
  return rightSha.localeCompare(leftSha);
};

const buildTaskMaps = ({ repoRoot, taskStates, taskHistory, warnings }) => {
  const commitToTask = new Map();
  const taskById = new Map();

  for (const task of taskHistory) {
    taskById.set(task.taskId, {
      taskId: task.taskId,
      title: task.title,
      branch: task.fields.branch || null,
      worktreePath: task.fields.worktree_path || null,
      createdAt: task.fields.created_at || null,
      history: task,
    });

    for (const event of task.events) {
      const commitSha = event.fields.commit_sha;
      if (!commitSha || commitSha === "-") {
        continue;
      }
      const expanded = expandCommitSha(repoRoot, commitSha) || commitSha;
      if (commitToTask.has(expanded) && commitToTask.get(expanded) !== task.taskId) {
        warnings.push(
          `Commit ${expanded} связан с несколькими task_id в task-history: ${commitToTask.get(expanded)} и ${task.taskId}.`,
        );
      }
      commitToTask.set(expanded, task.taskId);
    }
  }

  for (const state of taskStates) {
    if (state.invalid) {
      warnings.push(`Не удалось прочитать state-файл: ${state.statePath} (${state.error}).`);
      continue;
    }

    if (!state.taskId) {
      continue;
    }

    const existing = taskById.get(state.taskId) || {};
    taskById.set(state.taskId, {
      ...existing,
      taskId: state.taskId,
      title: state.title || existing.title || null,
      branch: state.branch || existing.branch || null,
      worktreePath: state.worktreePath || existing.worktreePath || null,
      createdAt: state.createdAt || existing.createdAt || null,
      state,
    });

    if (state.commitSha) {
      const expanded = expandCommitSha(state.originRepoRoot || repoRoot, state.commitSha) || state.commitSha;
      if (commitToTask.has(expanded) && commitToTask.get(expanded) !== state.taskId) {
        warnings.push(
          `Commit ${expanded} связан с несколькими task_id в state/history: ${commitToTask.get(expanded)} и ${state.taskId}.`,
        );
      }
      commitToTask.set(expanded, state.taskId);
    }
  }

  return {
    commitToTask,
    taskById,
  };
};

const normalizePlanPathKey = (value) => normalizePath(value).replace(/^\.\//, "");

const buildPlanLinkCandidates = ({
  repoRoot,
  plans,
  commits,
  qaPlanCommitMap,
  warnings,
}) => {
  const candidatesByPlan = new Map();

  const pushCandidate = (planPath, candidate) => {
    const key = normalizePlanPathKey(planPath);
    if (!candidatesByPlan.has(key)) {
      candidatesByPlan.set(key, []);
    }
    candidatesByPlan.get(key).push(candidate);
  };

  for (const [planPath, commitShaRaw] of qaPlanCommitMap.entries()) {
    const expanded = expandCommitSha(repoRoot, commitShaRaw);
    if (!expanded) {
      warnings.push(`Не удалось расширить commit из QA-лога: ${commitShaRaw} для плана ${planPath}.`);
      continue;
    }
    pushCandidate(planPath, {
      commitSha: expanded,
      confidence: "explicit",
      reason: "qa-log",
      score: 1000,
    });
  }

  for (const commit of commits.values()) {
    for (const filePath of commit.commitFiles) {
      const normalizedFile = normalizePlanPathKey(filePath);
      if (!normalizedFile.startsWith("plans/")) {
        continue;
      }
      if (!normalizedFile.endsWith(".md")) {
        continue;
      }
      const planName = path.basename(normalizedFile);
      if (TEMPLATE_PLAN_FILES.has(planName)) {
        continue;
      }

      pushCandidate(normalizedFile, {
        commitSha: commit.sha,
        confidence: "deterministic",
        reason: "commit-files",
        score: 900,
      });
    }
  }

  for (const plan of plans) {
    const planKey = normalizePlanPathKey(plan.planPath);
    if (candidatesByPlan.has(planKey)) {
      continue;
    }

    const planEpoch = plan.createdAtEpoch;
    const commitCandidates = [];

    for (const commit of commits.values()) {
      const textScore = scoreTextIntersection(plan.slugTokens, commit.message);
      if (textScore === 0) {
        continue;
      }

      let score = textScore * 2;
      const commitEpoch = parseDateToEpoch(commit.committedAt);
      if (!Number.isNaN(planEpoch) && !Number.isNaN(commitEpoch)) {
        const dayDiff = Math.abs(commitEpoch - planEpoch) / (1000 * 60 * 60 * 24);
        if (dayDiff <= 1) {
          score += 2;
        } else if (dayDiff <= 3) {
          score += 1;
        }
      }

      if (plan.kind !== UNKNOWN_VALUE && plan.kind === commit.kind) {
        score += 1;
      }

      if (score >= 4) {
        commitCandidates.push({
          commitSha: commit.sha,
          confidence: "heuristic",
          reason: "date-title",
          score,
        });
      }
    }

    if (commitCandidates.length === 0) {
      continue;
    }

    commitCandidates.sort((left, right) => right.score - left.score);
    const best = commitCandidates[0];
    const second = commitCandidates[1];

    if (second && best.score === second.score) {
      warnings.push(
        `Неоднозначная эвристическая связь для ${plan.planPath}: ${best.commitSha} и ${second.commitSha} (score=${best.score}).`,
      );
      continue;
    }

    pushCandidate(plan.planPath, best);
  }

  const selectedByPlan = new Map();
  for (const [planPath, candidates] of candidatesByPlan.entries()) {
    const sorted = [...candidates].sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }

      const leftCommit = commits.get(left.commitSha);
      const rightCommit = commits.get(right.commitSha);
      const leftEpoch = leftCommit ? parseDateToEpoch(leftCommit.committedAt) : Number.MIN_SAFE_INTEGER;
      const rightEpoch = rightCommit ? parseDateToEpoch(rightCommit.committedAt) : Number.MIN_SAFE_INTEGER;
      return rightEpoch - leftEpoch;
    });

    const chosen = sorted[0];
    selectedByPlan.set(planPath, chosen);

    if (sorted.length > 1 && chosen.confidence !== "explicit") {
      const alternatives = sorted.slice(1, 4).map((item) => item.commitSha).join(", ");
      warnings.push(
        `Для плана ${planPath} выбрана связь ${chosen.commitSha} (${chosen.confidence}), альтернативы: ${alternatives}.`,
      );
    }
  }

  return selectedByPlan;
};

const buildCommitEntries = ({
  commits,
  commitToTask,
  selectedPlanLinks,
  plans,
  mainCommitSet,
}) => {
  const planByPath = new Map(plans.map((plan) => [normalizePlanPathKey(plan.planPath), plan]));
  const planPathsByCommit = new Map();

  for (const [planPath, link] of selectedPlanLinks.entries()) {
    if (!planPathsByCommit.has(link.commitSha)) {
      planPathsByCommit.set(link.commitSha, []);
    }
    planPathsByCommit.get(link.commitSha).push({
      planPath,
      confidence: link.confidence,
      reason: link.reason,
    });
  }

  const entries = [];
  for (const commit of commits.values()) {
    const taskId = commitToTask.get(commit.sha) || null;
    const linkedPlans = planPathsByCommit.get(commit.sha) || [];
    linkedPlans.sort((left, right) => left.planPath.localeCompare(right.planPath));

    const selectedPlan = linkedPlans[0] || null;
    const linkedPlanMeta = selectedPlan ? planByPath.get(selectedPlan.planPath) : null;

    const onMain = mainCommitSet.has(commit.sha);
    const isStable = isStableCommit({ onMain, qaResult: commit.qaResult });

    let kind = commit.kind;
    if (kind === UNKNOWN_VALUE && linkedPlanMeta) {
      kind = linkedPlanMeta.kind;
    }

    let status = "committed";
    if (isStable) {
      status = "stable";
    } else if (commit.qaResult === "pass") {
      status = "qa_pass";
    } else if (commit.qaResult === "fail") {
      status = "qa_fail";
    }

    entries.push({
      id: `commit:${commit.shortSha}`,
      kind,
      title: commit.message,
      createdAt: formatDateForOutput(linkedPlanMeta?.createdAt || commit.committedAt),
      committedAt: formatDateForOutput(commit.committedAt),
      status,
      taskId,
      planPath: selectedPlan ? selectedPlan.planPath : null,
      commitSha: commit.sha,
      commitMessage: commit.message,
      commitFiles: commit.commitFiles,
      insertions: commit.insertions,
      deletions: commit.deletions,
      qaResult: commit.qaResult,
      onMain,
      isStable,
      linkConfidence: selectedPlan ? selectedPlan.confidence : "none",
      sources: selectedPlan
        ? ["git-log", `plans:${selectedPlan.planPath}`]
        : ["git-log"],
    });
  }

  return entries;
};

const buildUnlinkedPlanEntries = ({ plans, selectedPlanLinks }) => {
  const linkedPlanPaths = new Set([...selectedPlanLinks.keys()]);
  const entries = [];

  for (const plan of plans) {
    const normalizedPlanPath = normalizePlanPathKey(plan.planPath);
    if (linkedPlanPaths.has(normalizedPlanPath)) {
      continue;
    }

    let status = "planned";
    if (plan.status === "completed") {
      status = "planned_completed";
    } else if (plan.status === "in_progress") {
      status = "planned_in_progress";
    } else if (plan.status === "not_started") {
      status = "planned_not_started";
    }

    entries.push({
      id: `plan:${plan.planName}`,
      kind: plan.kind,
      title: plan.title,
      createdAt: formatDateForOutput(plan.createdAt),
      committedAt: null,
      status,
      taskId: null,
      planPath: normalizePlanPathKey(plan.planPath),
      commitSha: null,
      commitMessage: null,
      commitFiles: [],
      insertions: 0,
      deletions: 0,
      qaResult: UNKNOWN_VALUE,
      onMain: false,
      isStable: false,
      linkConfidence: "unlinked",
      sources: ["plans"],
    });
  }

  return entries;
};

const buildWipEntries = ({ taskStates, taskById, activeWorktrees }) => {
  const worktreeByBranch = new Map();
  const worktreeByPath = new Map();

  for (const worktree of activeWorktrees) {
    if (worktree.branch) {
      worktreeByBranch.set(worktree.branch, worktree);
    }
    worktreeByPath.set(worktree.path, worktree);
  }

  const wip = [];
  const consumedBranches = new Set();

  for (const state of taskStates) {
    if (state.invalid || !state.taskId) {
      continue;
    }

    const isFinished = state.cleanupStatus === "done" && Boolean(state.commitSha);
    if (isFinished) {
      continue;
    }

    const relatedTask = taskById.get(state.taskId) || {};
    const worktree =
      (state.branch ? worktreeByBranch.get(state.branch) : null) ||
      (state.worktreePath ? worktreeByPath.get(state.worktreePath) : null) ||
      null;

    if (worktree?.branch) {
      consumedBranches.add(worktree.branch);
    }

    let status = "in_progress";
    if (state.pendingQaDecision) {
      status = "qa_decision_required";
    } else if (state.pendingCleanupDecision) {
      status = "cleanup_confirmation_required";
    } else if (state.commitSha) {
      status = "committed_waiting_cleanup";
    }

    wip.push({
      taskId: state.taskId,
      title: state.title || relatedTask.title || "Untitled task",
      branch: state.branch || worktree?.branch || null,
      worktreePath: state.worktreePath || worktree?.path || null,
      createdAt: formatDateForOutput(state.createdAt || relatedTask.createdAt),
      status,
      qaFinalStatus: state.qaFinalStatus || null,
      pendingQaDecision: Boolean(state.pendingQaDecision),
      pendingCleanupDecision: Boolean(state.pendingCleanupDecision),
      dirty: worktree ? worktree.dirty : null,
      commitSha: state.commitSha || null,
      sources: ["task-state", ...(worktree ? ["worktree"] : [])],
    });
  }

  for (const worktree of activeWorktrees) {
    if (!worktree.branch || worktree.branch === "main") {
      continue;
    }
    if (consumedBranches.has(worktree.branch)) {
      continue;
    }

    wip.push({
      taskId: null,
      title: `Активный worktree ${worktree.branch}`,
      branch: worktree.branch,
      worktreePath: worktree.path,
      createdAt: null,
      status: "worktree_active",
      qaFinalStatus: null,
      pendingQaDecision: false,
      pendingCleanupDecision: false,
      dirty: worktree.dirty,
      commitSha: worktree.head,
      sources: ["worktree"],
    });
  }

  wip.sort((left, right) => {
    const leftTs = parseDateToEpoch(left.createdAt);
    const rightTs = parseDateToEpoch(right.createdAt);
    if (!Number.isNaN(leftTs) && !Number.isNaN(rightTs) && leftTs !== rightTs) {
      return rightTs - leftTs;
    }
    return (left.branch || "").localeCompare(right.branch || "");
  });

  return wip;
};

const summarizeStableEntries = (entries) => {
  return entries
    .filter((entry) => entry.isStable)
    .sort(entryComparator("committed"))
    .map((entry) => ({
      id: entry.id,
      commitSha: entry.commitSha,
      commitMessage: entry.commitMessage,
      committedAt: entry.committedAt,
      qaResult: entry.qaResult,
      taskId: entry.taskId,
      planPath: entry.planPath,
      kind: entry.kind,
    }));
};

const buildLedgerIndex = ({ repoRoot, commonDir, includeWip }) => {
  const warnings = [];

  const plans = collectPlanEntries(repoRoot);
  const taskHistory = collectTaskHistory(repoRoot);
  const taskStates = collectTaskStates(commonDir);
  const activeWorktrees = includeWip ? collectActiveWorktrees(repoRoot) : [];

  const mainRef = detectMainRef(repoRoot);
  const mainCommitSet = collectMainCommits(repoRoot, mainRef);

  const commitHeaders = collectCommitHeaders(repoRoot);
  const commits = new Map();
  for (const header of commitHeaders) {
    const stats = collectCommitDiffStats(repoRoot, header.sha);
    const meta = parseCommitMessageMeta(header.message);
    commits.set(header.sha, {
      ...header,
      ...stats,
      qaResult: meta.qaResult,
      kind: meta.kind,
    });
  }

  const qaPlanCommitMapRaw = parseQaLogPlanCommitMap(repoRoot);
  const qaPlanCommitMap = new Map();
  for (const [planPath, rawSha] of qaPlanCommitMapRaw.entries()) {
    const expanded = expandCommitSha(repoRoot, rawSha);
    if (!expanded) {
      warnings.push(`Commit из QA-лога не найден: ${rawSha} (plan ${planPath}).`);
      continue;
    }
    qaPlanCommitMap.set(planPath, expanded);
  }

  const { commitToTask, taskById } = buildTaskMaps({
    repoRoot,
    taskStates,
    taskHistory,
    warnings,
  });

  const selectedPlanLinks = buildPlanLinkCandidates({
    repoRoot,
    plans,
    commits,
    qaPlanCommitMap,
    warnings,
  });

  const commitEntries = buildCommitEntries({
    commits,
    commitToTask,
    selectedPlanLinks,
    plans,
    mainCommitSet,
  });

  const unlinkedPlanEntries = buildUnlinkedPlanEntries({
    plans,
    selectedPlanLinks,
  });

  for (const entry of unlinkedPlanEntries) {
    warnings.push(`Unlinked plan: ${entry.planPath}`);
  }

  const entries = [...commitEntries, ...unlinkedPlanEntries].sort(entryComparator("committed"));
  const stable = summarizeStableEntries(entries);
  const wip = includeWip
    ? buildWipEntries({ taskStates, taskById, activeWorktrees })
    : [];

  const index = {
    meta: {
      generatedAt: toIsoDateTime(new Date()),
      repoRoot,
      commonDir,
      mainRef: mainRef || null,
      includeWip,
      entryCount: entries.length,
      stableCount: stable.length,
      wipCount: wip.length,
      sources: {
        plans: plans.length,
        taskHistoryTasks: taskHistory.length,
        taskStates: taskStates.length,
        commits: commitHeaders.length,
        activeWorktrees: activeWorktrees.length,
      },
    },
    entries,
    stable,
    wip,
    warnings,
  };

  return index;
};

const renderTable = ({ headers, rows }) => {
  const headerLine = `| ${headers.join(" | ")} |`;
  const separator = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.join(" | ")} |`);
  return [headerLine, separator, ...body].join("\n");
};

const escapePipe = (value) => String(value).replace(/\|/g, "\\|");

const renderLedgerSnapshot = (index) => {
  const stableRows = index.stable.slice(0, 20).map((entry) => [
    escapePipe(entry.commitSha?.slice(0, 8) || "-"),
    escapePipe(formatDateForMarkdown(entry.committedAt)),
    escapePipe(entry.kind || "-"),
    escapePipe(entry.qaResult || "-"),
    escapePipe(entry.taskId || "-"),
    escapePipe(entry.planPath || "-"),
    escapePipe(entry.commitMessage || "-"),
  ]);

  const recentRows = index.entries.slice(0, 40).map((entry) => [
    escapePipe(entry.id),
    escapePipe(formatDateForMarkdown(entry.committedAt || entry.createdAt)),
    escapePipe(entry.kind || "-"),
    escapePipe(entry.status || "-"),
    escapePipe(entry.taskId || "-"),
    escapePipe(entry.planPath || "-"),
    escapePipe(entry.commitSha ? entry.commitSha.slice(0, 8) : "-"),
    escapePipe(entry.title || "-"),
  ]);

  const wipRows = index.wip.map((item) => [
    escapePipe(item.taskId || "-"),
    escapePipe(item.branch || "-"),
    escapePipe(item.status || "-"),
    escapePipe(item.dirty === null ? "-" : String(item.dirty)),
    escapePipe(item.commitSha ? item.commitSha.slice(0, 8) : "-"),
    escapePipe(item.title || "-"),
  ]);

  const sections = [
    "# Change Ledger",
    "",
    `Сгенерировано: ${index.meta.generatedAt}`,
    `Main ref: ${index.meta.mainRef || "-"}`,
    `Записей: ${index.meta.entryCount}, стабильных: ${index.meta.stableCount}, WIP: ${index.meta.wipCount}`,
    "",
    "## Стабильные версии",
    stableRows.length > 0
      ? renderTable({
          headers: ["SHA", "Дата", "Тип", "QA", "Task", "Plan", "Commit"],
          rows: stableRows,
        })
      : "Стабильные версии не найдены.",
    "",
    "## Хронология (последние 40)",
    recentRows.length > 0
      ? renderTable({
          headers: ["ID", "Дата", "Тип", "Статус", "Task", "Plan", "SHA", "Заголовок"],
          rows: recentRows,
        })
      : "Записи отсутствуют.",
    "",
    "## WIP",
    wipRows.length > 0
      ? renderTable({
          headers: ["Task", "Branch", "Status", "Dirty", "SHA", "Title"],
          rows: wipRows,
        })
      : "WIP-данные не включены или отсутствуют.",
    "",
    "## Warnings",
  ];

  if (index.warnings.length === 0) {
    sections.push("- Нет предупреждений.");
  } else {
    for (const warning of index.warnings) {
      sections.push(`- ${warning}`);
    }
  }

  sections.push("");
  return sections.join("\n");
};

const writeLedgerSnapshot = (repoRoot, index) => {
  const snapshotPath = path.join(repoRoot, "Docs", "change-ledger.md");
  ensureParentDir(snapshotPath);
  fs.writeFileSync(snapshotPath, renderLedgerSnapshot(index), "utf8");
  return snapshotPath;
};

const loadLedgerIndex = (commonDir) => {
  const indexPath = resolveLedgerIndexPath({ commonDir });
  const content = readFileIfExists(indexPath);
  if (!content) {
    return null;
  }
  return JSON.parse(content);
};

const saveLedgerIndex = (commonDir, index) => {
  const indexPath = resolveLedgerIndexPath({ commonDir });
  writeJson(indexPath, index);
  return indexPath;
};

const parseCliArgs = (argv) => {
  const parsed = {
    _: [],
    json: false,
    writeDocs: false,
    includeWip: false,
    stableOnly: false,
    patch: false,
    limit: DEFAULT_LIST_LIMIT,
    order: "committed",
    type: "all",
    search: null,
    from: null,
    to: null,
    commit: null,
    task: null,
    plan: null,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];

    if (value === "--json") {
      parsed.json = true;
      continue;
    }
    if (value === "--write-docs") {
      parsed.writeDocs = true;
      continue;
    }
    if (value === "--include-wip") {
      parsed.includeWip = true;
      continue;
    }
    if (value === "--stable-only") {
      parsed.stableOnly = true;
      continue;
    }
    if (value === "--patch") {
      parsed.patch = true;
      continue;
    }
    if (value === "--help" || value === "-h") {
      parsed.help = true;
      continue;
    }

    const readNext = (fieldName) => {
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) {
        throw new Error(`Параметр ${value} требует значение.`);
      }
      parsed[fieldName] = next;
      index += 1;
    };

    if (value === "--limit") {
      readNext("limit");
      continue;
    }
    if (value === "--order") {
      readNext("order");
      continue;
    }
    if (value === "--type") {
      readNext("type");
      continue;
    }
    if (value === "--search") {
      readNext("search");
      continue;
    }
    if (value === "--from") {
      readNext("from");
      continue;
    }
    if (value === "--to") {
      readNext("to");
      continue;
    }
    if (value === "--commit") {
      readNext("commit");
      continue;
    }
    if (value === "--task") {
      readNext("task");
      continue;
    }
    if (value === "--plan") {
      readNext("plan");
      continue;
    }

    parsed._.push(value);
  }

  const parsedLimit = Number.parseInt(String(parsed.limit), 10);
  parsed.limit = Number.isNaN(parsedLimit) ? DEFAULT_LIST_LIMIT : Math.max(parsedLimit, 1);
  parsed.order = parsed.order === "created" ? "created" : "committed";

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-ledger.mjs rebuild [--write-docs] [--include-wip] [--json]");
  console.log("  node scripts/worktree-ledger.mjs list [--type <kind>] [--stable-only] [--search <text>] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--limit N] [--order created|committed] [--json]");
  console.log("  node scripts/worktree-ledger.mjs stable [--limit N] [--json]");
  console.log("  node scripts/worktree-ledger.mjs show --commit <sha> | --task <id> | --plan <name> [--patch]");
};

const loadOrRebuildIndex = ({ repoRoot, commonDir, includeWip }) => {
  const existing = loadLedgerIndex(commonDir);
  if (existing) {
    return existing;
  }
  const index = buildLedgerIndex({
    repoRoot,
    commonDir,
    includeWip,
  });
  saveLedgerIndex(commonDir, index);
  return index;
};

const applyCommonFilters = (entries, args) => {
  let output = [...entries];

  if (args.type && args.type !== "all") {
    output = output.filter((entry) => entry.kind === args.type);
  }

  if (parseBooleanFlag(args.stableOnly)) {
    output = output.filter((entry) => entry.isStable);
  }

  if (args.search) {
    const needle = args.search.toLowerCase();
    output = output.filter((entry) => {
      const haystack = [
        entry.title,
        entry.commitMessage,
        entry.planPath,
        entry.taskId,
        entry.commitSha,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }

  if (args.from) {
    const fromEpoch = parseDateToEpoch(args.from);
    if (!Number.isNaN(fromEpoch)) {
      output = output.filter((entry) => selectEntryTimestamp(entry, args.order) >= fromEpoch);
    }
  }

  if (args.to) {
    const toEpoch = parseDateToEpoch(args.to);
    if (!Number.isNaN(toEpoch)) {
      output = output.filter((entry) => selectEntryTimestamp(entry, args.order) <= toEpoch + 24 * 60 * 60 * 1000);
    }
  }

  output.sort(entryComparator(args.order));
  return output.slice(0, args.limit);
};

const printListTable = (entries) => {
  if (entries.length === 0) {
    console.log("Записи не найдены.");
    return;
  }

  for (const entry of entries) {
    const dateValue = entry.committedAt || entry.createdAt || "-";
    const sha = entry.commitSha ? entry.commitSha.slice(0, 8) : "-";
    const line = [
      `[${entry.id}]`,
      `${dateValue}`,
      `kind=${entry.kind}`,
      `status=${entry.status}`,
      `task=${entry.taskId || "-"}`,
      `plan=${entry.planPath || "-"}`,
      `sha=${sha}`,
      `title=${entry.title}`,
    ].join(" | ");
    console.log(line);
  }
};

const printStableTable = (stableEntries) => {
  if (stableEntries.length === 0) {
    console.log("Стабильные версии не найдены.");
    return;
  }

  for (const entry of stableEntries) {
    const line = [
      entry.commitSha.slice(0, 8),
      entry.committedAt || "-",
      `kind=${entry.kind || "-"}`,
      `task=${entry.taskId || "-"}`,
      entry.commitMessage || "-",
    ].join(" | ");
    console.log(line);
  }
};

const findEntryBySelector = (entries, args) => {
  const selectors = [args.commit, args.task, args.plan].filter(Boolean);
  if (selectors.length !== 1) {
    throw new Error("Для show нужно указать ровно один селектор: --commit, --task или --plan.");
  }

  if (args.commit) {
    const needle = args.commit.toLowerCase();
    return entries.find((entry) => entry.commitSha && entry.commitSha.toLowerCase().startsWith(needle)) || null;
  }

  if (args.task) {
    return entries.find((entry) => entry.taskId === args.task) || null;
  }

  const normalizedPlan = normalizePlanPathKey(args.plan);
  return (
    entries.find((entry) => entry.planPath && normalizePlanPathKey(entry.planPath) === normalizedPlan) ||
    entries.find((entry) => entry.planPath && path.basename(entry.planPath) === path.basename(normalizedPlan)) ||
    null
  );
};

const printEntryDetails = (entry) => {
  const payload = {
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    status: entry.status,
    createdAt: entry.createdAt,
    committedAt: entry.committedAt,
    taskId: entry.taskId,
    planPath: entry.planPath,
    commitSha: entry.commitSha,
    commitMessage: entry.commitMessage,
    commitFiles: entry.commitFiles,
    insertions: entry.insertions,
    deletions: entry.deletions,
    qaResult: entry.qaResult,
    onMain: entry.onMain,
    isStable: entry.isStable,
    linkConfidence: entry.linkConfidence,
    sources: entry.sources,
  };

  console.log(JSON.stringify(payload, null, 2));
};

const runPatchOutput = (repoRoot, commitSha) => {
  if (!commitSha) {
    throw new Error("Для --patch требуется запись с commitSha.");
  }
  runGit(repoRoot, ["show", commitSha], {
    stdio: "inherit",
  });
};

const runRebuildCommand = ({ repoRoot, commonDir, args }) => {
  const index = buildLedgerIndex({
    repoRoot,
    commonDir,
    includeWip: parseBooleanFlag(args.includeWip),
  });

  const indexPath = saveLedgerIndex(commonDir, index);
  const snapshotPath = parseBooleanFlag(args.writeDocs)
    ? writeLedgerSnapshot(repoRoot, index)
    : null;

  if (parseBooleanFlag(args.json)) {
    console.log(
      JSON.stringify(
        {
          indexPath,
          snapshotPath,
          meta: index.meta,
          warnings: index.warnings,
        },
        null,
        2,
      ),
    );
    return;
  }

  console.log(`[task:ledger] index updated: ${indexPath}`);
  if (snapshotPath) {
    console.log(`[task:ledger] snapshot updated: ${snapshotPath}`);
  }
  console.log(
    `[task:ledger] entries=${index.meta.entryCount}, stable=${index.meta.stableCount}, wip=${index.meta.wipCount}, warnings=${index.warnings.length}`,
  );
};

const runListCommand = ({ repoRoot, commonDir, args }) => {
  const index = loadOrRebuildIndex({
    repoRoot,
    commonDir,
    includeWip: true,
  });

  const filtered = applyCommonFilters(index.entries, args);
  if (parseBooleanFlag(args.json)) {
    console.log(JSON.stringify(filtered, null, 2));
    return;
  }

  printListTable(filtered);
};

const runStableCommand = ({ repoRoot, commonDir, args }) => {
  const index = loadOrRebuildIndex({
    repoRoot,
    commonDir,
    includeWip: true,
  });

  const stableEntries = index.stable.slice(0, args.limit);
  if (parseBooleanFlag(args.json)) {
    console.log(JSON.stringify(stableEntries, null, 2));
    return;
  }

  printStableTable(stableEntries);
};

const runShowCommand = ({ repoRoot, commonDir, args }) => {
  const index = loadOrRebuildIndex({
    repoRoot,
    commonDir,
    includeWip: true,
  });

  const entry = findEntryBySelector(index.entries, args);
  if (!entry) {
    throw new Error("Запись не найдена по указанному селектору.");
  }

  if (parseBooleanFlag(args.json) || !parseBooleanFlag(args.patch)) {
    printEntryDetails(entry);
  }

  if (parseBooleanFlag(args.patch)) {
    runPatchOutput(repoRoot, entry.commitSha);
  }
};

const runCli = () => {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const command = args._[0] || "list";
  const repoRoot = resolveRepoRoot();
  const commonDir = resolveGitCommonDir(repoRoot);

  if (command === "rebuild") {
    runRebuildCommand({ repoRoot, commonDir, args });
    return;
  }
  if (command === "list") {
    runListCommand({ repoRoot, commonDir, args });
    return;
  }
  if (command === "stable") {
    runStableCommand({ repoRoot, commonDir, args });
    return;
  }
  if (command === "show") {
    runShowCommand({ repoRoot, commonDir, args });
    return;
  }

  printUsage();
  throw new Error(`Неизвестная команда: ${command}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[task:ledger] ${message}`);
    process.exit(1);
  }
}

export {
  buildLedgerIndex,
  parseDateToEpoch,
  renderLedgerSnapshot,
};
