#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseChangedFilesFromPorcelain, toIsoDateTime } from "./worktree-task-utils.mjs";
import { resolveRepoRoot } from "./worktree-history.mjs";

const DEFAULT_CONFIG_PATH = ".codex/linear-orchestrator.local.json";
const DEFAULT_WORKFLOW_PATH = "WORKFLOW.md";
const DEFAULT_LINEAR_API_URL = "https://api.linear.app/graphql";
const DEFAULT_POLL_INTERVAL_MS = 60_000;
const DEFAULT_CODEX_TIMEOUT_MS = 60 * 60 * 1000;
const DEFAULT_ISSUE_LIMIT = 10;
const ACTIVE_RUN_STATUSES = new Set(["claimed", "starting", "running_codex", "running_qa"]);
const TERMINAL_STATE_TYPES = new Set(["completed", "canceled"]);
const SECRET_KEY_PATTERN = /(api[_-]?key|token|secret|password|authorization|private[_-]?key|connection[_-]?string)/i;

const SETUP_QUERY = `
query LinearOrchestratorSetup($labelName: String!) {
  viewer {
    id
    name
    email
  }
  teams(first: 100) {
    nodes {
      id
      key
      name
      states {
        nodes {
          id
          name
          type
          position
        }
      }
    }
  }
  issueLabels(first: 200, filter: { name: { eq: $labelName } }) {
    nodes {
      id
      name
      team {
        id
        key
        name
      }
    }
  }
}
`;

const TEAM_ISSUES_QUERY = `
query LinearOrchestratorTeamIssues($teamId: String!, $limit: Int!) {
  team(id: $teamId) {
    id
    key
    name
    issues(first: $limit, orderBy: updatedAt) {
      nodes {
        id
        identifier
        title
        description
        url
        archivedAt
        state {
          id
          name
          type
        }
        labels {
          nodes {
            id
            name
          }
        }
      }
    }
  }
}
`;

const ISSUE_UPDATE_MUTATION = `
mutation LinearOrchestratorIssueUpdate($issueId: String!, $input: IssueUpdateInput!) {
  issueUpdate(id: $issueId, input: $input) {
    success
    issue {
      id
      identifier
      state {
        id
        name
      }
    }
  }
}
`;

const COMMENT_CREATE_MUTATION = `
mutation LinearOrchestratorCommentCreate($input: CommentCreateInput!) {
  commentCreate(input: $input) {
    success
    comment {
      id
      createdAt
    }
  }
}
`;

export const DEFAULT_CONFIG = {
  teamKey: "",
  teamId: "",
  triggerLabel: "agent-ready",
  pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
  maxConcurrentAgents: 1,
  baseRef: "origin/main",
  workflowPath: DEFAULT_WORKFLOW_PATH,
  statuses: {
    inProgress: "In Progress",
    review: "In Review",
    blocked: "Blocked",
  },
  codex: {
    command: "codex",
    model: "",
    sandbox: "workspace-write",
    approvalPolicy: "never",
    timeoutMs: DEFAULT_CODEX_TIMEOUT_MS,
  },
  linear: {
    apiUrl: DEFAULT_LINEAR_API_URL,
    issueLimit: DEFAULT_ISSUE_LIMIT,
  },
};

export const parseArgs = (argv) => {
  const parsed = {
    command: "once",
    configPath: null,
    once: false,
    help: false,
  };

  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--config") {
      parsed.configPath = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--once") {
      parsed.once = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    positional.push(arg);
  }

  if (positional.length > 0) {
    parsed.command = positional[0];
  }
  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/linear-orchestrator.mjs setup [--config <path>]");
  console.log("  node scripts/linear-orchestrator.mjs once [--config <path>]");
  console.log("  node scripts/linear-orchestrator.mjs watch [--config <path>]");
  console.log("  node scripts/linear-orchestrator.mjs status [--config <path>]");
};

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const redactSensitiveValue = (value) => {
  if (typeof value !== "string") {
    return value;
  }
  return value
    .replace(/(Authorization:\s*)(Bearer\s+)?[^\s"']+/gi, "$1$2[REDACTED]")
    .replace(/(LINEAR_API_KEY=)[^\s"']+/g, "$1[REDACTED]")
    .replace(/([A-Za-z0-9_-]{4})[A-Za-z0-9_-]{16,}([A-Za-z0-9_-]{4})/g, "$1…$2");
};

export const redactSecrets = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item));
  }
  if (isPlainObject(value)) {
    const redacted = {};
    for (const [key, currentValue] of Object.entries(value)) {
      redacted[key] = SECRET_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : redactSecrets(currentValue);
    }
    return redacted;
  }
  return redactSensitiveValue(value);
};

