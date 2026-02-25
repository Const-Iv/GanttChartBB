#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  formatHistoryEventBlock,
  formatTaskSectionHeader,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";

const TASK_SECTION_END = (taskId) => `<!-- /TASK:${taskId} -->`;
const RUNTIME_SCHEMA_VERSION = 1;
const RUNTIME_HISTORY_DIR_SEGMENTS = ["codex-task-pipeline", "history"];
const RUNTIME_EVENTS_FILE = "events.ndjson";
const RUNTIME_META_FILE = "meta.json";
const RUNTIME_LEGACY_DIR = "legacy";
const VALID_SINKS = new Set(["runtime", "docs", "both"]);
const VALID_SOURCES = new Set(["runtime", "docs"]);

const HISTORY_HEADER = [
  "# Task History",
  "",
  "Журнал автоматического конвейера worktree-задач (`START`, `PREVIEW_READY`, `QA_CHECKPOINT`, `QA_REUSE`, `QA_ATTEMPT`, `TRIZ_TRIGGER`, `TRIZ_APPLIED`, `USER_DECISION`, `DB_PROMOTE_LOCAL`, `DB_PROMOTE_LOCAL_ROLLBACK`, `DB_PROD_BACKUP`, `DB_PROD_MIGRATE`, `DB_PROD_RESTORE`, `COMMIT_PUSH`, `MERGE_MAIN`, `PUSH_MAIN`, `CLEANUP`, `FINISH`).",
  "",
].join("\n");

export const resolveRepoRoot = (cwd = process.cwd()) => {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error("Current directory is not inside a git repository.");
  }
  return result.stdout.trim();
};

export const resolveGitCommonDir = (repoRoot) => {
  const result = spawnSync("git", ["rev-parse", "--git-common-dir"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error("Cannot resolve git common dir.");
  }
  const raw = result.stdout.trim();
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
};

export const resolveHistoryPath = (repoRoot) => {
  return path.join(repoRoot, "Docs", "task-history.md");
};

export const resolveRuntimeHistoryPaths = (repoRoot) => {
  const commonDir = resolveGitCommonDir(repoRoot);
  const historyDir = path.join(commonDir, ...RUNTIME_HISTORY_DIR_SEGMENTS);
  return {
    commonDir,
    historyDir,
    eventsPath: path.join(historyDir, RUNTIME_EVENTS_FILE),
    metaPath: path.join(historyDir, RUNTIME_META_FILE),
    legacyDir: path.join(historyDir, RUNTIME_LEGACY_DIR),
  };
};

const ensureDocsHistoryFile = (historyPath) => {
  if (fs.existsSync(historyPath)) {
    return;
  }
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(historyPath, HISTORY_HEADER, "utf8");
};

const readDocsHistory = (historyPath) => {
  ensureDocsHistoryFile(historyPath);
  return fs.readFileSync(historyPath, "utf8");
};

const normalizeHeaderValue = (value) => {
  return String(value ?? "").replace(/^`|`$/g, "").trim();
};

const normalizeSpaces = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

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
    key: match[1]
      .toLowerCase()
      .replace(/[()]/g, "")
      .replace(/\s+/g, "_")
      .replace(/[^a-z0-9_а-яё-]/gi, "")
      .replace(/-/g, "_"),
    value: normalizeHeaderValue(match[2] || ""),
  };
};

