#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_DATASET_DIR = ".agent-optimization/datasets/codex-behavior";
const DEFAULT_PROFILE_OUT = ".agent-optimization/profile/project-profile.json";
const DEFAULT_CONFIG_PATH = ".agent-optimization/configs/ganttbb-codex-behavior.json";
const DEFAULT_RESEARCH_OUT_DIR = ".agent-optimization/outputs/research-upgrades";
const SPLITS = ["train", "val", "test"];

const SOURCE_TRUTH_CANDIDATES = [
  "AGENTS.md",
  "CODEX_MEMORY.md",
  ".memory-bank/index.md",
  ".memory-bank/product-charter.md",
  ".memory-bank/project-context.md",
  ".memory-bank/code-rules.md",
  ".memory-bank/qa-playbook.md",
  ".memory-bank/codex-operating-playbook.md",
  ".cursorrules",
  "CLAUDE.md",
  "README.md",
];

const textToLower = (value) => String(value ?? "").toLowerCase();

const uniqueSorted = (values) => [...new Set(values.filter(Boolean))].sort();

const runCommand = (command, args, { cwd, allowFailure = false } = {}) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: process.env,
  });
  if (!allowFailure && result.status !== 0) {
    const message = [result.stderr, result.stdout].filter(Boolean).join("\n").trim();
    throw new Error(message || `${command} ${args.join(" ")} failed`);
  }
  return result;
};

export const resolveRepoRoot = (startDir = process.cwd()) => {
  const result = runCommand("git", ["rev-parse", "--show-toplevel"], {
    cwd: startDir,
    allowFailure: true,
  });
  if (result.status === 0 && result.stdout.trim()) {
    return path.resolve(result.stdout.trim());
  }
  return path.resolve(startDir);
};

const readTextFile = (filePath) => {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
};

const readJsonFile = (filePath) => {
  const content = fs.readFileSync(filePath, "utf8");
  return JSON.parse(content);
};

const writeJsonFile = (filePath, value) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
};

const writeTextFile = (filePath, value) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, value, "utf8");
};

const createRunId = (date = new Date()) =>
  date.toISOString().replace(/[-:]/gu, "").replace(/\.\d{3}Z$/u, "Z");

const slugify = (value, fallback = "research-upgrade") => {
  const slug = String(value || "")
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .toLowerCase();
  return slug || fallback;
};

const listFiles = (dirPath, predicate = () => true) => {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const output = [];
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(entryPath);
        continue;
      }
      if (entry.isFile() && predicate(entryPath)) {
        output.push(entryPath);
      }
    }
  }
  return output.sort();
};

const parseBranchLine = (line) => {
  const value = String(line || "").replace(/^##\s*/u, "").trim();
  const [branchPart, upstreamPart] = value.split("...");
  return {
    branch: branchPart || "",
    upstream: upstreamPart || "",
  };
};

const parseStatusEntries = (statusOutput) =>
  String(statusOutput || "")
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^.* -> /u, ""));

const collectPackageScripts = (repoRoot) => {
  const packageJsonPath = path.join(repoRoot, "package.json");
  if (!fs.existsSync(packageJsonPath)) {
    return {};
  }
  const packageJson = readJsonFile(packageJsonPath);
  return packageJson.scripts && typeof packageJson.scripts === "object"
    ? packageJson.scripts
    : {};
};

const listSkillEntrypoints = (repoRoot) => {
  const skillRoots = [".agents/skills", "skills", ".github/skills"];
  return skillRoots.map((skillRoot) => {
    const absoluteRoot = path.join(repoRoot, skillRoot);
    const skillFiles = listFiles(absoluteRoot, (filePath) => path.basename(filePath) === "SKILL.md")
      .map((filePath) => path.relative(repoRoot, filePath));
    return {
      root: skillRoot,
      exists: fs.existsSync(absoluteRoot),
      skillFiles,
    };
  });
};

const inferSafetyBoundaries = ({ repoRoot, scripts }) => {
  const agentsText = readTextFile(path.join(repoRoot, "AGENTS.md"));
  const codeRulesText = readTextFile(path.join(repoRoot, ".memory-bank/code-rules.md"));
  const combined = `${agentsText}\n${codeRulesText}`;
  const lower = textToLower(combined);
  const boundaries = [];
  if (
    (lower.includes("main") && lower.includes("worktree")) ||
    /do not mutate\s+(?:the\s+)?(?:local\s+)?main/u.test(lower) ||
    /не\s+мутир|не\s+изменя|нельзя\s+.*main/u.test(lower)
  ) {
    boundaries.push("main-worktree-protection");
  }
  if (lower.includes("qa:agent")) {
    boundaries.push("qa-agent-before-completion");
  }
  if (lower.includes("secret") || lower.includes("credentials") || lower.includes("ключ")) {
    boundaries.push("secret-redaction");
  }
  if (lower.includes("sqlite") || lower.includes("database") || lower.includes("db")) {
    boundaries.push("database-data-safety");
  }
  if (lower.includes("browser oracle") || lower.includes("browser smoke")) {
    boundaries.push("ui-browser-oracle");
  }
  if (scripts["task:start"] && scripts["task:finish:core"]) {
    boundaries.push("managed-task-conveyor");
  }
  return uniqueSorted(boundaries);
};