const deepMerge = (base, override) => {
  const merged = { ...base };
  for (const [key, value] of Object.entries(override || {})) {
    if (isPlainObject(value) && isPlainObject(base[key])) {
      merged[key] = deepMerge(base[key], value);
    } else {
      merged[key] = value;
    }
  }
  return merged;
};

const parseJsonFile = (filePath) => {
  const raw = fs.readFileSync(filePath, "utf8");
  try {
    return JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON config ${filePath}: ${message}`);
  }
};

export const resolveConfigPath = ({ repoRoot, explicitPath, env = process.env }) => {
  const configuredPath = explicitPath || env.CODEX_LINEAR_CONFIG || DEFAULT_CONFIG_PATH;
  return path.isAbsolute(configuredPath)
    ? configuredPath
    : path.join(repoRoot, configuredPath);
};

/**
 * @param {{ repoRoot?: string, explicitPath?: string | null, env?: Record<string, string | undefined> }} [options]
 */
export const loadConfig = ({ repoRoot, explicitPath = null, env = process.env } = {}) => {
  const effectiveRepoRoot = repoRoot || resolveRepoRoot();
  const configPath = resolveConfigPath({ repoRoot: effectiveRepoRoot, explicitPath, env });
  const localConfig = fs.existsSync(configPath) ? parseJsonFile(configPath) : {};
  const envConfig = {
    teamId: env.LINEAR_TEAM_ID || undefined,
    teamKey: env.LINEAR_TEAM_KEY || undefined,
    triggerLabel: env.LINEAR_TRIGGER_LABEL || undefined,
    statuses: {
      inProgress: env.LINEAR_STATUS_IN_PROGRESS || undefined,
      review: env.LINEAR_STATUS_REVIEW || undefined,
      blocked: env.LINEAR_STATUS_BLOCKED || undefined,
    },
    linear: {
      apiUrl: env.LINEAR_API_URL || undefined,
    },
  };

  const merged = deepMerge(deepMerge(DEFAULT_CONFIG, localConfig), removeUndefined(envConfig));
  return normalizeConfig({
    ...merged,
    repoRoot: effectiveRepoRoot,
    configPath,
    linearApiKey: env.LINEAR_API_KEY || "",
  });
};

const removeUndefined = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => removeUndefined(item));
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const cleaned = {};
  for (const [key, currentValue] of Object.entries(value)) {
    const nextValue = removeUndefined(currentValue);
    if (typeof nextValue !== "undefined") {
      cleaned[key] = nextValue;
    }
  }
  return cleaned;
};

const toPositiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const normalizeConfig = (config) => {
  return {
    ...config,
    teamKey: String(config.teamKey || "").trim(),
    teamId: String(config.teamId || "").trim(),
    triggerLabel: String(config.triggerLabel || DEFAULT_CONFIG.triggerLabel).trim(),
    pollIntervalMs: toPositiveInteger(config.pollIntervalMs, DEFAULT_POLL_INTERVAL_MS),
    maxConcurrentAgents: toPositiveInteger(config.maxConcurrentAgents, 1),
    baseRef: String(config.baseRef || DEFAULT_CONFIG.baseRef).trim(),
    workflowPath: String(config.workflowPath || DEFAULT_WORKFLOW_PATH).trim(),
    statuses: {
      inProgress: String(config.statuses?.inProgress || DEFAULT_CONFIG.statuses.inProgress).trim(),
      review: String(config.statuses?.review || DEFAULT_CONFIG.statuses.review).trim(),
      blocked: String(config.statuses?.blocked || DEFAULT_CONFIG.statuses.blocked).trim(),
    },
    codex: {
      command: String(config.codex?.command || DEFAULT_CONFIG.codex.command).trim(),
      model: String(config.codex?.model || "").trim(),
      sandbox: String(config.codex?.sandbox || DEFAULT_CONFIG.codex.sandbox).trim(),
      approvalPolicy: String(config.codex?.approvalPolicy || DEFAULT_CONFIG.codex.approvalPolicy).trim(),
      timeoutMs: toPositiveInteger(config.codex?.timeoutMs, DEFAULT_CODEX_TIMEOUT_MS),
    },
    linear: {
      apiUrl: String(config.linear?.apiUrl || DEFAULT_LINEAR_API_URL).trim(),
      issueLimit: toPositiveInteger(config.linear?.issueLimit, DEFAULT_ISSUE_LIMIT),
    },
  };
};

export const validateConfigForLinear = (config) => {
  const issues = [];
  if (!config.linearApiKey) {
    issues.push("LINEAR_API_KEY is required.");
  }
  if (!config.teamId && !config.teamKey) {
    issues.push("Set teamId or teamKey in local config or env.");
  }
  if (!config.triggerLabel) {
    issues.push("triggerLabel is required.");
  }
  if (config.maxConcurrentAgents !== 1) {
    issues.push("v1 supports maxConcurrentAgents=1 only.");
  }
  return issues;
};

export const createLinearGraphqlClient = ({ apiUrl, apiKey, fetchImpl = globalThis.fetch }) => {
  if (typeof fetchImpl !== "function") {
    throw new Error("fetch is not available in this Node runtime.");
  }

  return async ({ query, variables = {}, operationName = null }) => {
    const response = await fetchImpl(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: apiKey,
      },
      body: JSON.stringify({ query, variables, operationName }),
    });

    const responseText = await response.text();
    let payload = null;
    try {
      payload = responseText ? JSON.parse(responseText) : {};
    } catch {
      payload = { raw: responseText };
    }

    if (!response.ok) {
      throw new Error(`Linear HTTP ${response.status}: ${redactSensitiveValue(responseText).slice(0, 500)}`);
    }
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      const summary = payload.errors
        .map((error) => error?.message || JSON.stringify(redactSecrets(error)))
        .join("; ");
      throw new Error(`Linear GraphQL errors: ${redactSensitiveValue(summary)}`);
    }
    return payload.data ?? {};
  };
};

const compareNames = (left, right) =>
  String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();

export const selectTeam = ({ teams, teamId, teamKey }) => {
  const nodes = Array.isArray(teams) ? teams : [];
  if (teamId) {
    return nodes.find((team) => team.id === teamId) ?? null;
  }
  if (teamKey) {
    return nodes.find((team) => compareNames(team.key, teamKey)) ?? null;
  }
  return nodes.length === 1 ? nodes[0] : null;
};

export const findStateByName = (team, stateName) => {
  const states = team?.states?.nodes ?? [];
  return states.find((state) => compareNames(state.name, stateName)) ?? null;
};

export const findTriggerLabel = ({ labels, team, labelName }) => {
  const nodes = Array.isArray(labels) ? labels : [];
  return nodes.find((label) => {
    if (!compareNames(label.name, labelName)) {
      return false;
    }
    const labelTeamId = label.team?.id ?? null;
    return !labelTeamId || labelTeamId === team.id;
  }) ?? null;
};

export const resolveLinearSetup = ({ config, setupData }) => {
  const teams = setupData?.teams?.nodes ?? [];
  const team = selectTeam({
    teams,
    teamId: config.teamId,
    teamKey: config.teamKey,
  });
  if (!team) {
    throw new Error("Linear team was not found. Set teamId/teamKey in local config.");
  }

  const states = {
    inProgress: findStateByName(team, config.statuses.inProgress),
    review: findStateByName(team, config.statuses.review),
    blocked: findStateByName(team, config.statuses.blocked),
  };
  const missingStates = Object.entries(states)
    .filter(([, state]) => !state)
    .map(([key]) => `${key}:${config.statuses[key]}`);
  if (missingStates.length > 0) {
    throw new Error(`Linear workflow states not found: ${missingStates.join(", ")}`);
  }

  const triggerLabel = findTriggerLabel({
    labels: setupData?.issueLabels?.nodes ?? [],
    team,
    labelName: config.triggerLabel,
  });
  if (!triggerLabel) {
    throw new Error(`Linear label not found: ${config.triggerLabel}`);
  }

  return {
    viewer: setupData?.viewer ?? null,
    team,
    states,
    triggerLabel,
  };
};

const summarizeSetup = (resolved) => ({
  viewer: resolved.viewer?.name || resolved.viewer?.email || resolved.viewer?.id || "-",
  team: `${resolved.team.key || "-"} / ${resolved.team.name || resolved.team.id}`,
  states: {
    inProgress: resolved.states.inProgress.name,
    review: resolved.states.review.name,
    blocked: resolved.states.blocked.name,
  },
  triggerLabel: resolved.triggerLabel.name,
});

export const resolveLinearRegistryPaths = (repoRoot) => {
  const commonDirResult = spawnSync("git", ["rev-parse", "--git-common-dir"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (commonDirResult.error || commonDirResult.status !== 0) {
    throw new Error("Cannot resolve git common dir for Linear registry.");
  }
  const rawCommonDir = commonDirResult.stdout.trim();
  const commonDir = path.isAbsolute(rawCommonDir)
    ? rawCommonDir
    : path.resolve(repoRoot, rawCommonDir);
  const baseDir = path.join(commonDir, "codex-task-pipeline", "linear");
  return {
    commonDir,
    baseDir,
    runsDir: path.join(baseDir, "runs"),
  };
};

export const issueRegistryKey = (issue) => encodeURIComponent(issue.id || issue.identifier);

export const resolveRunPath = ({ runsDir, issue }) =>
  path.join(runsDir, `${issueRegistryKey(issue)}.json`);

const readJsonFileIfExists = (filePath) => {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
};

export const listRunRecords = (runsDir) => {
  if (!fs.existsSync(runsDir)) {
    return [];
  }
  return fs
    .readdirSync(runsDir)
    .filter((entry) => entry.endsWith(".json"))
    .map((entry) => {
      const filePath = path.join(runsDir, entry);
      try {
        return { filePath, record: readJsonFileIfExists(filePath) };
      } catch (error) {
        return {
          filePath,
          record: {
            status: "corrupt",
            error: error instanceof Error ? error.message : String(error),
          },
        };
      }
    });
};

export const hasActiveRun = ({ runsDir, issue }) => {
  const record = readJsonFileIfExists(resolveRunPath({ runsDir, issue }));
  return ACTIVE_RUN_STATUSES.has(record?.status);
};

export const claimIssueRun = ({ runsDir, issue, config }) => {
  fs.mkdirSync(runsDir, { recursive: true });
  const runPath = resolveRunPath({ runsDir, issue });
  const existing = readJsonFileIfExists(runPath);
  if (ACTIVE_RUN_STATUSES.has(existing?.status)) {
    return { claimed: false, runPath, record: existing };
  }

  const timestamp = toIsoDateTime(new Date());
  const record = {
    schemaVersion: 1,
    issueId: issue.id,
    issueIdentifier: issue.identifier,
    issueTitle: issue.title,
    issueUrl: issue.url ?? null,
    status: "claimed",
    createdAt: timestamp,
    updatedAt: timestamp,
    config: {
      triggerLabel: config.triggerLabel,
      baseRef: config.baseRef,
      stopMode: "review",
    },
    task: null,
    codex: null,
    qa: null,
    result: null,
  };
  fs.writeFileSync(runPath, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", flag: "w" });
  return { claimed: true, runPath, record };
};

const saveRunRecord = (runPath, record) => {
  record.updatedAt = toIsoDateTime(new Date());
  fs.mkdirSync(path.dirname(runPath), { recursive: true });
  fs.writeFileSync(runPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
};

const tail = (value, maxLength = 4000) => {
  const normalized = redactSensitiveValue(String(value || ""));
  return normalized.length > maxLength ? normalized.slice(-maxLength) : normalized;
};

export const summarizeProcessResult = (result) => ({
  status: typeof result.status === "number" ? result.status : null,
  signal: result.signal ?? null,
  error: result.error?.message ?? null,
  stdoutTail: tail(result.stdout),
  stderrTail: tail(result.stderr),
});

const runCommand = (command, args, options = {}) => {
  return spawnSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    input: options.input,
    timeout: options.timeout,
    stdio: options.stdio ?? ["pipe", "pipe", "pipe"],
    env: options.env ?? process.env,
  });
};

export const extractJsonObjectFromOutput = (stdout) => {
  const raw = String(stdout || "");
  const start = raw.lastIndexOf("\n{");
  const candidate = start >= 0 ? raw.slice(start + 1) : raw.slice(raw.indexOf("{"));
  if (!candidate || !candidate.trim().startsWith("{")) {
    return null;
  }
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
};

export const buildTaskStartArgs = ({ config, issue, prompt }) => [
  "run",
  "task:start",
  "--",
  "--title",
  `${issue.identifier} ${issue.title}`.trim(),
  "--seed-message",
  prompt,
  "--base-ref",
  config.baseRef,
  "--no-open",
  "--no-new-chat",
  "--no-seed-message",
];

export const buildCodexExecArgs = ({ config, worktreePath }) => {
  const args = [
    "exec",
    "--cd",
    worktreePath,
    "--sandbox",
    config.codex.sandbox,
    "--ask-for-approval",
    config.codex.approvalPolicy,
  ];
  if (config.codex.model) {
    args.push("--model", config.codex.model);
  }
  args.push("-");
  return args;
};

export const buildQaArgs = () => ["run", "task:qa:agent"];

const stripFrontMatter = (content) => {
  const raw = String(content || "");
  if (!raw.startsWith("---\n")) {
    return raw;
  }
  const end = raw.indexOf("\n---", 4);
  return end >= 0 ? raw.slice(end + 4).replace(/^\s+/, "") : raw;
};

export const extractPromptTemplate = (workflowContent) => {
  const body = stripFrontMatter(workflowContent);
  const match = body.match(/(^|\n)## Prompt Template\s*\n([\s\S]*?)(\n## |\s*$)/);
  if (match) {
    return match[2].trim();
  }
  return body.trim();
};

export const loadWorkflowPromptTemplate = ({ repoRoot, workflowPath }) => {
  const absolutePath = path.isAbsolute(workflowPath)
    ? workflowPath
    : path.join(repoRoot, workflowPath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Workflow file not found: ${workflowPath}`);
  }
  return extractPromptTemplate(fs.readFileSync(absolutePath, "utf8"));
};