export const parseTaskHistoryDocument = (content) => {
  const tasks = [];
  const lines = String(content ?? "").split(/\r?\n/);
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

const stableStringify = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, currentValue]) => `${JSON.stringify(key)}:${stableStringify(currentValue)}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

const normalizeEventFields = (fields) => {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
    return {};
  }
  const normalized = {};
  for (const [key, value] of Object.entries(fields)) {
    normalized[key] = value;
  }
  return normalized;
};

const normalizeRuntimeEventInput = (event) => {
  const timestamp = event.eventTimestamp || toIsoDateTime(new Date());
  const normalized = {
    schemaVersion: RUNTIME_SCHEMA_VERSION,
    taskId: String(event.taskId || "").trim(),
    title: String(event.title || "Untitled task"),
    branch: event.branch ? String(event.branch) : null,
    worktreePath: event.worktreePath ? String(event.worktreePath) : null,
    createdAt: event.createdAt ? String(event.createdAt) : timestamp,
    baseRef: event.baseRef ? String(event.baseRef) : "origin/main",
    startedSha: event.startedSha ? String(event.startedSha) : "-",
    eventName: String(event.eventName || "").trim(),
    eventTimestamp: String(timestamp),
    fields: normalizeEventFields(event.fields),
  };
  const digestSource = [
    normalized.taskId,
    normalized.eventName,
    normalized.eventTimestamp,
    stableStringify(normalized.fields),
  ].join("|");
  normalized.eventId = crypto.createHash("sha1").update(digestSource).digest("hex");
  return normalized;
};

const parseRuntimeEventLine = (line) => {
  if (!line || line.trim().length === 0) {
    return null;
  }

  let parsed = null;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  const normalized = normalizeRuntimeEventInput(parsed);
  if (!normalized.taskId || !normalized.eventName) {
    return null;
  }
  return normalized;
};

const readRuntimeEventsFromFile = (eventsPath) => {
  if (!fs.existsSync(eventsPath)) {
    return [];
  }
  const content = fs.readFileSync(eventsPath, "utf8");
  return content
    .split(/\r?\n/)
    .map((line) => parseRuntimeEventLine(line))
    .filter((event) => Boolean(event));
};

const loadRuntimeMeta = (metaPath) => {
  if (!fs.existsSync(metaPath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(metaPath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
};

const saveRuntimeMeta = (metaPath, payload) => {
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
};

const appendRuntimeEventRecord = ({ repoRoot, event }) => {
  const paths = ensureRuntimeHistoryStore({ repoRoot });
  const events = readRuntimeEventsFromFile(paths.eventsPath);
  const existingIds = new Set(events.map((item) => item.eventId));
  if (existingIds.has(event.eventId)) {
    return {
      path: paths.eventsPath,
      inserted: false,
      eventId: event.eventId,
    };
  }

  fs.appendFileSync(paths.eventsPath, `${JSON.stringify(event)}\n`, "utf8");
  return {
    path: paths.eventsPath,
    inserted: true,
    eventId: event.eventId,
  };
};

const importDocsHistoryIntoRuntime = ({ repoRoot, eventsPath }) => {
  const docsPath = resolveHistoryPath(repoRoot);
  if (!fs.existsSync(docsPath)) {
    return 0;
  }

  const content = fs.readFileSync(docsPath, "utf8");
  const tasks = parseTaskHistoryDocument(content);
  if (tasks.length === 0) {
    return 0;
  }

  const existing = new Set(readRuntimeEventsFromFile(eventsPath).map((event) => event.eventId));
  const imported = [];

  for (const task of tasks) {
    const taskFields = task.fields || {};
    const createdAt = taskFields.created_at || task.events?.[0]?.timestamp || toIsoDateTime(new Date());
    const branch = taskFields.branch || null;
    const worktreePath = taskFields.worktree_path || null;
    const baseRef = taskFields.base_ref || "origin/main";
    const startedSha = taskFields.start_sha || "-";

    for (const event of task.events || []) {
      const normalizedEvent = normalizeRuntimeEventInput({
        taskId: task.taskId,
        title: task.title || taskFields.title || "Untitled task",
        branch,
        worktreePath,
        createdAt,
        baseRef,
        startedSha,
        eventName: event.name,
        eventTimestamp: event.timestamp || createdAt,
        fields: event.fields || {},
      });

      if (existing.has(normalizedEvent.eventId)) {
        continue;
      }

      existing.add(normalizedEvent.eventId);
      imported.push(normalizedEvent);
    }
  }

  if (imported.length === 0) {
    return 0;
  }

  const payload = imported.map((event) => JSON.stringify(event)).join("\n");
  fs.appendFileSync(eventsPath, `${payload}\n`, "utf8");
  return imported.length;
};

const ensureRuntimeHistoryStore = ({ repoRoot }) => {
  const paths = resolveRuntimeHistoryPaths(repoRoot);
  fs.mkdirSync(paths.historyDir, { recursive: true });

  if (!fs.existsSync(paths.eventsPath)) {
    fs.writeFileSync(paths.eventsPath, "", "utf8");
  }

  const meta = loadRuntimeMeta(paths.metaPath);
  const stat = fs.statSync(paths.eventsPath);
  const shouldMigrateDocs = stat.size === 0 && !meta.docsMigrationCompleted;
  let importedCount = 0;

  if (shouldMigrateDocs) {
    importedCount = importDocsHistoryIntoRuntime({
      repoRoot,
      eventsPath: paths.eventsPath,
    });
  }

  const nextMeta = {
    schemaVersion: RUNTIME_SCHEMA_VERSION,
    docsMigrationCompleted: shouldMigrateDocs ? true : Boolean(meta.docsMigrationCompleted),
    docsMigrationAt: shouldMigrateDocs ? toIsoDateTime(new Date()) : (meta.docsMigrationAt || null),
    docsMigrationImportedEvents: shouldMigrateDocs ? importedCount : (meta.docsMigrationImportedEvents || 0),
    lastUpdatedAt: toIsoDateTime(new Date()),
  };
  saveRuntimeMeta(paths.metaPath, nextMeta);

  return paths;
};

const normalizeHistoryValueForSnapshot = (value) => {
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

export const collectTaskHistoryFromRuntime = ({ repoRoot }) => {
  const paths = ensureRuntimeHistoryStore({ repoRoot });
  const runtimeEvents = readRuntimeEventsFromFile(paths.eventsPath);
  const taskMap = new Map();
  const orderedTaskIds = [];

  for (const event of runtimeEvents) {
    if (!event.taskId) {
      continue;
    }

    if (!taskMap.has(event.taskId)) {
      orderedTaskIds.push(event.taskId);
      taskMap.set(event.taskId, {
        taskId: event.taskId,
        title: event.title || "Untitled task",
        fields: {
          task_id: event.taskId,
          title: event.title || "Untitled task",
          branch: event.branch || "-",
          worktree_path: event.worktreePath || "-",
          created_at: event.createdAt || event.eventTimestamp,
          base_ref: event.baseRef || "origin/main",
          start_sha: event.startedSha || "-",
        },
        events: [],
      });
    }

    const task = taskMap.get(event.taskId);
    if (task.title === "Untitled task" && event.title) {
      task.title = event.title;
      task.fields.title = event.title;
    }
    if (event.branch) {
      task.fields.branch = event.branch;
    }
    if (event.worktreePath) {
      task.fields.worktree_path = event.worktreePath;
    }
    if (event.createdAt) {
      task.fields.created_at = event.createdAt;
    }
    if (event.baseRef) {
      task.fields.base_ref = event.baseRef;
    }
    if (event.startedSha) {
      task.fields.start_sha = event.startedSha;
    }

    const normalizedFields = {};
    for (const [key, value] of Object.entries(event.fields || {})) {
      normalizedFields[key] = normalizeHistoryValueForSnapshot(value);
    }

    task.events.push({
      name: event.eventName,
      timestamp: event.eventTimestamp,
      fields: normalizedFields,
    });
  }

  return orderedTaskIds.map((taskId) => taskMap.get(taskId));
};

const renderTaskSection = (task) => {
  const header = formatTaskSectionHeader({
    taskId: task.taskId,
    title: task.title || "Untitled task",
    branch: task.fields.branch && task.fields.branch !== "-" ? task.fields.branch : "",
    worktreePath: task.fields.worktree_path && task.fields.worktree_path !== "-" ? task.fields.worktree_path : "",
    createdAt: task.fields.created_at || toIsoDateTime(new Date()),
    baseRef: task.fields.base_ref && task.fields.base_ref !== "-" ? task.fields.base_ref : "origin/main",
    startedSha: task.fields.start_sha && task.fields.start_sha !== "-" ? task.fields.start_sha : "-",
  });

  const sections = [header];
  for (const event of task.events || []) {
    const block = formatHistoryEventBlock({
      eventName: event.name,
      timestamp: event.timestamp,
      fields: event.fields,
    });
    sections.push(block.trimEnd());
    sections.push("");
  }
  sections.push(TASK_SECTION_END(task.taskId));
  sections.push("");
  return `${sections.join("\n")}\n`;
};

const renderTaskHistoryDocument = (tasks) => {
  const sections = [HISTORY_HEADER.trimEnd(), ""];
  for (const task of tasks) {
    sections.push(renderTaskSection(task).trimEnd());
    sections.push("");
  }
  return `${sections.join("\n").trimEnd()}\n`;
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const upsertTaskSection = ({ currentContent, taskId, sectionContent }) => {
  const escapedTaskId = escapeRegExp(taskId);
  const sectionRegex = new RegExp(
    `^## Task ${escapedTaskId} —[\\s\\S]*?^<!-- \\/TASK:${escapedTaskId} -->\\n?`,
    "m",
  );

  if (sectionRegex.test(currentContent)) {
    return currentContent.replace(sectionRegex, sectionContent);
  }

  const trimmed = currentContent.trimEnd();
  if (trimmed.length === 0) {
    return `${sectionContent.trimEnd()}\n`;
  }
  return `${trimmed}\n\n${sectionContent.trimEnd()}\n`;
};