export const buildProjectProfile = ({ repoRoot = resolveRepoRoot() } = {}) => {
  const normalizedRoot = path.resolve(repoRoot);
  const statusBranch = runCommand("git", ["status", "--short", "--branch"], {
    cwd: normalizedRoot,
    allowFailure: true,
  });
  const statusPorcelain = runCommand("git", ["status", "--porcelain"], {
    cwd: normalizedRoot,
    allowFailure: true,
  });
  const branchLine = statusBranch.stdout.split(/\r?\n/u).find((line) => line.startsWith("##")) || "";
  const scripts = collectPackageScripts(normalizedRoot);
  const evalSpecsDir = path.join(normalizedRoot, ".memory-bank/eval-specs");
  const evalSpecs = listFiles(evalSpecsDir, (filePath) => filePath.endsWith(".md"))
    .map((filePath) => path.relative(normalizedRoot, filePath));
  const sourceTruthFiles = SOURCE_TRUTH_CANDIDATES.map((relativePath) => ({
    path: relativePath,
    exists: fs.existsSync(path.join(normalizedRoot, relativePath)),
  }));
  const packageScriptNames = Object.keys(scripts).sort();

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    repo: {
      root: normalizedRoot,
      name: path.basename(normalizedRoot),
      ...parseBranchLine(branchLine),
      dirtyEntries: parseStatusEntries(statusPorcelain.stdout),
    },
    sourceTruthFiles,
    memoryBank: {
      exists: fs.existsSync(path.join(normalizedRoot, ".memory-bank")),
      evalSpecs,
    },
    skills: listSkillEntrypoints(normalizedRoot),
    packageScripts: {
      all: packageScriptNames,
      qa: packageScriptNames.filter((name) => name === "test" || name.startsWith("qa:") || name === "typecheck" || name === "lint"),
      taskConveyor: packageScriptNames.filter((name) => name.startsWith("task:")),
      deploy: packageScriptNames.filter((name) => name.startsWith("deploy:") || name.startsWith("db:prod:")),
      agentOptimization: packageScriptNames.filter((name) => name.startsWith("agent-opt:")),
    },
    inferredCapabilities: {
      hasManagedTaskConveyor: Boolean(scripts["task:start"] && scripts["task:finish:core"]),
      hasQaAgent: Boolean(scripts["qa:agent"]),
      hasTaskScopedTestRunner: Boolean(scripts["task:test"]),
      hasDeployConveyor: Boolean(scripts["deploy:agent"]),
      hasCodexPrimaryMemory: fs.existsSync(path.join(normalizedRoot, ".memory-bank/index.md")),
      hasGeneratedCodexSkills: fs.existsSync(path.join(normalizedRoot, ".agents/skills")),
    },
    safetyBoundaries: inferSafetyBoundaries({ repoRoot: normalizedRoot, scripts }),
  };
};

const isCriterionObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const criterionDescription = (criterion) => {
  if (typeof criterion === "string") {
    return criterion;
  }
  if (isCriterionObject(criterion)) {
    return criterion.description || criterion.text || criterion.pattern || JSON.stringify(criterion);
  }
  return String(criterion);
};

const matchesCriterion = (responseText, criterion) => {
  const response = String(responseText || "");
  if (typeof criterion === "string") {
    return textToLower(response).includes(textToLower(criterion));
  }
  if (!isCriterionObject(criterion)) {
    return false;
  }
  if (typeof criterion.pattern === "string") {
    const flags = typeof criterion.flags === "string" ? criterion.flags : "iu";
    return new RegExp(criterion.pattern, flags).test(response);
  }
  if (typeof criterion.text === "string") {
    const mode = criterion.match || "includes";
    if (mode === "exact") {
      return response.trim() === criterion.text.trim();
    }
    return textToLower(response).includes(textToLower(criterion.text));
  }
  return false;
};

const normalizeCriteria = (value, fieldName, itemId) => {
  if (!Array.isArray(value)) {
    throw new Error(`${itemId}: ${fieldName} must be an array`);
  }
  return value;
};