export const renderAgentPrompt = ({ template, issue }) => {
  const replacements = {
    issue_identifier: issue.identifier || issue.id,
    issue_title: issue.title || "",
    issue_description: issue.description || "-",
    issue_url: issue.url || "-",
  };
  return String(template || "").replace(/\{\{([a-z_]+)\}\}/g, (full, key) => {
    return Object.hasOwn(replacements, key) ? replacements[key] : full;
  });
};

const getIssueLabels = (issue) =>
  Array.isArray(issue?.labels?.nodes) ? issue.labels.nodes.map((label) => label.name) : [];

export const isIssueEligible = ({ issue, config, runsDir }) => {
  if (!issue || !issue.id) {
    return { eligible: false, reason: "invalid_issue" };
  }
  if (issue.archivedAt) {
    return { eligible: false, reason: "archived" };
  }
  const stateName = issue.state?.name || "";
  const stateType = String(issue.state?.type || "").toLowerCase();
  if (TERMINAL_STATE_TYPES.has(stateType)) {
    return { eligible: false, reason: `terminal_state:${stateType}` };
  }
  if (compareNames(stateName, config.statuses.blocked)) {
    return { eligible: false, reason: "blocked_state" };
  }
  if (compareNames(stateName, config.statuses.review)) {
    return { eligible: false, reason: "review_state" };
  }
  const labels = getIssueLabels(issue);
  if (!labels.some((label) => compareNames(label, config.triggerLabel))) {
    return { eligible: false, reason: "missing_trigger_label" };
  }
  if (runsDir && hasActiveRun({ runsDir, issue })) {
    return { eligible: false, reason: "active_local_run" };
  }
  return { eligible: true, reason: "eligible" };
};