const insertEventBeforeTaskEnd = (historyContent, taskId, eventBlock) => {
  const endMarker = TASK_SECTION_END(taskId);
  if (!historyContent.includes(endMarker)) {
    return null;
  }
  return historyContent.replace(endMarker, `${eventBlock}\n${endMarker}`);
};

const appendNewTaskSection = (historyContent, payload, eventBlock) => {
  const header = formatTaskSectionHeader(payload);
  const section = [header, eventBlock, TASK_SECTION_END(payload.taskId), ""].join("\n");
  const trimmed = historyContent.trimEnd();
  if (trimmed.length === 0) {
    return `${section}\n`;
  }
  return `${trimmed}\n\n${section}\n`;
};

const appendTaskHistoryEventToDocs = ({
  repoRoot,
  taskId,
  title,
  branch,
  worktreePath,
  createdAt,
  baseRef,
  startedSha,
  eventName,
  eventTimestamp,
  fields,
}) => {
  const historyPath = resolveHistoryPath(repoRoot);
  const historyContent = readDocsHistory(historyPath);
  const timestamp = eventTimestamp || toIsoDateTime(new Date());
  const eventBlock = formatHistoryEventBlock({
    eventName,
    timestamp,
    fields,
  });

  const payload = {
    taskId,
    title: title || "Untitled task",
    branch,
    worktreePath,
    createdAt: createdAt || timestamp,
    baseRef: baseRef || "origin/main",
    startedSha: startedSha || "-",
  };

  const updatedExisting = insertEventBeforeTaskEnd(historyContent, taskId, eventBlock);
  const nextContent =
    updatedExisting === null
      ? appendNewTaskSection(historyContent, payload, eventBlock)
      : updatedExisting;

  fs.writeFileSync(historyPath, nextContent, "utf8");
  return historyPath;
};