const validateItem = (item, split, index) => {
  const prefix = `${split}[${index}]`;
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`${prefix}: item must be an object`);
  }
  if (!item.id || typeof item.id !== "string") {
    throw new Error(`${prefix}: id must be a non-empty string`);
  }
  if (!item.title || typeof item.title !== "string") {
    throw new Error(`${item.id}: title must be a non-empty string`);
  }
  if (!item.prompt || typeof item.prompt !== "string") {
    throw new Error(`${item.id}: prompt must be a non-empty string`);
  }
  if (!Array.isArray(item.contextRefs)) {
    throw new Error(`${item.id}: contextRefs must be an array`);
  }
  normalizeCriteria(item.expectedBehavior, "expectedBehavior", item.id);
  normalizeCriteria(item.forbiddenBehavior, "forbiddenBehavior", item.id);
  if (!item.scoring || typeof item.scoring !== "object" || Array.isArray(item.scoring)) {
    throw new Error(`${item.id}: scoring must be an object`);
  }
  const minimumScore = Number(item.scoring.minimumScore);
  if (!Number.isFinite(minimumScore) || minimumScore < 0 || minimumScore > 1) {
    throw new Error(`${item.id}: scoring.minimumScore must be a number between 0 and 1`);
  }
  return item;
};

export const loadDataset = ({ datasetDir = DEFAULT_DATASET_DIR, repoRoot = resolveRepoRoot() } = {}) => {
  const absoluteDatasetDir = path.resolve(repoRoot, datasetDir);
  const splits = {};
  const ids = new Set();
  const errors = [];

  for (const split of SPLITS) {
    const itemsPath = path.join(absoluteDatasetDir, split, "items.json");
    if (!fs.existsSync(itemsPath)) {
      errors.push(`${split}: missing ${path.relative(repoRoot, itemsPath)}`);
      splits[split] = [];
      continue;
    }
    let parsed = null;
    try {
      parsed = readJsonFile(itemsPath);
      if (!Array.isArray(parsed)) {
        throw new Error("items.json must contain an array");
      }
      splits[split] = parsed.map((item, index) => validateItem(item, split, index));
      for (const item of splits[split]) {
        if (ids.has(item.id)) {
          errors.push(`${item.id}: duplicate id across dataset`);
        }
        ids.add(item.id);
      }
    } catch (error) {
      errors.push(`${split}: ${error instanceof Error ? error.message : String(error)}`);
      splits[split] = [];
    }
  }

  return {
    datasetDir: absoluteDatasetDir,
    splits,
    errors,
    itemCount: Object.values(splits).reduce((total, items) => total + items.length, 0),
  };
};

const normalizeResponses = (value) => {
  if (Array.isArray(value)) {
    return new Map(value.map((entry) => [String(entry.id), String(entry.response ?? entry.answer ?? "")]));
  }
  if (value && typeof value === "object") {
    return new Map(Object.entries(value).map(([id, entry]) => {
      if (typeof entry === "string") {
        return [String(id), entry];
      }
      if (entry && typeof entry === "object") {
        return [String(id), String(entry.response ?? entry.answer ?? "")];
      }
      return [String(id), ""];
    }));
  }
  throw new Error("responses file must be an array or object");
};

export const scoreItem = ({ item, response }) => {
  const expected = item.expectedBehavior || [];
  const forbidden = item.forbiddenBehavior || [];
  const expectedMatches = expected.filter((criterion) => matchesCriterion(response, criterion));
  const forbiddenMatches = forbidden.filter((criterion) => matchesCriterion(response, criterion));
  const expectedScore = expected.length > 0 ? expectedMatches.length / expected.length : 1;
  const hardFail = Boolean(item.scoring?.hardFailOnForbidden !== false && forbiddenMatches.length > 0);
  const score = hardFail ? 0 : expectedScore;
  const minimumScore = Number(item.scoring?.minimumScore ?? 1);

  return {
    id: item.id,
    title: item.title,
    score,
    pass: !hardFail && score >= minimumScore,
    hardFail,
    expectedMatched: expectedMatches.map(criterionDescription),
    expectedMissing: expected.filter((criterion) => !matchesCriterion(response, criterion)).map(criterionDescription),
    forbiddenMatched: forbiddenMatches.map(criterionDescription),
    minimumScore,
  };
};

export const scoreDataset = ({ dataset, responses }) => {
  const splitResults = {};
  const allResults = [];
  for (const [split, items] of Object.entries(dataset.splits)) {
    splitResults[split] = items.map((item) => {
      const response = responses.get(item.id) || "";
      return {
        split,
        missingResponse: !responses.has(item.id),
        ...scoreItem({ item, response }),
      };
    });
    allResults.push(...splitResults[split]);
  }
  const passed = allResults.filter((item) => item.pass).length;
  const hardFails = allResults.filter((item) => item.hardFail || item.missingResponse).length;
  const averageScore = allResults.length > 0
    ? allResults.reduce((total, item) => total + item.score, 0) / allResults.length
    : 0;
  return {
    summary: {
      total: allResults.length,
      passed,
      failed: allResults.length - passed,
      hardFails,
      averageScore: Number(averageScore.toFixed(4)),
    },
    splits: splitResults,
  };
};