export const buildStartComment = ({ issue, runRecord }) => [
  `Linear agent started for ${issue.identifier}.`,
  "",
  `Run created: ${runRecord.createdAt}`,
  "Mode: local polling, stop at review.",
].join("\n");

export const buildReviewComment = ({ issue, runRecord, changedFiles }) => {
  const task = runRecord.task || {};
  const qa = runRecord.qa || {};
  const preview = qa.preview || {};
  const changed = changedFiles.length > 0
    ? changedFiles.map((filePath) => `- \`${filePath}\``).join("\n")
    : "- No changed files reported by git status.";

  return [
    `Review packet for ${issue.identifier}: ${issue.title}`,
    "",
    `Branch: \`${task.branch || "-"}\``,
    `Worktree: \`${task.worktreePath || "-"}\``,
    `Codex exit: ${runRecord.codex?.exitCode ?? "-"}`,
    `task:qa:agent: PASS`,
    "",
    "Changed files:",
    changed,
    "",
    "Preview:",
    `Frontend: ${preview.frontendUrl || "-"}`,
    `Backend health: ${preview.backendUrl || preview.backendIssue || "-"}`,
    "",
    "Next step: human review. Merge/main/deploy are intentionally manual in v1.",
  ].join("\n");
};

export const buildFailureComment = ({ issue, runRecord, reason }) => {
  const task = runRecord.task || {};
  return [
    `Linear agent blocked on ${issue.identifier}: ${issue.title}`,
    "",
    `Reason: ${reason}`,
    `Branch: \`${task.branch || "-"}\``,
    `Worktree: \`${task.worktreePath || "-"}\``,
    "",
    "Next step: inspect the worktree/run record, fix or clarify the issue, then retry manually.",
  ].join("\n");
};

