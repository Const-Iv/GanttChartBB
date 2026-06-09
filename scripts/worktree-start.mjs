#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  buildTaskWorktreePath,
  createTaskId,
  encodeBranchName,
  normalizePorcelainStatusOutput,
  parsePorcelainStatusEntries,
  slugifyTaskTitle,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";
import {
  OPERATIONAL_ARTIFACTS_VERSION,
  OPERATIONAL_SYNC_STATUS,
} from "./worktree-operational-docs.mjs";
import {
  describeTaskWorktreeDependencyFailure,
  ensureTaskWorktreeDependencies,
} from "./dependency-preflight.mjs";

const EXIT_DIRTY_TREE = 21;
const EXIT_UNSUPPORTED_ALLOW_DIRTY = 22;
const DEFAULT_DB_RELATIVE_PATH = path.join("backend", "data", "gantt-bb.sqlite");
const CODEX_OPEN_READBACK_TIMEOUT_MS = 20000;
const CODEX_OPEN_READBACK_POLL_MS = 500;
const CODEX_APP_SERVER_THREAD_TIMEOUT_MS = 20000;
const CODEX_DEEP_LINK_SETTLE_MS = 1200;

const parseArgs = (argv) => {
  const parsed = {
    title: "",
    seedMessage: "",
    baseRef: "origin/main",
    allowDirtyRequested: false,
    copyMainDb: true,
    open: true,
    newChat: true,
    sendSeedMessage: true,
    goalSeed: true,
    _: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--title") {
      parsed.title = argv[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (arg === "--base-ref") {
      parsed.baseRef = argv[i + 1] ?? "origin/main";
      i += 1;
      continue;
    }
    if (arg === "--seed-message") {
      parsed.seedMessage = argv[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (arg === "--allow-dirty") {
      parsed.allowDirtyRequested = true;
      continue;
    }
    if (arg === "--no-copy-main-db") {
      parsed.copyMainDb = false;
      continue;
    }
    if (arg === "--no-open") {
      parsed.open = false;
      continue;
    }
    if (arg === "--no-new-chat") {
      parsed.newChat = false;
      continue;
    }
    if (arg === "--no-seed-message") {
      parsed.sendSeedMessage = false;
      continue;
    }
    if (arg === "--no-goal-seed") {
      parsed.goalSeed = false;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    parsed._.push(arg);
  }

  if (!parsed.title) {
    parsed.title = parsed._.join(" ").trim();
  }
  if (!parsed.seedMessage) {
    parsed.seedMessage = parsed.title;
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-start.mjs --title \"Тело задачи\"");
  console.log("Options:");
  console.log("  --base-ref <ref>     Base ref for new branch (default: origin/main)");
  console.log("  --seed-message <txt> Message to send in new chat (default: title)");
  console.log("  --allow-dirty        Deprecated and rejected; task:start now requires a clean tree");
  console.log("  --no-copy-main-db    Skip copying SQLite DB from local main worktree");
  console.log("  --no-open            Do not auto-open Codex Desktop for created worktree");
  console.log("  --no-new-chat        Open workspace but skip best-effort new chat trigger");
  console.log("  --no-seed-message    Create new chat but do not auto-send seed message");
  console.log("  --no-goal-seed       Send raw seed message instead of wrapping it in /goal context");
};

const runCommand = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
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

const resolveGitCommonDir = (repoRoot) => {
  const result = runCommand("git", ["rev-parse", "--git-common-dir"], { cwd: repoRoot });
  const raw = result.stdout.trim();
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
};

const ensureTaskStateDir = (commonDir) => {
  const taskDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  fs.mkdirSync(taskDir, { recursive: true });
  return taskDir;
};

const saveTaskState = (commonDir, branch, payload) => {
  const taskDir = ensureTaskStateDir(commonDir);
  const statePath = path.join(taskDir, `${encodeBranchName(branch)}.json`);
  fs.writeFileSync(statePath, JSON.stringify(payload, null, 2), "utf8");
  return statePath;
};

const getCodexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), ".codex");

const findCodexStateDb = (codexHome = getCodexHome()) => {
  let entries = [];
  try {
    entries = fs.readdirSync(codexHome);
  } catch {
    return null;
  }
  const candidates = [];
  for (const entry of entries) {
    if (!/^state_\d+\.sqlite$/.test(entry)) {
      continue;
    }
    const candidate = path.join(codexHome, entry);
    try {
      candidates.push({ path: candidate, mtimeMs: fs.statSync(candidate).mtimeMs });
    } catch {
      // Ignore files that disappear while Codex state is being updated.
    }
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs || b.path.localeCompare(a.path));
  return candidates[0]?.path ?? null;
};

const sqliteQuote = (value) => `'${String(value).replace(/'/g, "''")}'`;

/**
 * @param {{
 *   cwd: string,
 *   codexHome?: string,
 *   worktreePath: string,
 *   notBeforeMs: number,
 *   expectedFirstUserMessage?: string | null,
 * }} params
 */
export const findCodexThreadForWorktree = ({
  cwd,
  codexHome = getCodexHome(),
  worktreePath,
  notBeforeMs,
  expectedFirstUserMessage = null,
}) => {
  const dbPath = findCodexStateDb(codexHome);
  if (!dbPath) {
    return {
      threadId: null,
      diagnostic: `No Codex thread was observed for cwd ${worktreePath}: Codex state db was not found.`,
    };
  }
  const seedFilter =
    expectedFirstUserMessage === null
      ? ""
      : ` and first_user_message = ${sqliteQuote(expectedFirstUserMessage)}`;
  const query = [
    "select id from threads",
    `where archived = 0 and source <> 'exec' and cwd = ${sqliteQuote(worktreePath)} and coalesce(created_at_ms, created_at * 1000) >= ${Math.floor(
      notBeforeMs,
    )}${seedFilter}`,
    "order by coalesce(created_at_ms, created_at * 1000) desc limit 1;",
  ].join(" ");
  const result = spawnSync("sqlite3", [dbPath, query], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  if (result.status !== 0 || result.error) {
    return {
      threadId: null,
      diagnostic: `No Codex thread was observed for cwd ${worktreePath}: sqlite read-back failed (${String(
        result.status ?? result.error?.message ?? "unknown",
      )}).`,
    };
  }
  const threadId = result.stdout.trim().split("\n").find(Boolean) ?? null;
  return { threadId, diagnostic: null };
};

const sleepSync = (ms) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

const waitForCodexThread = ({
  cwd,
  worktreePath,
  notBeforeMs,
  expectedFirstUserMessage = null,
  breakOnMissingStateDb = true,
  timeoutMs = CODEX_OPEN_READBACK_TIMEOUT_MS,
}) => {
  const deadline = Date.now() + timeoutMs;
  let lastDiagnostic = null;
  do {
    const result = findCodexThreadForWorktree({
      cwd,
      worktreePath,
      notBeforeMs,
      expectedFirstUserMessage,
    });
    if (result.threadId) {
      return result;
    }
    lastDiagnostic = result.diagnostic;
    if (breakOnMissingStateDb && lastDiagnostic?.includes("state db was not found")) {
      break;
    }
    sleepSync(CODEX_OPEN_READBACK_POLL_MS);
  } while (Date.now() < deadline);
  return {
    threadId: null,
    diagnostic:
      lastDiagnostic ??
      `No Codex thread was observed for cwd ${worktreePath}${expectedFirstUserMessage === null ? "" : " with matching first user message"} within ${timeoutMs}ms.`,
  };
};

const buildSkippedOpenInfo = (worktreePath) => ({
  opened: false,
  openAttempted: false,
  openStatus: "skipped",
  openedChat: false,
  openThreadId: null,
  openDiagnostics: "Codex auto-open skipped by --no-open or STARTER_NO_OPEN=1.",
  openCommand: `codex app ${JSON.stringify(worktreePath)}`,
  newChatRequested: false,
  newChatTriggered: false,
  seedMessageRequested: false,
  seedMessageAttempted: false,
  seedMessageSent: false,
  warning: null,
});

export const buildCodexNewThreadUrl = ({ worktreePath, seedMessage, sendSeedMessage }) => {
  const params = new URLSearchParams();
  params.set("path", worktreePath);
  if (sendSeedMessage && seedMessage) {
    params.set("prompt", seedMessage);
  }
  return `codex://new?${params.toString()}`;
};

const openCodexNewThreadComposer = ({ worktreePath, seedMessage, sendSeedMessage }) => {
  const url = buildCodexNewThreadUrl({ worktreePath, seedMessage, sendSeedMessage });
  const command = `open ${JSON.stringify(url)}`;
  if (process.platform !== "darwin") {
    return {
      ok: false,
      command,
      diagnostic: "Codex new-thread deep link is only supported on macOS.",
    };
  }
  const result = spawnSync("open", [url], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  if (result.error || result.status !== 0) {
    const stderr = result.stderr?.trim() ?? "";
    return {
      ok: false,
      command,
      diagnostic: `Codex new-thread deep link failed: ${result.error?.message || stderr || `exit ${String(result.status)}`}`,
    };
  }
  return {
    ok: true,
    command,
    diagnostic: sendSeedMessage
      ? "Codex new-thread deep link opened the target worktree composer with the seed prompt."
      : "Codex new-thread deep link opened the target worktree composer.",
  };
};

const createCodexThreadViaAppServer = ({ worktreePath, seedMessage, sendSeedMessage }) =>
  new Promise((resolve) => {
    const child = spawn("codex", ["app-server", "--listen", "stdio://"], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let threadId = null;

    const finish = (value) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      if (!child.killed) {
        child.kill("SIGTERM");
      }
      resolve(value);
    };

    const send = (message) => {
      if (settled || child.stdin.destroyed || child.stdin.writableEnded) {
        return false;
      }
      try {
        child.stdin.write(`${JSON.stringify(message)}\n`);
        return true;
      } catch (error) {
        finish({
          threadId: null,
          diagnostic: `Codex app-server fallback failed while sending a request: ${error.message}`,
        });
        return false;
      }
    };

    const timeout = setTimeout(() => {
      finish({
        threadId: null,
        diagnostic: `Codex app-server fallback timed out after ${CODEX_APP_SERVER_THREAD_TIMEOUT_MS}ms.`,
      });
    }, CODEX_APP_SERVER_THREAD_TIMEOUT_MS);

    const handleLine = (line) => {
      if (!line.trim()) {
        return;
      }
      let message = null;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (message.id === 1 && message.result) {
        send({
          method: "thread/start",
          id: 2,
          params: {
            cwd: worktreePath,
            experimentalRawEvents: false,
            persistExtendedHistory: true,
          },
        });
        return;
      }
      if (message.id === 2 && message.result?.thread?.id) {
        threadId = message.result.thread.id;
        if (sendSeedMessage) {
          send({
            method: "turn/start",
            id: 3,
            params: {
              threadId,
              input: [
                {
                  type: "text",
                  text: seedMessage ?? "",
                  text_elements: [],
                },
              ],
            },
          });
          return;
        }
        finish({
          threadId,
          diagnostic: "Codex app-server fallback created a thread for the worktree.",
        });
        return;
      }
      if (message.id === 3 && message.result?.turn) {
        finish({
          threadId,
          diagnostic: "Codex app-server fallback created a thread and started the seed turn.",
        });
      }
      if (message.error) {
        finish({
          threadId: null,
          diagnostic: `Codex app-server fallback failed: ${JSON.stringify(message.error)}`,
        });
      }
    };

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      const lines = stdout.split(/\r?\n/);
      stdout = lines.pop() ?? "";
      for (const line of lines) {
        handleLine(line);
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      finish({
        threadId: null,
        diagnostic: `Codex app-server fallback failed: ${error.message}`,
      });
    });
    child.stdin.on("error", (error) => {
      finish({
        threadId: null,
        diagnostic: `Codex app-server fallback stdin failed: ${error.message}`,
      });
    });
    child.on("close", () => {
      if (!settled) {
        finish({
          threadId: null,
          diagnostic: `Codex app-server fallback exited before creating a thread.${stderr ? ` stderr: ${stderr.trim()}` : ""}`,
        });
      }
    });

    send({
      method: "initialize",
      id: 1,
      params: {
        clientInfo: {
          name: "gantt-bb-worktree-start",
          version: "1",
        },
        capabilities: {
          experimentalApi: true,
        },
      },
    });
  });

export const openCodexDesktop = async ({
  worktreePath,
  requestNewChat,
  sendSeedMessage,
  seedMessage,
  openDeepLink = true,
}) => {
  const openCommand = `codex app ${JSON.stringify(worktreePath)}`;
  const notBeforeMs = Date.now() - 1000;
  const appOpen = spawnSync("codex", ["app", worktreePath], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  const openOk = !appOpen.error && appOpen.status === 0;
  const result = {
    opened: false,
    openAttempted: true,
    openStatus: openOk ? "unverified" : "failed",
    openedChat: false,
    openThreadId: null,
    openDiagnostics: null,
    openCommand,
    newChatRequested: requestNewChat,
    newChatTriggered: false,
    seedMessageRequested: sendSeedMessage && requestNewChat,
    seedMessageAttempted: false,
    seedMessageSent: false,
    warning: null,
  };

  if (!openOk) {
    const stderr = appOpen.stderr?.trim() ?? "";
    const reason = appOpen.error?.message || stderr || `exit ${String(appOpen.status)}`;
    result.openDiagnostics = `codex app failed: ${reason}`;
    result.warning = `Cannot open Codex Desktop automatically: ${reason}`;
    return result;
  }

  let deepLinkInfo = null;
  if (requestNewChat && openDeepLink) {
    deepLinkInfo = openCodexNewThreadComposer({
      worktreePath,
      seedMessage,
      sendSeedMessage,
    });
    result.openCommand = `${openCommand}; ${deepLinkInfo.command}`;
    if (deepLinkInfo.ok) {
      sleepSync(CODEX_DEEP_LINK_SETTLE_MS);
    }
  }

  if (requestNewChat) {
    const appleScript = [
      "on run argv",
      "  set shouldSend to (item 1 of argv) is equal to \"1\"",
      "  set seedText to item 2 of argv",
      'tell application "Codex" to activate',
      "delay 0.7",
      'tell application "System Events"',
      '  if exists process "Codex" then',
      '    tell process "Codex"',
      "      set frontmost to true",
      '      click menu item "New Chat" of menu "File" of menu bar 1',
      "      delay 0.7",
      "      if shouldSend then",
      "        set previousClipboard to the clipboard",
      "        set the clipboard to seedText",
      "        delay 0.1",
      '        keystroke "v" using {command down}',
      "        delay 0.2",
      "        key code 36",
      "        delay 0.1",
      "        set the clipboard to previousClipboard",
      "      end if",
      "    end tell",
      "  end if",
      "end tell",
      "end run",
    ].join("\n");

    const newChatTrigger = spawnSync(
      "osascript",
      [
        "-e",
        appleScript,
        sendSeedMessage ? "1" : "0",
        seedMessage ?? "",
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: process.env,
      },
    );

    const triggerOk = !newChatTrigger.error && newChatTrigger.status === 0;
    result.newChatTriggered = triggerOk;
    if (triggerOk && sendSeedMessage) {
      result.seedMessageAttempted = true;
    }
    if (!triggerOk) {
      const stderr = newChatTrigger.stderr?.trim() ?? "";
      const reason = newChatTrigger.error?.message || stderr || `exit ${String(newChatTrigger.status)}`;
      result.warning =
        "Workspace opened, but automatic new-chat/message trigger failed. " +
        `Open a new chat manually in path ${worktreePath}. Reason: ${reason}`;
    }
  }

  const readBack = waitForCodexThread({
    cwd: process.cwd(),
    worktreePath,
    notBeforeMs,
    expectedFirstUserMessage:
      requestNewChat && sendSeedMessage && result.seedMessageAttempted ? seedMessage ?? "" : null,
  });
  if (readBack.threadId) {
    result.openStatus = "verified";
    result.openedChat = true;
    result.opened = true;
    result.openThreadId = readBack.threadId;
    if (result.seedMessageAttempted) {
      result.seedMessageSent = true;
    }
    result.openDiagnostics = result.seedMessageAttempted
      ? "Codex thread read-back matched the created worktree cwd and first user message."
      : "Codex thread read-back matched the created worktree cwd.";
    return result;
  }

  if (requestNewChat) {
    const fallback = await createCodexThreadViaAppServer({
      worktreePath,
      seedMessage,
      sendSeedMessage,
    });
    if (fallback.threadId) {
      const fallbackReadBack = waitForCodexThread({
        cwd: process.cwd(),
        worktreePath,
        notBeforeMs,
        expectedFirstUserMessage:
          sendSeedMessage ? seedMessage ?? "" : null,
        breakOnMissingStateDb: false,
        timeoutMs: 5000,
      });
      if (fallbackReadBack.threadId) {
        result.openStatus = "verified";
        result.openedChat = true;
        result.opened = openOk;
        result.openThreadId = fallbackReadBack.threadId;
        result.seedMessageAttempted = result.seedMessageAttempted || sendSeedMessage;
        result.seedMessageSent = Boolean(sendSeedMessage);
        result.openDiagnostics =
          "Codex thread read-back matched the created worktree cwd after app-server fallback.";
        result.warning = null;
        return result;
      }
      result.openDiagnostics = fallbackReadBack.diagnostic ?? fallback.diagnostic;
    }
    result.openDiagnostics = [
      readBack.diagnostic,
      result.openDiagnostics,
      deepLinkInfo?.diagnostic,
      fallback.diagnostic,
    ]
      .filter(Boolean)
      .join(" ");
  }

  result.openStatus = "unverified";
  result.openDiagnostics =
    result.openDiagnostics ||
    readBack.diagnostic ||
    `No Codex thread was observed for cwd ${worktreePath} after a successful codex app launch attempt.`;
  result.warning =
    result.warning ??
    `Workspace open was attempted, but no Codex thread was observed for ${worktreePath}.`;
  return result;
};

export const buildGoalSeedMessage = ({ title, request }) => {
  const taskText = String(request || title || "").trim();
  const titleText = String(title || taskText || "GanttBB task").trim();

  return [
    "/goal Выполни задачу GanttBB до проверяемого результата.",
    "",
    `Название задачи: ${titleText}`,
    "",
    "Задача пользователя:",
    taskText || titleText,
    "",
    "Контекст и источники правды:",
    "- Сначала прочитай AGENTS.md, .memory-bank/index.md и только релевантные memory-файлы.",
    "- Сохраняй связь с .memory-bank/product-charter.md: безопасность данных, task conveyor, QA-gates и preview flow важнее удобства автоматизации.",
    "- Используй .memory-bank/project-context.md, .memory-bank/code-rules.md, .memory-bank/qa-playbook.md и CODEX_MEMORY.md как обязательные правила работы.",
    "- Не полагайся на скрытый set_goal() API; этот seed должен быть достаточным как обычный prompt, если slash-команда недоступна.",
    "",
    "Перед исполнением зафиксируй:",
    "- цель задачи;",
    "- Definition of Done;",
    "- impact zone: ui / api / core / governance / ops;",
    "- safety boundaries: main, секреты, SQLite, production данные, destructive actions;",
    "- проверки, которые докажут результат.",
    "",
    "Исполняй цикл:",
    "- goal -> smallest useful change -> relevant deterministic check -> inspect result -> fix next blocker -> rerun check;",
    "- после каждого логического code-change batch запускай релевантную deterministic check;",
    "- для code changes перед done обязателен npm run qa:agent;",
    "- в managed codex/* task worktree используй npm run task:qa:agent только когда нужен conveyor checkpoint или frontend/backend preview evidence;",
    "- не поднимай frontend/backend только ради финального preview для governance, ops, docs, scripts-only, tests-only и других non-runtime задач;",
    "- для user-visible UI изменений заранее определи browser oracle и проверь реальный интерфейс;",
    "- для governance/agent-behavior изменений обнови Codex-primary rules и eval spec в .memory-bank/eval-specs/.",
    "",
    "Stop conditions:",
    "- high-impact product ambiguity;",
    "- destructive/data/prod/secret/main-worktree action без явного разрешения;",
    "- missing permission or credential;",
    "- unresolved merge/conflict requiring human choice;",
    "- exhausted retryable QA chunk;",
    "- baseline/infra blocker outside task scope;",
    "- product tradeoff with multiple valid outcomes.",
    "",
    "Финальный отчет:",
    "- что изменено;",
    "- какие проверки прошли или почему заблокированы;",
    "- остаточные риски;",
    "- TRIZ-вклад один раз, по правилам проекта.",
  ].join("\n");
};

export const resolveTaskSeedMessage = ({ title, seedMessage, goalSeed }) => {
  if (goalSeed === false) {
    return seedMessage;
  }
  return buildGoalSeedMessage({
    title,
    request: seedMessage,
  });
};

const buildSeedPreview = (seedMessage) => {
  if (!seedMessage) {
    return "";
  }
  const singleLine = seedMessage.replace(/\s+/g, " ").trim();
  return singleLine.length > 180 ? `${singleLine.slice(0, 180)}...` : singleLine;
};

const formatShellValue = (value) => JSON.stringify(String(value ?? ""));

export const buildRetryTaskStartCommand = (args) => {
  const parts = [
    "npm run task:start --",
    "--title",
    formatShellValue(args.title),
  ];

  if (args.seedMessage && args.seedMessage !== args.title) {
    parts.push("--seed-message", formatShellValue(args.seedMessage));
  }
  if (args.baseRef && args.baseRef !== "origin/main") {
    parts.push("--base-ref", formatShellValue(args.baseRef));
  }
  if (!args.copyMainDb) {
    parts.push("--no-copy-main-db");
  }
  if (!args.open) {
    parts.push("--no-open");
  }
  if (!args.newChat) {
    parts.push("--no-new-chat");
  }
  if (!args.sendSeedMessage) {
    parts.push("--no-seed-message");
  }
  if (args.goalSeed === false) {
    parts.push("--no-goal-seed");
  }

  return parts.join(" ");
};

const describeDirtyEntry = (entry) => {
  const labels = [];
  if (entry.isUntracked) {
    labels.push("untracked");
  } else {
    if (entry.hasStagedChange) {
      labels.push("staged");
    }
    if (entry.hasUnstagedChange) {
      labels.push("unstaged");
    }
    if (labels.length === 0) {
      labels.push(`status ${entry.indexStatus}${entry.worktreeStatus}`);
    }
  }

  const renameSuffix =
    entry.originalPath && entry.originalPath !== entry.path
      ? ` (from ${entry.originalPath})`
      : "";
  return `${labels.join(", ")} | ${entry.path}${renameSuffix} | ${entry.raw}`;
};

export const buildDirtyTreeGuardLines = ({
  statusOutput,
  retryCommand,
  allowDirtyRequested = false,
}) => {
  const entries = parsePorcelainStatusEntries(statusOutput);
  const stagedCount = entries.filter((entry) => entry.hasStagedChange).length;
  const unstagedCount = entries.filter((entry) => entry.hasUnstagedChange).length;
  const untrackedCount = entries.filter((entry) => entry.isUntracked).length;
  const lines = [];

  if (allowDirtyRequested) {
    lines.push("[worktree-start] Флаг --allow-dirty больше не поддерживается и не может обойти preflight.");
  }

  lines.push("[worktree-start] Новая task-ветка не создана.");
  lines.push("[worktree-start] Новый task worktree можно создать только из чистого рабочего дерева.");

  if (entries.length > 0) {
    lines.push("[worktree-start] Что осталось незакоммиченным:");
    for (const entry of entries) {
      lines.push(`- ${describeDirtyEntry(entry)}`);
    }
    lines.push(
      `[worktree-start] Сводка: staged ${stagedCount}, unstaged ${unstagedCount}, untracked ${untrackedCount}.`,
    );
    lines.push("[worktree-start] Что можно сделать сейчас:");
    lines.push("- Просмотреть изменения: git status --short && git diff --stat && git diff --cached --stat");
    lines.push('- Зафиксировать текущую работу: git add -A && git commit -m "WIP: save local changes"');
    lines.push('- Временно убрать изменения из дерева: git stash push -u -m "task-start-preflight"');
  } else {
    lines.push("[worktree-start] Рабочее дерево уже чистое; повторите команду без --allow-dirty.");
  }

  lines.push(`[worktree-start] После очистки дерева повторите: ${retryCommand}`);
  return lines;
};

export const parseWorktreePorcelain = (content) => {
  const lines = String(content ?? "").split(/\r?\n/);
  const worktrees = [];
  let current = null;

  const flush = () => {
    if (current?.path) {
      worktrees.push(current);
    }
    current = null;
  };

  for (const line of lines) {
    if (line.startsWith("worktree ")) {
      flush();
      current = {
        path: line.slice("worktree ".length),
        branch: null,
      };
      continue;
    }

    if (!current || line.length === 0) {
      continue;
    }

    if (line.startsWith("branch ")) {
      current.branch = line
        .slice("branch ".length)
        .replace(/^refs\/heads\//, "");
    }
  }

  flush();
  return worktrees;
};

export const resolveMainWorktreeDbPath = ({ repoRoot, worktreeListOutput }) => {
  const parsed = parseWorktreePorcelain(worktreeListOutput);
  const mainWorktreePath = parsed.find((entry) => entry.branch === "main")?.path ?? null;
  const candidates = [
    mainWorktreePath ? path.join(mainWorktreePath, DEFAULT_DB_RELATIVE_PATH) : null,
    path.join(repoRoot, DEFAULT_DB_RELATIVE_PATH),
  ].filter(Boolean);

  const uniqueCandidates = Array.from(new Set(candidates));
  for (const candidate of uniqueCandidates) {
    if (!fs.existsSync(candidate)) {
      continue;
    }
    const stat = fs.statSync(candidate);
    if (stat.isFile() && stat.size > 0) {
      return candidate;
    }
  }
  return null;
};

const copyIfExists = (sourcePath, targetPath) => {
  if (!fs.existsSync(sourcePath)) {
    return false;
  }
  fs.copyFileSync(sourcePath, targetPath);
  return true;
};

export const bootstrapWorktreeDb = ({ repoRoot, worktreePath, copyMainDb }) => {
  const targetDbPath = path.join(worktreePath, DEFAULT_DB_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });

  if (!copyMainDb) {
    return {
      copied: false,
      skipped: true,
      reason: "disabled_by_flag",
      sourceDbPath: null,
      targetDbPath,
      copiedSidecars: [],
    };
  }

  const worktreeListOutput = runCommand("git", ["worktree", "list", "--porcelain"], {
    cwd: repoRoot,
  }).stdout;

  const sourceDbPath = resolveMainWorktreeDbPath({
    repoRoot,
    worktreeListOutput,
  });

  if (!sourceDbPath) {
    return {
      copied: false,
      skipped: false,
      reason: "source_db_not_found",
      sourceDbPath: null,
      targetDbPath,
      copiedSidecars: [],
    };
  }

  fs.copyFileSync(sourceDbPath, targetDbPath);
  const copiedSidecars = [];
  for (const suffix of ["-wal", "-shm"]) {
    if (copyIfExists(`${sourceDbPath}${suffix}`, `${targetDbPath}${suffix}`)) {
      copiedSidecars.push(suffix);
    }
  }

  return {
    copied: true,
    skipped: false,
    reason: null,
    sourceDbPath,
    targetDbPath,
    copiedSidecars,
  };
};

const buildDependencyBootstrapRecord = (dependencyBootstrap, timestamp) => {
  return {
    dependencyBootstrapStatus: dependencyBootstrap.status,
    dependencyBootstrapAt: timestamp,
    dependencyBootstrapFailure:
      dependencyBootstrap.status === "ready"
        ? null
        : describeTaskWorktreeDependencyFailure(dependencyBootstrap),
    dependencyBootstrapRootStatus: dependencyBootstrap.root.status,
    dependencyBootstrapBackendStatus: dependencyBootstrap.backend?.status ?? null,
    dependencyBootstrapRootInstalled: dependencyBootstrap.root.status === "installed",
    dependencyBootstrapBackendInstalled: dependencyBootstrap.backend?.status === "installed",
  };
};

const run = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (process.env.STARTER_NO_OPEN === "1") {
    args.open = false;
  }
  if (args.help) {
    printUsage();
    return;
  }

  if (!args.title) {
    throw new Error("Task title is required. Use --title \"...\".");
  }

  const repoRoot = resolveRepoRoot();
  const commonDir = resolveGitCommonDir(repoRoot);
  const dirtyStatus = normalizePorcelainStatusOutput(
    runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout,
  );
  const changedEntries = parsePorcelainStatusEntries(dirtyStatus);

  if (args.allowDirtyRequested || changedEntries.length > 0) {
    const retryCommand = buildRetryTaskStartCommand(args);
    const lines = buildDirtyTreeGuardLines({
      statusOutput: dirtyStatus,
      retryCommand,
      allowDirtyRequested: args.allowDirtyRequested,
    });
    for (const line of lines) {
      console.error(line);
    }
    process.exit(args.allowDirtyRequested ? EXIT_UNSUPPORTED_ALLOW_DIRTY : EXIT_DIRTY_TREE);
  }

  runCommand("git", ["fetch", "origin"], { cwd: repoRoot, stdio: "inherit" });

  const taskId = createTaskId(new Date());
  const slug = slugifyTaskTitle(args.title);
  const branch = `codex/${taskId}-${slug}`;
  const worktreePath = buildTaskWorktreePath({
    repoRoot,
    taskId,
    title: args.title,
    slug,
  });

  const localBranchCheck = runCommand("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (localBranchCheck.status === 0) {
    throw new Error(`Branch already exists locally: ${branch}`);
  }

  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
  runCommand("git", ["worktree", "add", "-b", branch, worktreePath, args.baseRef], {
    cwd: repoRoot,
    stdio: "inherit",
  });

  const startedSha = runCommand("git", ["rev-parse", "HEAD"], { cwd: worktreePath }).stdout.trim();
  const createdAt = toIsoDateTime(new Date());
  const effectiveSeedMessage = resolveTaskSeedMessage({
    title: args.title,
    seedMessage: args.seedMessage,
    goalSeed: args.goalSeed,
  });
  const seedPreview = buildSeedPreview(effectiveSeedMessage);
  const dbBootstrap = bootstrapWorktreeDb({
    repoRoot,
    worktreePath,
    copyMainDb: args.copyMainDb,
  });
  const dependencyBootstrap = ensureTaskWorktreeDependencies({
    repoRoot: worktreePath,
    stdio: "inherit",
  });
  const dependencyBootstrapRecord = buildDependencyBootstrapRecord(
    dependencyBootstrap,
    toIsoDateTime(new Date()),
  );
  const statePayload = {
    taskId,
    title: args.title,
    seedMessage: effectiveSeedMessage,
    seedMessageSource: args.seedMessage,
    seedMessagePreview: seedPreview,
    goalSeedEnabled: args.goalSeed,
    slug,
    branch,
    baseRef: args.baseRef,
    worktreePath,
    originRepoRoot: repoRoot,
    commonDir,
    createdAt,
    startedSha,
    qaAttempts: [],
    qaFinalStatus: null,
    qaLastPassSha: null,
    qaLastPassAt: null,
    pendingQaDecision: false,
    pendingCleanupDecision: false,
    cleanupStatus: "pending",
    commitSha: null,
    commitMessage: null,
    pushStatus: "pending",
    mainMergeStatus: null,
    mainMergeCommitSha: null,
    mainMergedAt: null,
    localMainMergeStatus: null,
    localMainMergeCommitSha: null,
    localMainMergedAt: null,
    mainPublishStatus: null,
    mainPublishCommitSha: null,
    mainPublishedAt: null,
    mainPublishQaStatus: null,
    mainAutoCommitSha: null,
    mainAutoCommitAt: null,
    operationalArtifactsVersion: OPERATIONAL_ARTIFACTS_VERSION,
    operationalSyncStatus: OPERATIONAL_SYNC_STATUS.NONE,
    operationalSyncedAt: null,
    operationalArtifactHashes: {},
    previewStatus: null,
    pendingPreviewDecision: false,
    previewPid: null,
    previewManagedByTask: false,
    previewStartedAt: null,
    previewFrontendUrl: "http://localhost:3000/gant",
    previewBackendUrl: "http://localhost:4000/api/health",
    previewBackendIssue: null,
    previewResolvedAt: null,
    previewLogPath: null,
    previewPreparedSha: null,
    previewPreparedAt: null,
    previewPreparedBy: null,
    previewFrontendPort: null,
    previewBackendPort: null,
    previewDistDir: null,
    dbBootstrapStatus: dbBootstrap.copied ? "copied" : "not_copied",
    dbBootstrapReason: dbBootstrap.reason,
    dbBootstrapSourcePath: dbBootstrap.sourceDbPath,
    dbBootstrapTargetPath: dbBootstrap.targetDbPath,
    dbBootstrapSidecars: dbBootstrap.copiedSidecars,
    ...dependencyBootstrapRecord,
    dbPromoteStatus: null,
    dbPromoteAt: null,
    dbPromoteSource: null,
    dbPromoteBackup: null,
    trizStatus: "not_needed",
    trizTriggerReasons: [],
    trizTriggeredAt: null,
    trizLastAppliedAt: null,
    trizLastSummary: null,
    finishedAt: null,
  };

  const statePath = saveTaskState(commonDir, branch, statePayload);

  const historyPath = appendTaskHistoryEvent({
    repoRoot,
    taskId,
    title: args.title,
    branch,
    worktreePath,
    createdAt,
    baseRef: args.baseRef,
    startedSha,
    eventName: "START",
    eventTimestamp: createdAt,
    fields: {
      task_id: taskId,
      title: args.title,
      branch,
      worktree_path: worktreePath,
      base_ref: args.baseRef,
      start_sha: startedSha,
      seed_message_preview: seedPreview || "-",
      db_bootstrap_status: dbBootstrap.copied ? "copied" : "not_copied",
      db_bootstrap_source: dbBootstrap.sourceDbPath || "-",
      db_bootstrap_reason: dbBootstrap.reason || "-",
      dependency_bootstrap_status: dependencyBootstrapRecord.dependencyBootstrapStatus,
      dependency_bootstrap_root_status: dependencyBootstrapRecord.dependencyBootstrapRootStatus,
      dependency_bootstrap_backend_status:
        dependencyBootstrapRecord.dependencyBootstrapBackendStatus ?? "-",
      dependency_bootstrap_failure:
        dependencyBootstrapRecord.dependencyBootstrapFailure ?? "-",
    },
  });

  if (dependencyBootstrap.status !== "ready") {
    console.log(
      JSON.stringify(
        {
          status: "dependency_bootstrap_failed",
          taskId,
          branch,
          worktreePath,
          statePath,
          historyPath,
          dbBootstrap,
          dependencyBootstrap: dependencyBootstrapRecord,
          nextStep: `Fix dependency bootstrap in ${worktreePath} and continue manually.`,
        },
        null,
        2,
      ),
    );
    throw new Error(
      `Worktree created at ${worktreePath}, but dependency bootstrap failed: ` +
      `${dependencyBootstrapRecord.dependencyBootstrapFailure || dependencyBootstrap.status}.`,
    );
  }

  const openInfo = args.open
    ? await openCodexDesktop({
      worktreePath,
      requestNewChat: args.newChat,
      sendSeedMessage: args.sendSeedMessage,
      seedMessage: effectiveSeedMessage,
    })
    : buildSkippedOpenInfo(worktreePath);
  statePayload.openAttempted = openInfo.openAttempted;
  statePayload.openStatus = openInfo.openStatus;
  statePayload.openedChat = openInfo.openedChat;
  statePayload.openThreadId = openInfo.openThreadId;
  statePayload.openDiagnostics = openInfo.openDiagnostics;
  statePayload.openCommand = openInfo.openCommand;
  saveTaskState(commonDir, branch, statePayload);

  console.log(
    JSON.stringify(
      {
        status: "ok",
        taskId,
        branch,
        worktreePath,
        statePath,
        historyPath,
        dbBootstrap,
        openInfo,
        openAttempted: openInfo.openAttempted,
        openStatus: openInfo.openStatus,
        openedChat: openInfo.openedChat,
        openThreadId: openInfo.openThreadId,
        openDiagnostics: openInfo.openDiagnostics,
        openCommand: openInfo.openCommand,
        nextStep: openInfo.openedChat
          ? `Continue in verified Codex chat at ${worktreePath}.`
          : `Continue manually in worktree at ${worktreePath}; Codex chat open status is ${openInfo.openStatus}.`,
      },
      null,
      2,
    ),
  );

  if (openInfo?.warning) {
    console.error(`[worktree-start] ${openInfo.warning}`);
  }

  if (!dbBootstrap.copied) {
    const reason = dbBootstrap.reason || "unknown";
    console.error(`[worktree-start] DB bootstrap skipped: ${reason}`);
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-start] ${message}`);
    process.exit(1);
  }
}