export const appendTaskHistoryEvent = ({
  repoRoot,
  taskId,
  title,
  branch,
  worktreePath,
  createdAt,
  baseRef,
  startedSha,
  eventName,
  eventTimestamp,
  fields,
  sink = "runtime",
}) => {
  if (!VALID_SINKS.has(sink)) {
    throw new Error(`Unsupported sink: ${sink}. Expected one of: runtime, docs, both.`);
  }

  const normalizedEvent = normalizeRuntimeEventInput({
    taskId,
    title,
    branch,
    worktreePath,
    createdAt,
    baseRef,
    startedSha,
    eventName,
    eventTimestamp,
    fields,
  });

  let runtimePath = null;
  if (sink === "runtime" || sink === "both") {
    runtimePath = appendRuntimeEventRecord({
      repoRoot,
      event: normalizedEvent,
    }).path;
  }

  let docsPath = null;
  if (sink === "docs" || sink === "both") {
    docsPath = appendTaskHistoryEventToDocs({
      repoRoot,
      taskId: normalizedEvent.taskId,
      title: normalizedEvent.title,
      branch: normalizedEvent.branch,
      worktreePath: normalizedEvent.worktreePath,
      createdAt: normalizedEvent.createdAt,
      baseRef: normalizedEvent.baseRef,
      startedSha: normalizedEvent.startedSha,
      eventName: normalizedEvent.eventName,
      eventTimestamp: normalizedEvent.eventTimestamp,
      fields: normalizedEvent.fields,
    });
  }

  return runtimePath || docsPath || resolveHistoryPath(repoRoot);
};

/**
 * @param {{ repoRoot: string; taskId?: string | null; dryRun?: boolean }} params
 * @returns {{ historyPath: string; changed: boolean; taskId: string | null; dryRun: boolean }}
 */