const updateIssueState = async ({ graphql, issueId, stateId }) => {
  const data = await graphql({
    query: ISSUE_UPDATE_MUTATION,
    operationName: "LinearOrchestratorIssueUpdate",
    variables: {
      issueId,
      input: { stateId },
    },
  });
  if (!data.issueUpdate?.success) {
    throw new Error("Linear issueUpdate returned success=false.");
  }
  return data.issueUpdate.issue;
};

const createIssueComment = async ({ graphql, issueId, body }) => {
  const data = await graphql({
    query: COMMENT_CREATE_MUTATION,
    operationName: "LinearOrchestratorCommentCreate",
    variables: {
      input: {
        issueId,
        body,
      },
    },
  });
  if (!data.commentCreate?.success) {
    throw new Error("Linear commentCreate returned success=false.");
  }
  return data.commentCreate.comment;
};

const fetchSetup = async ({ graphql, config }) => {
  const setupData = await graphql({
    query: SETUP_QUERY,
    operationName: "LinearOrchestratorSetup",
    variables: {
      labelName: config.triggerLabel,
    },
  });
  return resolveLinearSetup({ config, setupData });
};

const fetchCandidateIssues = async ({ graphql, setup, config }) => {
  const data = await graphql({
    query: TEAM_ISSUES_QUERY,
    operationName: "LinearOrchestratorTeamIssues",
    variables: {
      teamId: setup.team.id,
      limit: config.linear.issueLimit,
    },
  });
  return data.team?.issues?.nodes ?? [];
};

