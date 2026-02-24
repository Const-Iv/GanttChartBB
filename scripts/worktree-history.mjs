#!/usr/bin/env node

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

const ensureHistoryFile = (historyPath) => {
  if (fs.existsSync(historyPath)) {
    return;
  }
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(
    historyPath,
      [
        "# Task History",
        "",
        "Журнал автоматического конвейера worktree-задач (`START`, `PREVIEW_READY`, `QA_CHECKPOINT`, `QA_REUSE`, `QA_ATTEMPT`, `TRIZ_TRIGGER`, `TRIZ_APPLIED`, `USER_DECISION`, `COMMIT_PUSH`, `MERGE_MAIN`, `PUSH_MAIN`, `CLEANUP`, `FINISH`).",
        "",
      ].join("\n"),
    "utf8",
  );
};

const readHistory = (historyPath) => {
  ensureHistoryFile(historyPath);
  return fs.readFileSync(historyPath, "utf8");
};

export const resolveHistoryPath = (repoRoot) => {
  return path.join(repoRoot, "Docs", "task-history.md");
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
}) => {
  const historyPath = resolveHistoryPath(repoRoot);
  const historyContent = readHistory(historyPath);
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

export const tailTaskHistory = ({ repoRoot, lines = 80 }) => {
  const historyPath = resolveHistoryPath(repoRoot);
  const content = readHistory(historyPath);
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
  console.log("  node scripts/worktree-history.mjs tail [--lines 80]");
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
    });
    console.log(`History updated: ${historyPath}`);
    return;
  }

  if (command === "tail") {
    const parsedLines =
      typeof args.lines === "string" ? Number.parseInt(args.lines, 10) : 80;
    const lines = Number.isNaN(parsedLines) ? 80 : parsedLines;
    const output = tailTaskHistory({ repoRoot, lines });
    console.log(`# ${output.historyPath}`);
    console.log(output.content);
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