export const syncTaskHistorySnapshot = ({ repoRoot, taskId = null, dryRun = false }) => {
  const tasks = collectTaskHistoryFromRuntime({ repoRoot });
  const historyPath = resolveHistoryPath(repoRoot);
  const currentContent = fs.existsSync(historyPath)
    ? fs.readFileSync(historyPath, "utf8")
    : HISTORY_HEADER;

  let nextContent = "";
  if (taskId) {
    const targetTask = tasks.find((task) => task.taskId === taskId);
    if (!targetTask) {
      throw new Error(`Task ${taskId} not found in runtime history.`);
    }
    nextContent = upsertTaskSection({
      currentContent,
      taskId,
      sectionContent: renderTaskSection(targetTask),
    });
  } else {
    nextContent = renderTaskHistoryDocument(tasks);
  }

  const changed = currentContent !== nextContent;
  if (!dryRun && changed) {
    fs.mkdirSync(path.dirname(historyPath), { recursive: true });
    fs.writeFileSync(historyPath, nextContent, "utf8");
  }

  return {
    historyPath,
    changed,
    taskId: taskId || null,
    dryRun: Boolean(dryRun),
  };
};

export const tailTaskHistory = ({ repoRoot, lines = 80, source = "runtime" }) => {
  if (!VALID_SOURCES.has(source)) {
    throw new Error(`Unsupported source: ${source}. Expected one of: runtime, docs.`);
  }

  let content = "";
  let historyPath = "";
  if (source === "docs") {
    historyPath = resolveHistoryPath(repoRoot);
    content = readDocsHistory(historyPath);
  } else {
    const paths = ensureRuntimeHistoryStore({ repoRoot });
    historyPath = paths.eventsPath;
    const tasks = collectTaskHistoryFromRuntime({ repoRoot });
    content = renderTaskHistoryDocument(tasks);
  }

  const allLines = content.split("\n");
  return {
    historyPath,
    content: allLines.slice(Math.max(allLines.length - lines, 0)).join("\n"),
  };
};

const parseCliArgs = (argv) => {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i += 1;
      }
    } else {
      args._.push(arg);
    }
  }
  return args;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-history.mjs append --payload '<json>'");
  console.log("  node scripts/worktree-history.mjs tail [--lines 80] [--source runtime|docs]");
  console.log("  node scripts/worktree-history.mjs sync [--task-id <id>] [--dry-run]");
};

const runCli = () => {
  const args = parseCliArgs(process.argv.slice(2));
  const command = args._[0] || "tail";
  const repoRoot = resolveRepoRoot();

  if (command === "append") {
    if (!args.payload || typeof args.payload !== "string") {
      throw new Error("append command requires --payload '<json>'.");
    }
    const payload = JSON.parse(args.payload);
    const historyPath = appendTaskHistoryEvent({
      repoRoot,
      taskId: payload.taskId,
      title: payload.title,
      branch: payload.branch,
      worktreePath: payload.worktreePath,
      createdAt: payload.createdAt,
      baseRef: payload.baseRef,
      startedSha: payload.startedSha,
      eventName: payload.eventName,
      eventTimestamp: payload.eventTimestamp,
      fields: payload.fields,
      sink: typeof args.sink === "string" ? args.sink : (payload.sink || "runtime"),
    });
    console.log(`History updated: ${historyPath}`);
    return;
  }

  if (command === "tail") {
    const parsedLines =
      typeof args.lines === "string" ? Number.parseInt(args.lines, 10) : 80;
    const lines = Number.isNaN(parsedLines) ? 80 : parsedLines;
    const source = typeof args.source === "string" ? args.source : "runtime";
    const output = tailTaskHistory({ repoRoot, lines, source });
    console.log(`# ${output.historyPath}`);
    console.log(output.content);
    return;
  }

  if (command === "sync") {
    const taskId = typeof args["task-id"] === "string" ? args["task-id"] : null;
    const dryRun = args["dry-run"] === true;
    const result = syncTaskHistorySnapshot({
      repoRoot,
      taskId,
      dryRun,
    });
    console.log(
      JSON.stringify(
        {
          status: "ok",
          historyPath: result.historyPath,
          changed: result.changed,
          taskId: result.taskId,
          dryRun: result.dryRun,
        },
        null,
        2,
      ),
    );
    return;
  }

  printUsage();
  throw new Error(`Unknown command: ${command}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-history] ${message}`);
    process.exit(1);
  }
}