const getChangedFiles = (worktreePath) => {
  const status = runCommand("git", ["status", "--porcelain"], { cwd: worktreePath });
  if (status.error || status.status !== 0) {
    return [];
  }
  return parseChangedFilesFromPorcelain(status.stdout);
};

const loadTaskState = (statePath) => {
  if (!statePath || !fs.existsSync(statePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return null;
  }
};

const failRun = async ({ graphql, setup, issue, runPath, record, reason }) => {
  record.status = "failed";
  record.result = { status: "FAIL", reason };
  saveRunRecord(runPath, record);
  await updateIssueState({ graphql, issueId: issue.id, stateId: setup.states.blocked.id });
  await createIssueComment({
    graphql,
    issueId: issue.id,
    body: buildFailureComment({ issue, runRecord: record, reason }),
  });
  return record;
};

export const executeIssueRun = async ({
  repoRoot,
  config,
  setup,
  issue,
  runPath,
  record,
  graphql,
  commandRunner = runCommand,
}) => {
  await updateIssueState({ graphql, issueId: issue.id, stateId: setup.states.inProgress.id });
  await createIssueComment({ graphql, issueId: issue.id, body: buildStartComment({ issue, runRecord: record }) });

  const template = loadWorkflowPromptTemplate({ repoRoot, workflowPath: config.workflowPath });
  const prompt = renderAgentPrompt({ template, issue });

  record.status = "starting";
  saveRunRecord(runPath, record);
  const taskStart = commandRunner("npm", buildTaskStartArgs({ config, issue, prompt }), {
    cwd: repoRoot,
    timeout: 30 * 60 * 1000,
  });
  record.taskStart = summarizeProcessResult(taskStart);
  const taskStartPayload = extractJsonObjectFromOutput(taskStart.stdout);
  if (taskStartPayload) {
    record.task = {
      taskId: taskStartPayload.taskId,
      branch: taskStartPayload.branch,
      worktreePath: taskStartPayload.worktreePath,
      statePath: taskStartPayload.statePath,
    };
  }
  saveRunRecord(runPath, record);

  if (taskStart.error || taskStart.status !== 0 || !record.task?.worktreePath) {
    return failRun({
      graphql,
      setup,
      issue,
      runPath,
      record,
      reason: "task:start failed",
    });
  }

  record.status = "running_codex";
  saveRunRecord(runPath, record);
  const codexRun = commandRunner(
    config.codex.command,
    buildCodexExecArgs({ config, worktreePath: record.task.worktreePath }),
    {
      cwd: record.task.worktreePath,
      input: prompt,
      timeout: config.codex.timeoutMs,
    },
  );
  record.codex = {
    exitCode: typeof codexRun.status === "number" ? codexRun.status : null,
    ...summarizeProcessResult(codexRun),
  };
  saveRunRecord(runPath, record);

  if (codexRun.error || codexRun.status !== 0) {
    return failRun({
      graphql,
      setup,
      issue,
      runPath,
      record,
      reason: "codex exec failed",
    });
  }

  record.status = "running_qa";
  saveRunRecord(runPath, record);
  const qaRun = commandRunner("npm", buildQaArgs(), {
    cwd: record.task.worktreePath,
    timeout: 90 * 60 * 1000,
  });
  const taskState = loadTaskState(record.task.statePath);
  record.qa = {
    exitCode: typeof qaRun.status === "number" ? qaRun.status : null,
    ...summarizeProcessResult(qaRun),
    preview: {
      frontendUrl: taskState?.previewFrontendUrl ?? null,
      backendUrl: taskState?.previewBackendUrl ?? null,
      backendIssue: taskState?.previewBackendIssue ?? null,
      preparedSha: taskState?.previewPreparedSha ?? null,
    },
  };
  saveRunRecord(runPath, record);

  if (qaRun.error || qaRun.status !== 0) {
    return failRun({
      graphql,
      setup,
      issue,
      runPath,
      record,
      reason: "task:qa:agent failed",
    });
  }

  const changedFiles = getChangedFiles(record.task.worktreePath);
  record.status = "ready_for_review";
  record.result = {
    status: "PASS",
    changedFiles,
  };
  saveRunRecord(runPath, record);
  await updateIssueState({ graphql, issueId: issue.id, stateId: setup.states.review.id });
  await createIssueComment({
    graphql,
    issueId: issue.id,
    body: buildReviewComment({ issue, runRecord: record, changedFiles }),
  });
  return record;
};

export const runSetupCommand = async ({ config, graphql }) => {
  const validationIssues = validateConfigForLinear(config);
  if (validationIssues.length > 0) {
    throw new Error(validationIssues.join(" "));
  }
  return fetchSetup({ graphql, config });
};

export const runOnceCommand = async ({ repoRoot, config, graphql }) => {
  const validationIssues = validateConfigForLinear(config);
  if (validationIssues.length > 0) {
    throw new Error(validationIssues.join(" "));
  }

  const setup = await fetchSetup({ graphql, config });
  const registry = resolveLinearRegistryPaths(repoRoot);
  fs.mkdirSync(registry.runsDir, { recursive: true });
  const issues = await fetchCandidateIssues({ graphql, setup, config });
  const eligibleIssues = issues.filter((issue) =>
    isIssueEligible({ issue, config, runsDir: registry.runsDir }).eligible,
  );
  const issue = eligibleIssues[0] ?? null;
  if (!issue) {
    return {
      status: "idle",
      checkedIssues: issues.length,
      eligibleIssues: 0,
    };
  }

  const claim = claimIssueRun({ runsDir: registry.runsDir, issue, config });
  if (!claim.claimed) {
    return {
      status: "skipped",
      reason: "active_local_run",
      issue: issue.identifier,
    };
  }

  const record = await executeIssueRun({
    repoRoot,
    config,
    setup,
    issue,
    runPath: claim.runPath,
    record: claim.record,
    graphql,
  });
  return {
    status: record.result?.status === "PASS" ? "pass" : "fail",
    issue: issue.identifier,
    runStatus: record.status,
    runPath: claim.runPath,
  };
};

const runWatchCommand = async ({ repoRoot, config, graphql, once = false }) => {
  do {
    const result = await runOnceCommand({ repoRoot, config, graphql });
    console.log(JSON.stringify(redactSecrets({ at: toIsoDateTime(new Date()), result }), null, 2));
    if (once) {
      return result;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, config.pollIntervalMs);
    });
  } while (true);
};