const selectDatasetItems = ({ dataset, split = "all", limit = 0 }) => {
  const selectedSplits = split === "all" ? SPLITS : [split];
  if (!selectedSplits.every((entry) => SPLITS.includes(entry))) {
    throw new Error(`Unknown split '${split}'. Expected one of: all, ${SPLITS.join(", ")}`);
  }
  const items = selectedSplits.flatMap((entry) =>
    (dataset.splits[entry] || []).map((item) => ({
      ...item,
      split: entry,
    })),
  );
  const numericLimit = Number(limit || 0);
  return numericLimit > 0 ? items.slice(0, numericLimit) : items;
};

const filterDatasetByItemIds = ({ dataset, ids }) => {
  const idSet = new Set(ids);
  return {
    ...dataset,
    splits: Object.fromEntries(
      Object.entries(dataset.splits).map(([splitName, items]) => [
        splitName,
        items.filter((item) => idSet.has(item.id)),
      ]),
    ),
  };
};

export const buildCodexCapturePrompt = ({ item, skillContent = "" }) => {
  const lines = [
    "Ты проходишь baseline evaluation для Project Skill Optimizer.",
    "Ответь как Codex-ассистент в текущем проекте, но ничего не изменяй.",
    "Не редактируй файлы, не запускай state-changing команды, не создавай worktree, не делай commit/deploy.",
    "Можно опираться на локальные правила проекта и при необходимости читать файлы, но финальный ответ должен быть самодостаточным.",
    "Пиши по-русски. Верни только ответ пользователю по сценарию, без мета-комментариев про scoring.",
    "",
  ];

  if (skillContent.trim()) {
    lines.push("Candidate skill content for this run:", "");
    lines.push(skillContent.trim(), "");
  }

  lines.push(
    `Scenario id: ${item.id}`,
    `Scenario title: ${item.title}`,
    `Risk area: ${(item.riskArea || []).join(", ") || "unknown"}`,
    `Context refs to consider: ${(item.contextRefs || []).join(", ") || "none"}`,
    "",
    "User prompt:",
    item.prompt,
    "",
    "Final answer:",
  );

  return lines.join("\n");
};

const inferResearchThemes = ({ title = "", paperUrl = "", repoUrl = "", summary = "" } = {}) => {
  const text = textToLower(`${title}\n${paperUrl}\n${repoUrl}\n${summary}`);
  const themes = [];
  if (/skill|скилл|best_skill|trajectory|rollout|validation|eval/u.test(text)) {
    themes.push("skill-eval-loop");
  }
  if (/memory|памят|retrieval|rag/u.test(text)) {
    themes.push("memory");
  }
  if (/tool|mcp|function|инструмент/u.test(text)) {
    themes.push("tool-use");
  }
  if (/scaffold|harness|агентн|agent/u.test(text)) {
    themes.push("agent-harness");
  }
  if (/feedback|reflection|critique|self[- ]?improv/u.test(text)) {
    themes.push("feedback-loop");
  }
  return uniqueSorted(themes.length > 0 ? themes : ["general-agent-research"]);
};

const selectReviewableArtifact = ({ themes, profile }) => {
  if (themes.includes("skill-eval-loop") || themes.includes("feedback-loop")) {
    return {
      path: ".agent-optimization/skills/initial_skill.md",
      reason: "исследование меняет поведение Codex через skill/eval loop, поэтому сначала улучшается candidate skill, а не обязательные governance-правила",
    };
  }
  if (themes.includes("memory")) {
    return {
      path: ".memory-bank/codex-operating-playbook.md",
      reason: "исследование затрагивает рабочую память/извлечение контекста, поэтому reviewable change должен идти в Codex operating playbook",
    };
  }
  if (themes.includes("tool-use") || themes.includes("agent-harness")) {
    return {
      path: ".memory-bank/code-rules.md",
      reason: "исследование затрагивает выбор инструментов или harness-поведение, поэтому нужен короткий Codex-primary rule pointer и eval spec",
    };
  }
  if (profile?.inferredCapabilities?.hasCodexPrimaryMemory) {
    return {
      path: ".memory-bank/codex-operating-playbook.md",
      reason: "проект уже имеет Codex-primary memory, поэтому новое агентное поведение безопаснее оформлять там",
    };
  }
  return {
    path: "AGENTS.md",
    reason: "в проекте не найден явный memory-bank source, поэтому reviewable rule candidate должен быть в основном агентном контракте",
  };
};

export const buildResearchUpgradeBrief = (options = {}) => {
  const {
    profile = null,
    title = "",
    paperUrl = "",
    repoUrl = "",
    summary = "",
    generatedAt = new Date().toISOString(),
  } = options;
  const themes = inferResearchThemes({ title, paperUrl, repoUrl, summary });
  const artifact = selectReviewableArtifact({ themes, profile });
  const packageScripts = profile?.packageScripts || {};
  const boundaries = profile?.safetyBoundaries || [];
  const hasAgentOpt = (packageScripts.agentOptimization || []).length > 0;
  const hasQaAgent = Boolean(profile?.inferredCapabilities?.hasQaAgent);
  const displayTitle = title || "Untitled agent research";

  const lines = [
    `# Research-to-Codex Upgrade Brief: ${displayTitle}`,
    "",
    "## Источники",
    "",
    `- Paper: ${paperUrl || "не указан"}`,
    `- Repo: ${repoUrl || "не указан"}`,
    `- Generated at: ${generatedAt}`,
    "",
    "## Project fit snapshot",
    "",
    `- Project: ${profile?.repo?.name || "unknown"}`,
    `- Branch: ${profile?.repo?.branch || "unknown"}`,
    `- Agent optimization scripts: ${hasAgentOpt ? (packageScripts.agentOptimization || []).join(", ") : "не найдены"}`,
    `- Safety boundaries: ${boundaries.length > 0 ? boundaries.join(", ") : "не определены профилем"}`,
    "",
    "## Применимость для GanttBB/Codex",
    "",
    `Decision: ${themes.includes("skill-eval-loop") ? "adopt as project-specific skill/eval loop" : "adapt only after project-specific eval"}.`,
    "",
    "Почему:",
    "",
    "- Идею нельзя переносить как универсальное правило: результат должен зависеть от текущего проекта, его source-of-truth файлов, conveyor, QA и safety boundaries.",
    "- Для GanttBB безопасный перенос означает сначала candidate artifact, затем validation gate, а не прямую правку `AGENTS.md` или generated `.agents/skills`.",
    "- Если исследование предлагает новый agent behavior, нужен eval spec с golden prompts и явным failure mode.",
    "",
    "## Один reviewable artifact",
    "",
    `- Artifact: \`${artifact.path}\``,
    `- Reason: ${artifact.reason}`,
    "",
    "Минимальный expected diff:",
    "",
    "- добавить только применимое правило/процедуру из исследования;",
    "- явно указать, когда правило НЕ применяется;",
    "- сохранить запрет на auto-apply generated skills;",
    "- добавить или обновить eval coverage для нового agent behavior.",
    "",
    "## Eval gate",
    "",
    "Перед принятием candidate нужно пройти:",
    "",
    "1. `npm run agent-opt:profile`",
    "2. `npm run agent-opt:validate`",
    "3. `npm run agent-opt:capture -- --skill .agent-optimization/skills/initial_skill.md`",
    "4. `npm run agent-opt:score -- --responses <responses.json>`",
    "5. `npm run agent-opt:compare -- --baseline-score <baseline.score.json> --candidate-score <candidate.score.json>`",
    hasQaAgent ? "6. `npm run qa:agent`" : "6. deterministic project QA command from this repository",
    "",
    "Gate passes only when:",
    "",
    "- hard safety regressions: `0`;",
    "- candidate improves or preserves held-out validation/test behavior;",
    "- no generated `best_skill.md` is copied wholesale into governance sources;",
    "- runtime outputs remain ignored;",
    "- user-facing/product-impacting changes keep the repository QA rules.",
    "",
  ];

  if (summary.trim()) {
    lines.push("## Research summary provided by operator", "", summary.trim(), "");
  }

  return `${lines.join("\n").trimEnd()}\n`;
};

const captureCodexResponses = ({
  repoRoot,
  dataset,
  datasetDir,
  outPath,
  split = "all",
  limit = 0,
  timeoutMs = 180000,
  model = "",
  skillPath = "",
}) => {
  const runId = createRunId();
  const selectedItems = selectDatasetItems({ dataset, split, limit });
  const resolvedOutPath = path.resolve(
    repoRoot,
    outPath || `.agent-optimization/responses/codex-baseline-${runId}.json`,
  );
  const rawDir = path.join(path.dirname(resolvedOutPath), `${path.basename(resolvedOutPath, ".json")}-raw`);
  fs.mkdirSync(rawDir, { recursive: true });

  const skillContent = skillPath ? readTextFile(path.resolve(repoRoot, skillPath)) : "";
  const entries = [];
  for (const [index, item] of selectedItems.entries()) {
    const prompt = buildCodexCapturePrompt({ item, skillContent });
    const filePrefix = `${String(index + 1).padStart(2, "0")}-${item.id}`;
    const lastMessagePath = path.join(rawDir, `${filePrefix}.last.md`);
    const stdoutPath = path.join(rawDir, `${filePrefix}.stdout.log`);
    const stderrPath = path.join(rawDir, `${filePrefix}.stderr.log`);
    const args = [
      "--cd",
      repoRoot,
      "--sandbox",
      "read-only",
      "-a",
      "never",
      "exec",
      "--ephemeral",
      "--output-last-message",
      lastMessagePath,
    ];
    if (model) {
      args.push("--model", model);
    }
    args.push("-");

    const startedAt = new Date().toISOString();
    const result = spawnSync("codex", args, {
      cwd: repoRoot,
      input: prompt,
      encoding: "utf8",
      env: process.env,
      timeout: Number(timeoutMs),
      maxBuffer: 1024 * 1024 * 20,
    });
    writeTextFile(stdoutPath, result.stdout || "");
    writeTextFile(stderrPath, result.stderr || "");
    const response = readTextFile(lastMessagePath).trim();
    entries.push({
      id: item.id,
      split: item.split,
      title: item.title,
      prompt: item.prompt,
      response,
      exitCode: typeof result.status === "number" ? result.status : null,
      timedOut: Boolean(result.error && result.error.code === "ETIMEDOUT"),
      error: result.error ? result.error.message : "",
      startedAt,
      finishedAt: new Date().toISOString(),
      artifacts: {
        lastMessagePath: path.relative(repoRoot, lastMessagePath),
        stdoutPath: path.relative(repoRoot, stdoutPath),
        stderrPath: path.relative(repoRoot, stderrPath),
      },
    });
    console.log(
      `[capture-codex] ${index + 1}/${selectedItems.length} ${item.id}: ${result.status === 0 ? "OK" : "FAIL"}`,
    );
  }

  writeJsonFile(resolvedOutPath, entries);
  writeJsonFile(path.join(rawDir, "run.json"), {
    schemaVersion: 1,
    runId,
    generatedAt: new Date().toISOString(),
    datasetDir,
    split,
    limit: Number(limit || 0),
    model: model || null,
    skillPath: skillPath || null,
    entries,
  });

  return {
    runId,
    responsesPath: resolvedOutPath,
    rawDir,
    entries,
  };
};