const runStatusCommand = ({ repoRoot }) => {
  const registry = resolveLinearRegistryPaths(repoRoot);
  const records = listRunRecords(registry.runsDir).map(({ filePath, record }) => ({
    filePath,
    issue: record?.issueIdentifier || record?.issueId || "-",
    title: record?.issueTitle || "-",
    status: record?.status || "-",
    branch: record?.task?.branch || "-",
    worktreePath: record?.task?.worktreePath || "-",
    updatedAt: record?.updatedAt || record?.createdAt || "-",
    result: record?.result?.status || "-",
  }));
  return {
    registry: registry.baseDir,
    runs: records,
  };
};

const runCli = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  const repoRoot = resolveRepoRoot();
  const config = loadConfig({ repoRoot, explicitPath: args.configPath });
  const graphql = createLinearGraphqlClient({
    apiUrl: config.linear.apiUrl,
    apiKey: config.linearApiKey,
  });

  if (args.command === "setup") {
    const setup = await runSetupCommand({ config, graphql });
    console.log(JSON.stringify(redactSecrets({ status: "ok", ...summarizeSetup(setup) }), null, 2));
    return;
  }

  if (args.command === "status") {
    console.log(JSON.stringify(redactSecrets(runStatusCommand({ repoRoot })), null, 2));
    return;
  }

  if (args.command === "watch") {
    await runWatchCommand({ repoRoot, config, graphql, once: args.once });
    return;
  }

  if (args.command === "once") {
    const result = await runOnceCommand({ repoRoot, config, graphql });
    console.log(JSON.stringify(redactSecrets(result), null, 2));
    return;
  }

  throw new Error(`Unknown command: ${args.command}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[linear-orchestrator] ${redactSensitiveValue(message)}`);
    process.exit(1);
  });
}