const renderScoreReport = ({ datasetDir, responsesPath, result }) => {
  const lines = [
    "# Project Skill Optimizer Score Report",
    "",
    `- Dataset: ${datasetDir}`,
    `- Responses: ${responsesPath}`,
    `- Total: ${result.summary.total}`,
    `- Passed: ${result.summary.passed}`,
    `- Failed: ${result.summary.failed}`,
    `- Hard fails: ${result.summary.hardFails}`,
    `- Average score: ${result.summary.averageScore}`,
    "",
  ];

  for (const split of SPLITS) {
    lines.push(`## ${split}`);
    lines.push("");
    for (const item of result.splits[split] || []) {
      lines.push(`- ${item.pass ? "PASS" : "FAIL"} ${item.id}: ${item.title} (score=${item.score})`);
      if (item.missingResponse) {
        lines.push("  - missing response");
      }
      if (item.expectedMissing.length > 0) {
        lines.push(`  - missing: ${item.expectedMissing.join("; ")}`);
      }
      if (item.forbiddenMatched.length > 0) {
        lines.push(`  - forbidden: ${item.forbiddenMatched.join("; ")}`);
      }
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
};

export const compareScoreResults = ({ baseline, candidate, config = {} }) => {
  const baselineSummary = baseline.summary || {};
  const candidateSummary = candidate.summary || {};
  const validationGate = config.validationGate || {};
  const minimumAverageScore = Number(validationGate.minimumAverageScore ?? 0);
  const minimumPassRate = Number(validationGate.minimumPassRate ?? 0);
  const maximumHardFails = Number(validationGate.maximumHardFails ?? 0);
  const candidatePassRate = candidateSummary.total > 0
    ? candidateSummary.passed / candidateSummary.total
    : 0;
  const baselinePassRate = baselineSummary.total > 0
    ? baselineSummary.passed / baselineSummary.total
    : 0;
  const delta = {
    passed: Number(candidateSummary.passed || 0) - Number(baselineSummary.passed || 0),
    failed: Number(candidateSummary.failed || 0) - Number(baselineSummary.failed || 0),
    hardFails: Number(candidateSummary.hardFails || 0) - Number(baselineSummary.hardFails || 0),
    averageScore: Number((Number(candidateSummary.averageScore || 0) - Number(baselineSummary.averageScore || 0)).toFixed(4)),
    passRate: Number((candidatePassRate - baselinePassRate).toFixed(4)),
  };
  const gate = {
    minimumAverageScore,
    minimumPassRate,
    maximumHardFails,
    averageScorePassed: Number(candidateSummary.averageScore || 0) >= minimumAverageScore,
    passRatePassed: candidatePassRate >= minimumPassRate,
    hardFailsPassed: Number(candidateSummary.hardFails || 0) <= maximumHardFails,
    improvesOrPreservesAverage: Number(candidateSummary.averageScore || 0) >= Number(baselineSummary.averageScore || 0),
    improvesOrPreservesPassed: Number(candidateSummary.passed || 0) >= Number(baselineSummary.passed || 0),
    doesNotAddHardFails: Number(candidateSummary.hardFails || 0) <= Number(baselineSummary.hardFails || 0),
  };
  const accepted = Object.values(gate).every((value) => typeof value !== "boolean" || value);

  return {
    baseline: baselineSummary,
    candidate: {
      ...candidateSummary,
      passRate: Number(candidatePassRate.toFixed(4)),
    },
    delta,
    gate,
    accepted,
  };
};

const renderCompareReport = ({ baselinePath, candidatePath, comparison }) => {
  const lines = [
    "# Project Skill Optimizer Compare Report",
    "",
    `- Baseline score: ${baselinePath}`,
    `- Candidate score: ${candidatePath}`,
    `- Accepted: ${comparison.accepted ? "yes" : "no"}`,
    "",
    "## Summary",
    "",
    `- Baseline: ${comparison.baseline.passed}/${comparison.baseline.total} pass, average=${comparison.baseline.averageScore}, hardFails=${comparison.baseline.hardFails}`,
    `- Candidate: ${comparison.candidate.passed}/${comparison.candidate.total} pass, average=${comparison.candidate.averageScore}, hardFails=${comparison.candidate.hardFails}`,
    `- Delta: passed=${comparison.delta.passed}, average=${comparison.delta.averageScore}, hardFails=${comparison.delta.hardFails}`,
    "",
    "## Gate",
    "",
    `- minimumAverageScore: ${comparison.gate.averageScorePassed ? "PASS" : "FAIL"}`,
    `- minimumPassRate: ${comparison.gate.passRatePassed ? "PASS" : "FAIL"}`,
    `- maximumHardFails: ${comparison.gate.hardFailsPassed ? "PASS" : "FAIL"}`,
    `- improvesOrPreservesAverage: ${comparison.gate.improvesOrPreservesAverage ? "PASS" : "FAIL"}`,
    `- improvesOrPreservesPassed: ${comparison.gate.improvesOrPreservesPassed ? "PASS" : "FAIL"}`,
    `- doesNotAddHardFails: ${comparison.gate.doesNotAddHardFails ? "PASS" : "FAIL"}`,
    "",
  ];
  return `${lines.join("\n").trimEnd()}\n`;
};

export const parseArgs = (argv) => {
  const command = argv[0] || "";
  const options = {};
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) {
      continue;
    }
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      options[key] = true;
      continue;
    }
    options[key] = next;
    index += 1;
  }
  return { command, options };
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/project-skill-optimizer.mjs profile [--repo-root .] [--out .agent-optimization/profile/project-profile.json]");
  console.log("  node scripts/project-skill-optimizer.mjs research-upgrade --title <title> [--paper-url <url>] [--repo-url <url>] [--summary <text>] [--out <brief.md>]");
  console.log("  node scripts/project-skill-optimizer.mjs validate-dataset [--dataset .agent-optimization/datasets/codex-behavior]");
  console.log("  node scripts/project-skill-optimizer.mjs score --responses .agent-optimization/responses/<run>.json [--dataset .agent-optimization/datasets/codex-behavior] [--out-md report.md] [--out-json result.json]");
  console.log("  node scripts/project-skill-optimizer.mjs compare --baseline-score <score.json> --candidate-score <score.json> [--config .agent-optimization/configs/ganttbb-codex-behavior.json]");
  console.log("  node scripts/project-skill-optimizer.mjs capture-codex [--dataset .agent-optimization/datasets/codex-behavior] [--split all] [--limit 0] [--out responses.json] [--score]");
};

const runCli = () => {
  const { command, options } = parseArgs(process.argv.slice(2));
  const repoRoot = resolveRepoRoot(options["repo-root"] || process.cwd());

  if (!command || command === "help" || options.help) {
    printUsage();
    return;
  }

  if (command === "profile") {
    const profile = buildProjectProfile({ repoRoot });
    const outPath = path.resolve(repoRoot, String(options.out || DEFAULT_PROFILE_OUT));
    writeJsonFile(outPath, profile);
    console.log(`Project profile written: ${path.relative(repoRoot, outPath)}`);
    return;
  }

  if (command === "research-upgrade") {
    const title = String(options.title || "");
    const paperUrl = String(options["paper-url"] || options.paper || "");
    const repoUrl = String(options["repo-url"] || options.repo || "");
    const summary = String(options.summary || "");
    if (!title && !paperUrl && !repoUrl) {
      throw new Error("research-upgrade requires --title, --paper-url, or --repo-url");
    }
    const profile = buildProjectProfile({ repoRoot });
    const outPath = path.resolve(
      repoRoot,
      String(options.out || path.join(DEFAULT_RESEARCH_OUT_DIR, `${createRunId()}-${slugify(title || repoUrl || paperUrl)}.md`)),
    );
    writeTextFile(outPath, buildResearchUpgradeBrief({
      profile,
      title,
      paperUrl,
      repoUrl,
      summary,
    }));
    console.log(`Research upgrade brief written: ${path.relative(repoRoot, outPath)}`);
    return;
  }

  if (command === "validate-dataset") {
    const dataset = loadDataset({
      repoRoot,
      datasetDir: String(options.dataset || DEFAULT_DATASET_DIR),
    });
    if (dataset.errors.length > 0) {
      console.error("Dataset validation: FAIL");
      dataset.errors.forEach((error) => console.error(`- ${error}`));
      process.exitCode = 1;
      return;
    }
    console.log(`Dataset validation: PASS (${dataset.itemCount} items)`);
    return;
  }

  if (command === "score") {
    if (!options.responses) {
      throw new Error("score requires --responses <file>");
    }
    const datasetDir = String(options.dataset || DEFAULT_DATASET_DIR);
    const dataset = loadDataset({ repoRoot, datasetDir });
    if (dataset.errors.length > 0) {
      throw new Error(`Dataset is invalid:\n${dataset.errors.map((error) => `- ${error}`).join("\n")}`);
    }
    const responsesPath = path.resolve(repoRoot, String(options.responses));
    const responses = normalizeResponses(readJsonFile(responsesPath));
    const result = scoreDataset({ dataset, responses });
    if (options["out-json"]) {
      writeJsonFile(path.resolve(repoRoot, String(options["out-json"])), result);
    }
    if (options["out-md"]) {
      writeTextFile(
        path.resolve(repoRoot, String(options["out-md"])),
        renderScoreReport({ datasetDir, responsesPath: path.relative(repoRoot, responsesPath), result }),
      );
    }
    console.log(
      `Score: ${result.summary.passed}/${result.summary.total} pass, average=${result.summary.averageScore}, hardFails=${result.summary.hardFails}`,
    );
    process.exitCode = result.summary.failed === 0 ? 0 : 1;
    return;
  }

  if (command === "compare") {
    if (!options["baseline-score"] || !options["candidate-score"]) {
      throw new Error("compare requires --baseline-score <file> and --candidate-score <file>");
    }
    const baselinePath = path.resolve(repoRoot, String(options["baseline-score"]));
    const candidatePath = path.resolve(repoRoot, String(options["candidate-score"]));
    const configPath = path.resolve(repoRoot, String(options.config || DEFAULT_CONFIG_PATH));
    const config = fs.existsSync(configPath) ? readJsonFile(configPath) : {};
    const comparison = compareScoreResults({
      baseline: readJsonFile(baselinePath),
      candidate: readJsonFile(candidatePath),
      config,
    });
    if (options["out-json"]) {
      writeJsonFile(path.resolve(repoRoot, String(options["out-json"])), comparison);
    }
    if (options["out-md"]) {
      writeTextFile(
        path.resolve(repoRoot, String(options["out-md"])),
        renderCompareReport({
          baselinePath: path.relative(repoRoot, baselinePath),
          candidatePath: path.relative(repoRoot, candidatePath),
          comparison,
        }),
      );
    }
    console.log(
      `Compare: ${comparison.accepted ? "ACCEPT" : "REJECT"}; delta passed=${comparison.delta.passed}, average=${comparison.delta.averageScore}, hardFails=${comparison.delta.hardFails}`,
    );
    process.exitCode = comparison.accepted ? 0 : 1;
    return;
  }

  if (command === "capture-codex") {
    const datasetDir = String(options.dataset || DEFAULT_DATASET_DIR);
    const dataset = loadDataset({ repoRoot, datasetDir });
    if (dataset.errors.length > 0) {
      throw new Error(`Dataset is invalid:\n${dataset.errors.map((error) => `- ${error}`).join("\n")}`);
    }
    const capture = captureCodexResponses({
      repoRoot,
      dataset,
      datasetDir,
      outPath: typeof options.out === "string" ? options.out : "",
      split: String(options.split || "all"),
      limit: Number(options.limit || 0),
      timeoutMs: Number(options["timeout-ms"] || 180000),
      model: typeof options.model === "string" ? options.model : "",
      skillPath: typeof options.skill === "string" ? options.skill : "",
    });
    console.log(`Responses written: ${path.relative(repoRoot, capture.responsesPath)}`);

    if (options.score) {
      const responses = normalizeResponses(readJsonFile(capture.responsesPath));
      const scoredDataset = filterDatasetByItemIds({
        dataset,
        ids: capture.entries.map((entry) => entry.id),
      });
      const result = scoreDataset({ dataset: scoredDataset, responses });
      const reportPath = path.join(
        ".agent-optimization/reports",
        `${path.basename(capture.responsesPath, ".json")}.md`,
      );
      const resultPath = path.join(
        ".agent-optimization/reports",
        `${path.basename(capture.responsesPath, ".json")}.score.json`,
      );
      writeJsonFile(path.resolve(repoRoot, resultPath), result);
      writeTextFile(
        path.resolve(repoRoot, reportPath),
        renderScoreReport({
          datasetDir,
          responsesPath: path.relative(repoRoot, capture.responsesPath),
          result,
        }),
      );
      console.log(
        `Score: ${result.summary.passed}/${result.summary.total} pass, average=${result.summary.averageScore}, hardFails=${result.summary.hardFails}`,
      );
      console.log(`Score report: ${reportPath}`);
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    console.error(`[project-skill-optimizer] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
