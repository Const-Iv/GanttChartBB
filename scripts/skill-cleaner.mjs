#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_MODEL = "gpt-5.5";
const DEFAULT_CONTEXT_TOKENS = 272000;
const DEFAULT_EFFECTIVE_CONTEXT_PERCENT = 95;
const EMPTY_HASH = "811c9dc5";

/**
 * @typedef {{ dollar: number, fileRead: number, text: number }} Usage
 * @typedef {{
 *   name: string,
 *   baseName: string,
 *   description: string,
 *   path: string,
 *   realPath: string,
 *   dir: string,
 *   root: string,
 *   realRoot: string,
 *   scope: string,
 *   enabled: boolean,
 *   descChars: number,
 *   lineChars: number,
 *   lineBytes: number,
 *   bodyHash: string,
 *   bodyKey: string,
 *   descKey: string,
 * }} Skill
 * @typedef {{
 *   months: number,
 *   includeLogs: boolean,
 *   deepLogs: boolean,
 *   includeAll: boolean,
 *   model: string,
 *   budgetPercent: number,
 *   contextTokens: number,
 *   charsPerToken: number,
 *   maxLogMb: number,
 *   out: string,
 *   json: boolean,
 *   writeCards: boolean,
 *   health: boolean,
 *   onlyChanged: boolean,
 *   state: string,
 *   extraRoots: string[],
 *   homeDir?: string,
 * }} SkillCleanerOptions
 * @typedef {{
 *   skills: Skill[],
 *   usage: Map<string, Usage>,
 *   logFiles: string[],
 *   repoRoot?: string,
 *   options: Partial<SkillCleanerOptions>,
 *   generatedAt?: string,
 *   cardsCreated?: number,
 * }} SkillAuditReportInput
 * @typedef {{
 *   skills: number,
 *   cards: number,
 *   skillTargets: number,
 *   coveredSkillTargets: number,
 *   missingSkillTargets: number,
 *   highAttentionTargets: number,
 *   missingHighAttentionTargets: number,
 *   cardsCreated: number,
 *   inventoryHash: string,
 *   previousInventoryHash: string,
 *   inventoryChanged: boolean,
 *   statePath: string,
 *   reportPath: string,
 * }} SkillHealth
 * @typedef {Partial<SkillCleanerOptions> & {
 *   homeDir?: string,
 *   repoRoot?: string,
 *   generatedAt?: string,
 * }} RunSkillAuditInput
 * @typedef {{
 *   name: string,
 *   status: string,
 *   risk: string,
 *   skillId: string,
 *   targetPath: string,
 *   realTargetPath: string,
 *   path: string,
 *   relativePath: string,
 * }} SkillCard
 */

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * @param {string[]} [argv]
 * @returns {SkillCleanerOptions}
 */
export const parseArgs = (argv = process.argv.slice(2)) => {
  const options = {
    months: 3,
    includeLogs: false,
    deepLogs: false,
    includeAll: false,
    model: DEFAULT_MODEL,
    budgetPercent: 2,
    contextTokens: 0,
    charsPerToken: 4,
    maxLogMb: 300,
    out: "",
    json: false,
    writeCards: false,
    health: false,
    onlyChanged: false,
    state: "",
    extraRoots: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--months" && next) {
      options.months = toNumber(next, options.months);
      index += 1;
    } else if (arg === "--include-logs") {
      options.includeLogs = true;
    } else if (arg === "--no-logs") {
      options.includeLogs = false;
    } else if (arg === "--deep-logs") {
      options.deepLogs = true;
      options.includeLogs = true;
    } else if (arg === "--all") {
      options.includeAll = true;
    } else if (arg === "--model" && next) {
      options.model = next;
      index += 1;
    } else if (arg === "--budget-percent" && next) {
      options.budgetPercent = toNumber(next, options.budgetPercent);
      index += 1;
    } else if (arg === "--context-tokens" && next) {
      options.contextTokens = toNumber(next, 0);
      index += 1;
    } else if (arg === "--chars-per-token" && next) {
      options.charsPerToken = toNumber(next, options.charsPerToken);
      index += 1;
    } else if (arg === "--max-log-mb" && next) {
      options.maxLogMb = toNumber(next, options.maxLogMb);
      index += 1;
    } else if (arg === "--out" && next) {
      options.out = next;
      index += 1;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--write-cards") {
      options.writeCards = true;
    } else if (arg === "--health") {
      options.health = true;
    } else if (arg === "--only-changed") {
      options.onlyChanged = true;
      options.health = true;
    } else if (arg === "--state" && next) {
      options.state = next;
      index += 1;
    } else if (arg === "--root" && next) {
      options.extraRoots.push(next);
      index += 1;
    }
  }

  return options;
};

const expandHome = (input, homeDir = os.homedir()) =>
  String(input || "").replace(/^~(?=$|\/)/u, homeDir);

const exists = (filePath) => {
  return fs.existsSync(filePath);
};

const safeRealpath = (filePath) => {
  try {
    return fs.realpathSync(filePath);
  } catch {
    // Optional skill roots can disappear while auditing; keep the display path stable.
    return path.resolve(filePath);
  }
};

const sanitizeSingleLine = (value) =>
  String(value || "")
    .replace(/[\r\n\t]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

const parseYamlScalar = (raw) => {
  const value = String(raw || "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
};

const parseFrontmatter = (filePath) => {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/u);
  if (lines[0]?.trim() !== "---") {
    return null;
  }

  const frontmatter = [];
  let end = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index]?.trim() === "---") {
      end = index;
      break;
    }
    frontmatter.push(lines[index] ?? "");
  }
  if (end < 0) {
    return null;
  }

  let name = "";
  let description = "";
  for (let index = 0; index < frontmatter.length; index += 1) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/u.exec(frontmatter[index] ?? "");
    if (!match) {
      continue;
    }
    const [, key, raw = ""] = match;
    if (key === "name") {
      name = sanitizeSingleLine(parseYamlScalar(raw));
    }
    if (key === "description") {
      if (raw.trim() === "|" || raw.trim() === ">") {
        const block = [];
        for (let blockIndex = index + 1; blockIndex < frontmatter.length; blockIndex += 1) {
          if (/^[A-Za-z0-9_-]+:\s*/u.test(frontmatter[blockIndex] ?? "")) {
            break;
          }
          block.push((frontmatter[blockIndex] ?? "").replace(/^\s{2}/u, ""));
        }
        description = sanitizeSingleLine(block.join(" "));
      } else {
        description = sanitizeSingleLine(parseYamlScalar(raw));
      }
    }
  }

  return {
    name,
    description,
    body: lines.slice(end + 1).join("\n"),
  };
};

const walkFiles = (root, predicate, maxDepth = 8) => {
  const output = [];
  const seen = new Set();

  const walk = (dir, depth) => {
    if (depth > maxDepth) {
      return;
    }
    const realDir = safeRealpath(dir);
    if (seen.has(realDir)) {
      return;
    }
    seen.add(realDir);

    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      // Inaccessible optional skill roots are skipped; the report still shows reachable roots.
      return;
    }

    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") {
        continue;
      }
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        let stat = null;
        try {
          stat = fs.statSync(entryPath);
        } catch {
          // Broken symlinks or deleted files are expected in local caches during traversal.
          continue;
        }
        if (stat.isDirectory()) {
          walk(entryPath, depth + 1);
        }
      } else if (entry.isFile() && predicate(entryPath)) {
        output.push(entryPath);
      }
    }
  };

  if (exists(root)) {
    walk(root, 0);
  }
  return output.sort();
};

const fnv1a = (input) => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

const normalizeWords = (input) =>
  String(input || "")
    .toLowerCase()
    .replace(/[`"'’().,;:!?/\\[\]{}_-]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

const wordSet = (input) =>
  new Set(normalizeWords(input).split(" ").filter((word) => word.length >= 2));

const jaccard = (a, b) => {
  if (a.size === 0 && b.size === 0) {
    return 1;
  }
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) {
      intersection += 1;
    }
  }
  return intersection / (a.size + b.size - intersection);
};

const groupBy = (items, keyFn) => {
  const grouped = new Map();
  for (const item of items) {
    const key = keyFn(item);
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  }
  return grouped;
};

const scopeForRoot = (root) => {
  const normalized = root.split(path.sep).join("/");
  if (normalized.includes("/.codex/plugins/cache")) {
    return "codex-plugin";
  }
  if (normalized.includes("/.codex/skills")) {
    return "codex";
  }
  if (normalized.includes("/.agents/skills")) {
    return "repo";
  }
  return "extra";
};

const pluginPrefixFor = (filePath) => {
  const parts = filePath.split(path.sep);
  const cacheIndex = parts.indexOf("cache");
  const skillsIndex = parts.lastIndexOf("skills");
  if (cacheIndex >= 0 && skillsIndex > cacheIndex + 1) {
    const maybePlugin = parts[cacheIndex + 2];
    if (maybePlugin && !maybePlugin.startsWith("plugin-install-")) {
      return maybePlugin;
    }
    return parts[cacheIndex + 3] ?? null;
  }
  return null;
};

const disabledPluginMatches = (disabledPlugin, pluginPrefix) =>
  disabledPlugin === pluginPrefix || disabledPlugin.startsWith(`${pluginPrefix}@`);

const readConfigState = ({ homeDir }) => {
  const disabledPaths = new Set();
  const disabledPlugins = new Set();
  const configPath = path.join(homeDir, ".codex/config.toml");
  if (!exists(configPath)) {
    return { disabledPaths, disabledPlugins };
  }

  const lines = fs.readFileSync(configPath, "utf8").split(/\r?\n/u);
  let block = "";
  let currentPath = "";
  for (const line of lines) {
    const skillBlock = /^\[\[skills\.config\]\]/u.test(line);
    const pluginBlock = /^\[plugins\."([^"]+)"\]/u.exec(line);
    if (skillBlock) {
      block = "skill";
      currentPath = "";
      continue;
    }
    if (pluginBlock) {
      block = `plugin:${pluginBlock[1]}`;
      continue;
    }
    if (/^\[/u.test(line)) {
      block = "";
      currentPath = "";
      continue;
    }
    if (block === "skill") {
      const pathMatch = /^path\s*=\s*"([^"]+)"/u.exec(line);
      if (pathMatch) {
        currentPath = expandHome(pathMatch[1] ?? "", homeDir);
      }
      if (/^enabled\s*=\s*false/u.test(line) && currentPath) {
        disabledPaths.add(currentPath);
      }
    } else if (block.startsWith("plugin:") && /^enabled\s*=\s*false/u.test(line)) {
      disabledPlugins.add(block.slice("plugin:".length));
    }
  }
  return { disabledPaths, disabledPlugins };
};

const discoverRoots = ({ homeDir = os.homedir(), repoRoot = process.cwd(), extraRoots = [] } = {}) => {
  const rootsByRealPath = new Map();
  const candidates = [
    path.join(homeDir, ".codex/skills"),
    path.join(homeDir, ".codex/plugins/cache"),
    path.join(repoRoot, ".agents/skills"),
    path.join(repoRoot, "skills"),
    ...extraRoots.map((root) => expandHome(root, homeDir)),
  ];

  for (const root of candidates) {
    if (!exists(root)) {
      continue;
    }
    const realRoot = safeRealpath(root);
    const current = rootsByRealPath.get(realRoot);
    if (!current || root.length < current.length) {
      rootsByRealPath.set(realRoot, root);
    }
  }
  return [...rootsByRealPath.values()].sort();
};

const renderSkillLine = (skill, description = skill.description) =>
  description
    ? `- ${skill.name}: ${description} (file: ${skill.path})`
    : `- ${skill.name}: (file: ${skill.path})`;

/**
 * @param {{ homeDir?: string, repoRoot?: string, extraRoots?: string[] }} [input]
 * @returns {Skill[]}
 */
export const discoverSkills = ({ homeDir = os.homedir(), repoRoot = process.cwd(), extraRoots = [] } = {}) => {
  const { disabledPaths, disabledPlugins } = readConfigState({ homeDir });
  const skillsByRealPath = new Map();

  for (const root of discoverRoots({ homeDir, repoRoot, extraRoots })) {
    for (const filePath of walkFiles(root, (candidate) => path.basename(candidate) === "SKILL.md", 10)) {
      const parsed = parseFrontmatter(filePath);
      if (!parsed) {
        continue;
      }
      const baseName = parsed.name || path.basename(path.dirname(filePath));
      const pluginPrefix = pluginPrefixFor(filePath);
      const name = pluginPrefix ? `${pluginPrefix}:${baseName}` : baseName;
      const rendered = renderSkillLine({ name, description: parsed.description, path: filePath });
      const realPath = safeRealpath(filePath);
      const bodyKey = normalizeWords(parsed.body);
      const disabledByPath = disabledPaths.has(filePath) || disabledPaths.has(realPath);
      const disabledByPlugin =
        pluginPrefix !== null &&
        [...disabledPlugins].some((pluginName) => disabledPluginMatches(pluginName, pluginPrefix));
      const skill = {
        name,
        baseName,
        description: parsed.description ?? "",
        path: filePath,
        realPath,
        dir: path.dirname(filePath),
        root,
        realRoot: safeRealpath(root),
        scope: scopeForRoot(root),
        enabled: !disabledByPath && !disabledByPlugin,
        descChars: [...(parsed.description ?? "")].length,
        lineChars: [...`${rendered}\n`].length,
        lineBytes: Buffer.byteLength(`${rendered}\n`, "utf8"),
        bodyHash: fnv1a(bodyKey),
        bodyKey,
        descKey: normalizeWords(parsed.description),
      };
      const existing = skillsByRealPath.get(realPath);
      if (!existing || skill.path.length < existing.path.length) {
        skillsByRealPath.set(realPath, skill);
      }
    }
  }

  return [...skillsByRealPath.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
};

const toRepoPath = (repoRoot, filePath) =>
  path.relative(repoRoot, filePath).split(path.sep).join("/");

const isRepoRelativePath = (relativePath) =>
  relativePath !== "" &&
  relativePath !== "." &&
  relativePath !== ".." &&
  !relativePath.startsWith("../") &&
  !path.isAbsolute(relativePath);

const skillCardId = (skill) => `${skill.scope}:${skill.name}:${fnv1a(skill.realPath)}`;

const cardTargetPathForSkill = (repoRoot, skill) => {
  const relativePath = toRepoPath(repoRoot, skill.path);
  return isRepoRelativePath(relativePath) ? relativePath : "";
};

const pathHintForSkill = (skill) => {
  const homeDir = os.homedir();
  const normalizedHome = homeDir.endsWith(path.sep) ? homeDir : `${homeDir}${path.sep}`;
  if (skill.path === homeDir || skill.path.startsWith(normalizedHome)) {
    return `~/${path.relative(homeDir, skill.path).split(path.sep).join("/")}`;
  }
  return skill.path;
};

const yamlQuote = (value) => `"${String(value || "").replace(/\\/gu, "\\\\").replace(/"/gu, '\\"')}"`;

const generatedCardFileName = (skill) => {
  const slug = `${skill.scope}-${skill.name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 90) || "skill";
  return `${slug}-${fnv1a(skill.realPath).slice(0, 8)}.md`;
};

const uniqueCardPath = (cardRoot, fileName) => {
  const parsed = path.parse(fileName);
  let candidate = path.join(cardRoot, fileName);
  let suffix = 2;
  while (exists(candidate)) {
    candidate = path.join(cardRoot, `${parsed.name}-${suffix}${parsed.ext}`);
    suffix += 1;
  }
  return candidate;
};

const parseSimpleFrontmatter = (filePath) => {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/u);
  if (lines[0]?.trim() !== "---") {
    return {};
  }
  const fields = {};
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "---") {
      break;
    }
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/u.exec(line);
    if (!match) {
      continue;
    }
    fields[match[1]] = sanitizeSingleLine(parseYamlScalar(match[2] ?? ""));
  }
  return fields;
};

export const discoverSkillCards = ({ repoRoot = process.cwd() } = {}) => {
  const cardRoot = path.join(repoRoot, ".agent-optimization/skill-cards");
  return walkFiles(cardRoot, (candidate) => candidate.endsWith(".md"), 4)
    .map((filePath) => {
      const fields = parseSimpleFrontmatter(filePath);
      const targetPath = fields.skill || fields.target || "";
      const absoluteTargetPath = targetPath ? path.resolve(repoRoot, targetPath) : "";
      return {
        name: fields.name || path.basename(filePath, ".md"),
        status: fields.status || "unknown",
        risk: fields.risk || "unknown",
        skillId: fields.skill_id || fields.skillId || "",
        targetPath,
        realTargetPath: absoluteTargetPath ? safeRealpath(absoluteTargetPath) : "",
        path: filePath,
        relativePath: toRepoPath(repoRoot, filePath),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.relativePath.localeCompare(b.relativePath));
};

const skillHasExecutableSupport = (skill) =>
  walkFiles(skill.dir, (candidate) => candidate !== skill.path, 4).some((candidate) => {
    const relative = path.relative(skill.dir, candidate).split(path.sep).join("/");
    return (
      relative.startsWith("scripts/") ||
      /\.(?:cjs|go|js|mjs|py|rb|sh|ts|tsx)$/u.test(candidate)
    );
  });

const highAttentionSkillTargets = ({ repoRoot, skills }) => {
  const targets = [];
  const initialSkillPath = path.join(repoRoot, ".agent-optimization/skills/initial_skill.md");
  if (exists(initialSkillPath)) {
    targets.push({
      name: "ganttbb-codex-behavior",
      reason: "project-candidate-skill",
      path: initialSkillPath,
      relativePath: toRepoPath(repoRoot, initialSkillPath),
      realPath: safeRealpath(initialSkillPath),
      skillId: "",
    });
  }

  for (const skill of skills) {
    const repoPath = toRepoPath(repoRoot, skill.path);
    const repoOwned = skill.scope === "repo" || repoPath.startsWith("skills/");
    if (!repoOwned || !skillHasExecutableSupport(skill)) {
      continue;
    }
    targets.push({
      name: skill.name,
      reason: "repo-skill-with-executable-support",
      path: skill.path,
      relativePath: repoPath,
      realPath: safeRealpath(skill.path),
      skillId: skillCardId(skill),
    });
  }

  return targets.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
};

const allSkillTargets = ({ repoRoot, skills }) =>
  skills.map((skill) => ({
    name: skill.name,
    reason: "discovered-skill",
    path: skill.path,
    relativePath: cardTargetPathForSkill(repoRoot, skill) || pathHintForSkill(skill),
    realPath: safeRealpath(skill.path),
    skillId: skillCardId(skill),
    skill,
  }));

const buildTrustCardSummary = ({ repoRoot, skills }) => {
  const cards = discoverSkillCards({ repoRoot });
  const skillTargets = allSkillTargets({ repoRoot, skills });
  const highAttentionTargets = highAttentionSkillTargets({ repoRoot, skills });
  const cardsByTarget = new Map();
  const cardsBySkillId = new Map();
  for (const card of cards) {
    if (card.realTargetPath) {
      cardsByTarget.set(card.realTargetPath, [...(cardsByTarget.get(card.realTargetPath) ?? []), card]);
    }
    if (card.skillId) {
      cardsBySkillId.set(card.skillId, [...(cardsBySkillId.get(card.skillId) ?? []), card]);
    }
  }
  const hasCoverage = (target) =>
    Boolean((target.skillId && cardsBySkillId.has(target.skillId)) || cardsByTarget.has(target.realPath));
  const coveredSkillTargets = skillTargets.filter(hasCoverage);
  const missingSkillTargets = skillTargets.filter((target) => !hasCoverage(target));
  const coveredHighAttentionTargets = highAttentionTargets.filter(hasCoverage);
  const missingHighAttentionTargets = highAttentionTargets.filter((target) => !hasCoverage(target));
  return {
    cards,
    skillTargets,
    coveredSkillTargets,
    missingSkillTargets,
    highAttentionTargets,
    coveredHighAttentionTargets,
    missingHighAttentionTargets,
    targets: highAttentionTargets,
    coveredTargets: coveredHighAttentionTargets,
    missingTargets: missingHighAttentionTargets,
  };
};

const sourceLabelForSkill = (skill) => {
  if (skill.scope === "repo") {
    return "repo-local";
  }
  if (skill.scope === "codex" && skill.path.includes(`${path.sep}.codex${path.sep}skills${path.sep}.system${path.sep}`)) {
    return "codex-system";
  }
  if (skill.scope === "codex") {
    return "codex-personal";
  }
  return skill.scope;
};

const riskLevelForSkill = (skill) => {
  if (skill.scope === "repo" && skillHasExecutableSupport(skill)) {
    return "medium";
  }
  if (skill.scope === "codex-plugin" || skill.scope === "codex" || skill.scope === "extra") {
    return "medium";
  }
  return "low";
};

const renderGeneratedSkillCard = ({ repoRoot, skill, generatedAt }) => {
  const targetPath = cardTargetPathForSkill(repoRoot, skill);
  const sourcePathHint = targetPath || pathHintForSkill(skill);
  const risk = riskLevelForSkill(skill);
  const source = sourceLabelForSkill(skill);
  const description =
    skill.description ||
    "Назначение не описано во frontmatter навыка; перед активным использованием нужен ручной просмотр `SKILL.md`.";
  const frontmatter = [
    "---",
    `skill_id: ${yamlQuote(skillCardId(skill))}`,
    ...(targetPath ? [`skill: ${yamlQuote(targetPath)}`] : []),
    `name: ${yamlQuote(skill.name)}`,
    "owner: GanttBB owner",
    `source: ${source}`,
    `source_path_hint: ${yamlQuote(sourcePathHint)}`,
    "status: generated-review",
    `risk: ${risk}`,
    `last_reviewed: ${generatedAt.slice(0, 10)}`,
    "eval: .memory-bank/eval-specs/skill-cleaner-routing.md",
    "qa: npm run agent-skills:audit",
    "---",
    "",
  ];

  return [
    ...frontmatter,
    `# Skill Card: ${skill.name}`,
    "",
    "## Простое назначение",
    "",
    `Коротко: ${description}`,
    "",
    "## Что ему разрешено",
    "",
    "- Помогать только в рамках задачи, для которой навык явно подходит.",
    "- Читать минимальный нужный контекст и следовать локальным правилам GanttBB.",
    "- Предлагать изменения как reviewable diff и подтверждать результат проверками.",
    "",
    "## Что ему запрещено",
    "",
    "- Читать, печатать или переносить секреты.",
    "- Удалять данные, менять личные настройки агента или править skill roots без отдельного решения владельца.",
    "- Становиться обязательным правилом проекта только из-за наличия этой карточки.",
    "",
    "## Основные риски",
    "",
    `- Карточка создана автоматически: статус \`generated-review\` означает, что нужен ручной просмотр источника.`,
    `- Источник: \`${source}\`; риск: \`${risk}\`; фактический файл указан в \`source_path_hint\`.`,
    "- Внешние или plugin skills могут измениться при обновлении пакета, поэтому после обновления нужен повторный аудит.",
    "",
    "## Как проверять",
    "",
    "- Eval: `.memory-bank/eval-specs/skill-cleaner-routing.md`.",
    "- QA: `npm run agent-skills:audit` должен показывать `missing_skill_targets: 0`.",
    "- Решение о повышении статуса принимает владелец после просмотра карточки и исходного `SKILL.md`.",
    "",
  ].join("\n");
};

export const writeMissingSkillCards = ({ repoRoot = process.cwd(), skills = [], generatedAt = new Date().toISOString() } = {}) => {
  const trust = buildTrustCardSummary({ repoRoot, skills });
  const cardRoot = path.join(repoRoot, ".agent-optimization/skill-cards");
  fs.mkdirSync(cardRoot, { recursive: true });
  const created = [];
  for (const target of trust.missingSkillTargets) {
    if (!target.skill) {
      continue;
    }
    const skill = target.skill;
    const cardPath = uniqueCardPath(cardRoot, generatedCardFileName(skill));
    fs.writeFileSync(cardPath, renderGeneratedSkillCard({ repoRoot, skill, generatedAt }), "utf8");
    created.push({
      skillName: skill.name,
      path: cardPath,
      relativePath: toRepoPath(repoRoot, cardPath),
    });
  }
  return created;
};

const skillInventoryHash = (skills) => {
  const payload = skills
    .map((skill) => ({
      name: skill.name,
      baseName: skill.baseName,
      scope: skill.scope,
      enabled: skill.enabled,
      realPath: skill.realPath,
      description: skill.description,
      bodyHash: skill.bodyHash,
    }))
    .sort((a, b) => a.realPath.localeCompare(b.realPath) || a.name.localeCompare(b.name));
  return fnv1a(JSON.stringify(payload));
};

const readPreviousHealthState = (statePath) => {
  if (!statePath || !exists(statePath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return {};
  }
};

const writeHealthState = ({ statePath, generatedAt, inventoryHash, skills }) => {
  if (!statePath) {
    return;
  }
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(
    statePath,
    `${JSON.stringify({
      schemaVersion: 1,
      generatedAt,
      inventoryHash,
      skills,
    }, null, 2)}\n`,
    "utf8",
  );
};

const buildSkillHealth = ({ repoRoot, skills, reportPath, cardsCreated, generatedAt, statePath = "" }) => {
  const trust = buildTrustCardSummary({ repoRoot, skills });
  const inventoryHash = skillInventoryHash(skills);
  const absoluteStatePath = statePath ? path.resolve(repoRoot, statePath) : "";
  const previous = readPreviousHealthState(absoluteStatePath);
  const previousInventoryHash = typeof previous.inventoryHash === "string" ? previous.inventoryHash : "";
  const inventoryChanged = previousInventoryHash !== inventoryHash;
  writeHealthState({
    statePath: absoluteStatePath,
    generatedAt,
    inventoryHash,
    skills: skills.length,
  });

  return {
    skills: skills.length,
    cards: trust.cards.length,
    skillTargets: trust.skillTargets.length,
    coveredSkillTargets: trust.coveredSkillTargets.length,
    missingSkillTargets: trust.missingSkillTargets.length,
    highAttentionTargets: trust.highAttentionTargets.length,
    missingHighAttentionTargets: trust.missingHighAttentionTargets.length,
    cardsCreated,
    inventoryHash,
    previousInventoryHash,
    inventoryChanged,
    statePath: absoluteStatePath,
    reportPath,
  };
};

const renderHealthLines = (health) => {
  const status = health.missingSkillTargets === 0 && health.missingHighAttentionTargets === 0 ? "PASS" : "ATTENTION";
  const attention =
    health.inventoryChanged || health.cardsCreated > 0 || health.missingSkillTargets > 0 || health.missingHighAttentionTargets > 0
      ? "yes"
      : "no";
  return [
    `Skill health: ${status}`,
    `Skills: ${health.skills}`,
    `Cards: ${health.cards}`,
    `Coverage: ${health.coveredSkillTargets}/${health.skillTargets}`,
    `Missing: ${health.missingSkillTargets}`,
    `High-attention missing: ${health.missingHighAttentionTargets}`,
    `New cards: ${health.cardsCreated}`,
    `Inventory changed: ${health.inventoryChanged ? "yes" : "no"}`,
    `Manual attention: ${attention}`,
    `Report: ${path.relative(process.cwd(), health.reportPath)}`,
  ];
};

const walkRecentFiles = (root, predicate, cutoffMs, maxDepth = 8) => {
  const output = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth) {
      return;
    }
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      // Missing log folders are normal when log scanning is explicitly requested.
      return;
    }
    for (const entry of entries) {
      const entryPath = path.join(dir, entry.name);
      let stat = null;
      try {
        stat = fs.statSync(entryPath);
      } catch {
        // Logs may rotate during audit; skip vanished entries instead of failing the report.
        continue;
      }
      if (entry.isDirectory()) {
        if (depth > 0 && stat.mtimeMs < cutoffMs) {
          continue;
        }
        walk(entryPath, depth + 1);
      } else if (entry.isFile() && stat.mtimeMs >= cutoffMs && predicate(entryPath)) {
        output.push(entryPath);
      }
    }
  };
  if (exists(root)) {
    walk(root, 0);
  }
  return output.sort();
};

const recentLogFiles = ({ homeDir, months, includeLogs, deepLogs }) => {
  if (!includeLogs) {
    return [];
  }
  const files = new Set();
  const cutoffMs = Date.now() - Math.max(0, months) * 31 * 24 * 60 * 60 * 1000;
  const historyPath = path.join(homeDir, ".codex/history.jsonl");
  if (exists(historyPath)) {
    files.add(historyPath);
  }

  const roots = [path.join(homeDir, ".codex/sessions")];
  if (deepLogs) {
    roots.push(path.join(homeDir, ".codex/archived_sessions"), path.join(homeDir, ".openclaw"), path.join(homeDir, ".clawd"));
  }
  for (const root of roots) {
    for (const filePath of walkRecentFiles(
      root,
      (candidate) => candidate.endsWith(".jsonl") || candidate.endsWith(".log"),
      cutoffMs,
      8,
    )) {
      files.add(filePath);
    }
  }
  return [...files].sort();
};

const countTokens = (values) => {
  const counts = new Map();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
};

/**
 * @param {{ skills: Skill[], logFiles: string[], maxLogBytes?: number }} input
 * @returns {Map<string, Usage>}
 */
export const scanUsage = ({ skills, logFiles, maxLogBytes = 300 * 1024 * 1024 }) => {
  const usage = new Map(skills.map((skill) => [skill.name, { dollar: 0, fileRead: 0, text: 0 }]));
  const aliases = new Map();
  for (const skill of skills) {
    const values = new Set([skill.name, skill.baseName, skill.name.split(":").at(-1) ?? skill.name]);
    aliases.set(skill.name, [...values].map((value) => value.toLowerCase()));
  }

  let consumedBytes = 0;
  for (const filePath of logFiles) {
    let text = "";
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 150 * 1024 * 1024 || consumedBytes + stat.size > maxLogBytes) {
        continue;
      }
      consumedBytes += stat.size;
      text = fs.readFileSync(filePath, "utf8");
    } catch {
      // Session logs can rotate or be permission-limited; usage evidence remains heuristic.
      continue;
    }

    const dollarCounts = countTokens(
      [...text.matchAll(/\$([A-Za-z][A-Za-z0-9_.:-]{1,100})/gu)].map((match) => (match[1] ?? "").toLowerCase()),
    );
    const pathCounts = countTokens(
      [...text.matchAll(/(?:^|[/"'`\\])(?:\.agents\/)?skills\/([^/"'`\\\s]+)\/SKILL\.md/gu)].map((match) =>
        (match[1] ?? "").toLowerCase()
      ),
    );
    const textCounts = countTokens(
      [...text.matchAll(/\b(?:use|using|load|read)\s+`?\$?([A-Za-z][A-Za-z0-9_.:-]{1,100})`?/giu)].map((match) =>
        (match[1] ?? "").toLowerCase()
      ),
    );

    for (const [skillName, skillAliases] of aliases) {
      const item = usage.get(skillName);
      if (!item) {
        continue;
      }
      for (const alias of skillAliases) {
        item.dollar += dollarCounts.get(alias) ?? 0;
        item.fileRead += pathCounts.get(alias) ?? 0;
        item.text += textCounts.get(alias) ?? 0;
      }
    }
  }

  return usage;
};

const formatPct = (value) => `${Math.round(value * 100)}%`;
const formatOnePct = (value) => `${(value * 100).toFixed(1)}%`;
const formatNumber = (value) => Math.round(value).toLocaleString("en-US");
const tokenCost = (text) => Math.ceil(Buffer.byteLength(text, "utf8") / 4);
const lineTokenCost = (line) => tokenCost(`${line}\n`);
const fullLineTokenCost = (skill) => lineTokenCost(renderSkillLine(skill, skill.description));
const minimumLineTokenCost = (skill) => lineTokenCost(renderSkillLine(skill, ""));

const renderSkillDescriptionPrefix = (skill, descriptionChars) =>
  [...skill.description].slice(0, Math.max(0, descriptionChars)).join("");

const extraDescriptionCosts = (skill) => {
  const minimumLine = renderSkillLine(skill, "");
  const minimumBytes = Buffer.byteLength(`${minimumLine}\n`, "utf8");
  const minimumCost = Math.ceil(minimumBytes / 4);
  const costs = [0];
  let prefixBytes = 0;
  for (const char of skill.description) {
    prefixBytes += Buffer.byteLength(char, "utf8");
    const renderedBytes = minimumBytes + prefixBytes + 1;
    costs.push(Math.ceil(renderedBytes / 4) - minimumCost);
  }
  return costs;
};

const skillOrderRank = (skill) => {
  if (skill.path.includes("/.codex/skills/.system/")) {
    return 0;
  }
  if (skill.scope === "codex-plugin") {
    return 1;
  }
  if (skill.scope === "repo") {
    return 2;
  }
  if (skill.scope === "codex") {
    return 3;
  }
  return 4;
};

const orderedSkillsForBudget = (skills) =>
  [...skills].sort((a, b) => skillOrderRank(a) - skillOrderRank(b) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));

const codexBudgetedSkillCost = (skills, budgetTokens) => {
  const ordered = orderedSkillsForBudget(skills);
  const fullTokens = ordered.reduce((sum, skill) => sum + fullLineTokenCost(skill), 0);
  const minimumTokens = ordered.reduce((sum, skill) => sum + minimumLineTokenCost(skill), 0);

  if (fullTokens <= budgetTokens) {
    return {
      fullTokens,
      minimumTokens,
      budgetedTokens: fullTokens,
      includedSkills: ordered.length,
      omittedSkills: 0,
      truncatedDescriptionChars: 0,
      truncatedDescriptionCount: 0,
    };
  }

  if (minimumTokens <= budgetTokens) {
    const descriptionLengths = ordered.map((skill) => [...skill.description].length);
    const allocatedLengths = ordered.map(() => 0);
    const currentExtraCosts = ordered.map(() => 0);
    const extraCostsByIndex = ordered.map(extraDescriptionCosts);
    let remaining = budgetTokens - minimumTokens;

    while (true) {
      let changed = false;
      for (let index = 0; index < ordered.length; index += 1) {
        if (allocatedLengths[index] >= descriptionLengths[index]) {
          continue;
        }
        const nextLength = allocatedLengths[index] + 1;
        const nextCost = extraCostsByIndex[index]?.[nextLength] ?? currentExtraCosts[index];
        const delta = nextCost - currentExtraCosts[index];
        if (delta <= remaining) {
          allocatedLengths[index] = nextLength;
          currentExtraCosts[index] = nextCost;
          remaining -= delta;
          changed = true;
        }
      }
      if (!changed) {
        break;
      }
    }

    const rendered = ordered.map((skill, index) =>
      renderSkillLine(skill, renderSkillDescriptionPrefix(skill, allocatedLengths[index] ?? 0))
    );
    return {
      fullTokens,
      minimumTokens,
      budgetedTokens: rendered.reduce((sum, line) => sum + lineTokenCost(line), 0),
      includedSkills: ordered.length,
      omittedSkills: 0,
      truncatedDescriptionChars: ordered.reduce(
        (sum, skill, index) => sum + Math.max(0, [...skill.description].length - (allocatedLengths[index] ?? 0)),
        0,
      ),
      truncatedDescriptionCount: ordered.filter(
        (skill, index) => (allocatedLengths[index] ?? 0) < [...skill.description].length,
      ).length,
    };
  }

  let budgetedTokens = 0;
  let includedSkills = 0;
  let omittedSkills = 0;
  let truncatedDescriptionChars = 0;
  let truncatedDescriptionCount = 0;

  for (const skill of ordered) {
    const minimumCost = minimumLineTokenCost(skill);
    if (budgetedTokens + minimumCost <= budgetTokens) {
      budgetedTokens += minimumCost;
      includedSkills += 1;
    } else {
      omittedSkills += 1;
    }
    const descriptionChars = [...skill.description].length;
    truncatedDescriptionChars += descriptionChars;
    if (descriptionChars > 0) {
      truncatedDescriptionCount += 1;
    }
  }

  return {
    fullTokens,
    minimumTokens,
    budgetedTokens,
    includedSkills,
    omittedSkills,
    truncatedDescriptionChars,
    truncatedDescriptionCount,
  };
};

const inferModelContext = ({ homeDir, model, contextTokens }) => {
  if (contextTokens > 0) {
    return { tokens: contextTokens, source: "--context-tokens", effectivePercent: null };
  }
  const cachePath = path.join(homeDir ?? os.homedir(), ".codex/models_cache.json");
  if (exists(cachePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
      const record = findModelRecord(parsed, model);
      const tokens = Number(record?.context_window);
      const effectivePercent = Number(record?.effective_context_window_percent);
      if (Number.isFinite(tokens) && tokens > 0) {
        return {
          tokens,
          source: cachePath,
          effectivePercent: Number.isFinite(effectivePercent) && effectivePercent > 0 ? effectivePercent : null,
        };
      }
    } catch {
      // Corrupt model cache should not block audit; fallback context is labeled in the report.
    }
  }
  return {
    tokens: DEFAULT_CONTEXT_TOKENS,
    source: `fallback:${DEFAULT_MODEL}`,
    effectivePercent: DEFAULT_EFFECTIVE_CONTEXT_PERCENT,
  };
};

const findModelRecord = (value, target) => {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findModelRecord(item, target);
      if (found) {
        return found;
      }
    }
    return null;
  }
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value;
  const names = [record.slug, record.id, record.model, record.name]
    .filter((item) => typeof item === "string")
    .map((item) => item.toLowerCase());
  if (names.includes(String(target).toLowerCase())) {
    return record;
  }
  for (const item of Object.values(record)) {
    const found = findModelRecord(item, target);
    if (found) {
      return found;
    }
  }
  return null;
};

const calculateBudget = ({ skills, options }) => {
  const context = inferModelContext({
    homeDir: options.homeDir,
    model: options.model,
    contextTokens: Number(options.contextTokens || 0),
  });
  const budgetTokens = Math.floor(context.tokens * (Number(options.budgetPercent || 2) / 100));
  const codexCost = codexBudgetedSkillCost(skills, budgetTokens);
  const effectiveContextTokens = context.effectivePercent
    ? Math.floor(context.tokens * (context.effectivePercent / 100))
    : null;
  const effectiveBudgetTokens = effectiveContextTokens
    ? Math.floor(effectiveContextTokens * (Number(options.budgetPercent || 2) / 100))
    : null;

  return {
    model: options.model,
    contextTokens: context.tokens,
    contextSource: context.source,
    effectivePercent: context.effectivePercent,
    effectiveContextTokens,
    budgetPercent: Number(options.budgetPercent || 2),
    budgetTokens,
    effectiveBudgetTokens,
    unbudgetedFullTokens: codexCost.fullTokens,
    minimumTokens: codexCost.minimumTokens,
    budgetedTokens: codexCost.budgetedTokens,
    includedSkills: codexCost.includedSkills,
    omittedSkills: codexCost.omittedSkills,
    truncatedDescriptionChars: codexCost.truncatedDescriptionChars,
    truncatedDescriptionCount: codexCost.truncatedDescriptionCount,
    usedOfBudget: budgetTokens > 0 ? codexCost.budgetedTokens / budgetTokens : 0,
    unbudgetedUsedOfBudget: budgetTokens > 0 ? codexCost.fullTokens / budgetTokens : 0,
    usedOfContext: context.tokens > 0 ? codexCost.budgetedTokens / context.tokens : 0,
    remainingBudgetTokens: budgetTokens - codexCost.budgetedTokens,
    effectiveBudgetUsedRatio: effectiveBudgetTokens ? codexCost.budgetedTokens / effectiveBudgetTokens : null,
    remainingEffectiveBudgetTokens: effectiveBudgetTokens ? effectiveBudgetTokens - codexCost.budgetedTokens : null,
  };
};

const similarity = (a, b) => {
  const description = jaccard(wordSet(a.description), wordSet(b.description));
  const body = a.bodyHash === b.bodyHash ? 1 : jaccard(wordSet(a.bodyKey), wordSet(b.bodyKey));
  return {
    description,
    body,
    overall: body * 0.8 + description * 0.2,
  };
};

const deletePriority = (skill) => {
  if (skill.path.includes("/.codex/skills/.system/")) {
    return 0;
  }
  if (skill.scope === "codex") {
    return 1;
  }
  if (skill.scope === "codex-plugin") {
    return 2;
  }
  if (skill.scope === "repo") {
    return 3;
  }
  return 4;
};

const preferredKeepSkill = (list) =>
  [...list].sort((a, b) => deletePriority(a) - deletePriority(b) || a.path.length - b.path.length)[0];

const shortAction = (source) => {
  if (/\btriage|review\b/u.test(source)) {
    return "triage, review, proof";
  }
  if (/\bdebug|diagnos|inspect\b/u.test(source)) {
    return "debug, inspect, fix";
  }
  if (/\bsearch|sync|archive\b/u.test(source)) {
    return "search, sync, summarize";
  }
  if (/\bdeploy|release|publish|ship\b/u.test(source)) {
    return "deploy, release, verify";
  }
  if (/\bcreate|scaffold|build\b/u.test(source)) {
    return "create, build, validate";
  }
  return "audit, clean, verify";
};

const suggestDescription = (skill) => {
  const source = normalizeWords(`${skill.baseName} ${skill.description}`);
  const cues = [];
  const add = (label, pattern) => {
    if (pattern.test(source) && !cues.includes(label)) {
      cues.push(label);
    }
  };
  add("Codex", /\bcodex|agent\b/u);
  add("OpenClaw", /\bopenclaw|claw|clawd\b/u);
  add("GitHub", /\b(github|issue|pr|ci)\b|pull request/u);
  add("Gmail", /\bgmail|email\b/u);
  add("Google", /\b(google|drive|calendar|docs|sheets|slides)\b/u);
  add("debug", /\b(debug|trace|inspect|profile|diagnos)\b/u);
  add("deploy", /\b(deploy|ops|server|ssh|vm)\b/u);
  add("docs", /\b(doc|docs|markdown|write|review)\b/u);
  const verbs = cues.length ? cues.slice(0, 5).join(", ") : skill.baseName.replace(/-/gu, " ");
  return `${verbs}: ${shortAction(source)}.`;
};

const isUserManagedSkill = (skill) =>
  skill.scope === "repo" ||
  skill.scope === "extra" ||
  (skill.scope === "codex" && !skill.path.includes(`${path.sep}.codex${path.sep}skills${path.sep}.system${path.sep}`));

/**
 * @param {SkillAuditReportInput} input
 * @returns {string}
 */
export const buildSkillAuditReport = ({
  skills,
  usage,
  logFiles,
  options,
  repoRoot = "",
  generatedAt = new Date().toISOString(),
  cardsCreated = 0,
}) => {
  const considered = skills.filter((skill) => skill.enabled || options.includeAll);
  const roots = groupBy(skills, (skill) => skill.root);
  const byBaseName = [...groupBy(considered, (skill) => skill.baseName.toLowerCase()).entries()]
    .filter(([, list]) => list.length > 1);
  const byBodyHash = [...groupBy(considered, (skill) => skill.bodyHash).entries()]
    .filter(([hash, list]) => hash !== EMPTY_HASH && list.length > 1);
  const longDescriptions = considered
    .filter((skill) => skill.descChars >= 110 || skill.lineChars >= 180)
    .sort((a, b) => b.descChars - a.descChars || a.name.localeCompare(b.name))
    .slice(0, 30);
  const totalLineChars = considered.reduce((sum, skill) => sum + skill.lineChars, 0);
  const totalDescChars = considered.reduce((sum, skill) => sum + skill.descChars, 0);
  const budget = calculateBudget({ skills: considered, options });

  const lines = [
    "# Skill Cleaner Report",
    "",
    `generated: ${generatedAt}`,
    `months: ${options.months}`,
    `log_mode: ${options.includeLogs ? "explicit-log-scan" : "no-logs-default"}`,
    `skills: ${skills.length} discovered, ${considered.length} considered`,
    `description_chars: ${totalDescChars}`,
    `rendered_line_chars: ${totalLineChars}`,
    `log_files_scanned: ${logFiles.length}`,
    "",
    "## Safety Policy",
    "",
    "- This report is advisory only.",
    "- No skills, plugin config, session logs, or Codex settings were modified.",
    "- Unused detection is heuristic and requires explicit `--include-logs`.",
    "- Verify every delete/disable decision manually before changing personal skill roots.",
    "",
  ];

  if (repoRoot) {
    const trust = buildTrustCardSummary({ repoRoot, skills: considered });
    lines.push(
      "## Trust Cards",
      "",
      `cards: ${trust.cards.length}`,
      `skill_targets: ${trust.skillTargets.length}`,
      `covered_skill_targets: ${trust.coveredSkillTargets.length}`,
      `missing_skill_targets: ${trust.missingSkillTargets.length}`,
      ...(options.writeCards ? [`generated_cards_created: ${cardsCreated}`] : []),
      `high_attention_targets: ${trust.highAttentionTargets.length}`,
      `covered_high_attention_targets: ${trust.coveredHighAttentionTargets.length}`,
      `missing_high_attention_targets: ${trust.missingHighAttentionTargets.length}`,
      "",
    );
    if (trust.cards.length === 0) {
      lines.push("- cards: none");
    } else {
      for (const card of trust.cards) {
        lines.push(
          `- ${card.name}: status=${card.status}; risk=${card.risk}; target=${card.targetPath || card.skillId || "missing-target"}; card=${card.relativePath}`,
        );
      }
    }
    lines.push("", "## Missing Skill Trust Cards", "");
    if (trust.missingSkillTargets.length === 0) {
      lines.push("- none");
    } else {
      for (const target of trust.missingSkillTargets) {
        lines.push(`- ${target.name}: ${target.reason}; ${target.relativePath}`);
      }
    }
    lines.push("", "## Missing High-Attention Trust Cards", "");
    if (trust.missingHighAttentionTargets.length === 0) {
      lines.push("- none");
    } else {
      for (const target of trust.missingHighAttentionTargets) {
        lines.push(`- ${target.name}: ${target.reason}; ${target.relativePath}`);
      }
    }
    lines.push("");
  }

  lines.push(
    "## Skill Budget",
    "",
    `model: ${budget.model}`,
    `context_tokens: ${formatNumber(budget.contextTokens)}`,
    `context_source: ${budget.contextSource}`,
    `${budget.budgetPercent}%_budget_tokens: ${formatNumber(budget.budgetTokens)}`,
    `codex_cost_rule: ceil(utf8_bytes / ${options.charsPerToken})`,
    `unbudgeted_full_tokens: ${formatNumber(budget.unbudgetedFullTokens)}`,
    `minimum_no_description_tokens: ${formatNumber(budget.minimumTokens)}`,
    `budgeted_tokens_used: ${formatNumber(budget.budgetedTokens)}`,
    `used_of_${budget.budgetPercent}%_budget: ${formatOnePct(budget.usedOfBudget)}`,
    `unbudgeted_used_of_${budget.budgetPercent}%_budget: ${formatOnePct(budget.unbudgetedUsedOfBudget)}`,
    `used_of_context: ${formatOnePct(budget.usedOfContext)}`,
    `remaining_${budget.budgetPercent}%_budget_tokens: ${formatNumber(budget.remainingBudgetTokens)}`,
    `included_skills_after_budget: ${budget.includedSkills}`,
    `omitted_skills_after_budget: ${budget.omittedSkills}`,
    `truncated_description_chars: ${formatNumber(budget.truncatedDescriptionChars)}`,
    `truncated_description_count: ${budget.truncatedDescriptionCount}`,
  );

  if (budget.effectiveContextTokens && budget.effectiveBudgetTokens) {
    lines.push(
      `effective_context_tokens: ${formatNumber(budget.effectiveContextTokens)} (${budget.effectivePercent}%)`,
      `effective_${budget.budgetPercent}%_budget_tokens: ${formatNumber(budget.effectiveBudgetTokens)}`,
      `used_of_effective_${budget.budgetPercent}%_budget: ${formatOnePct(budget.effectiveBudgetUsedRatio ?? 0)}`,
      `remaining_effective_${budget.budgetPercent}%_budget_tokens: ${formatNumber(budget.remainingEffectiveBudgetTokens ?? 0)}`,
    );
  }

  lines.push("", "## Skill Inventory", "");
  if (considered.length === 0) {
    lines.push("- none");
  } else {
    for (const skill of considered) {
      lines.push(
        `- ${skill.name}: ${skill.scope}; enabled=${skill.enabled ? "yes" : "no"}; description_chars=${skill.descChars}; rendered_line_tokens=${fullLineTokenCost(skill)}; ${skill.path}`,
      );
    }
  }

  lines.push("", "## Description Candidates", "");
  if (longDescriptions.length === 0) {
    lines.push("- none");
  } else {
    for (const skill of longDescriptions) {
      lines.push(`- ${skill.name}`);
      lines.push(`  path: ${skill.path}`);
      lines.push(`  chars: description=${skill.descChars}, rendered_line=${skill.lineChars}`);
      lines.push(`  current: ${skill.description}`);
      lines.push(`  suggested: ${suggestDescription(skill)}`);
    }
  }

  lines.push("", "## Duplicates By Name", "");
  if (byBaseName.length === 0) {
    lines.push("- none");
  } else {
    for (const [name, list] of byBaseName.slice(0, 50)) {
      const keep = preferredKeepSkill(list);
      lines.push(`- ${name}`);
      lines.push(`  keep-default: ${keep.scope}: ${keep.path}`);
      for (const skill of list) {
        const score = skill.realPath === keep.realPath ? { body: 1, description: 1 } : similarity(keep, skill);
        lines.push(
          `  - ${skill.scope}: ${skill.path} (body=${formatPct(score.body)}, description=${formatPct(score.description)})`,
        );
      }
    }
  }

  lines.push("", "## Duplicate Manual Review Candidates", "");
  const duplicateReviewLines = [];
  for (const [name, list] of byBaseName.slice(0, 80)) {
    const keep = preferredKeepSkill(list);
    const candidates = list
      .filter((skill) => skill.realPath !== keep.realPath)
      .map((skill) => ({ skill, score: similarity(keep, skill) }))
      .filter(({ score }) => score.body >= 0.95 || (score.body >= 0.85 && score.description >= 0.85));
    if (candidates.length === 0) {
      continue;
    }
    duplicateReviewLines.push(`- ${name}`);
    duplicateReviewLines.push(`  keep: ${keep.scope}: ${keep.path}`);
    for (const { skill, score } of candidates) {
      duplicateReviewLines.push(
        `  review: ${skill.scope}: ${skill.path} (similarity body=${formatPct(score.body)}, description=${formatPct(score.description)})`,
      );
    }
  }
  lines.push(...(duplicateReviewLines.length ? duplicateReviewLines : ["- none"]));

  lines.push("", "## Duplicates By Body Hash", "");
  if (byBodyHash.length === 0) {
    lines.push("- none");
  } else {
    for (const [, list] of byBodyHash.slice(0, 30)) {
      lines.push(`- ${list.map((skill) => skill.name).join(", ")}`);
      for (const skill of list) {
        lines.push(`  - ${skill.scope}: ${skill.path}`);
      }
    }
  }

  lines.push("", "## Unused Candidates", "");
  if (!options.includeLogs) {
    lines.push("- skipped because log scanning is disabled by default; rerun with `--include-logs` for heuristic usage evidence");
  } else {
    const unused = considered
      .filter(isUserManagedSkill)
      .filter((skill) => {
        const item = usage.get(skill.name);
        return !item || item.dollar + item.fileRead + item.text === 0;
      })
      .sort((a, b) => a.scope.localeCompare(b.scope) || a.name.localeCompare(b.name))
      .slice(0, 80);
    if (unused.length === 0) {
      lines.push("- none");
    } else {
      for (const skill of unused) {
        const item = usage.get(skill.name) ?? { dollar: 0, fileRead: 0, text: 0 };
        lines.push(`- ${skill.name}: ${skill.scope}; usage=$${item.dollar}, reads=${item.fileRead}, text=${item.text}; ${skill.path}`);
      }
    }
  }

  lines.push("", "## Root Summary", "");
  for (const [root, list] of [...roots.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const disabled = list.filter((skill) => !skill.enabled).length;
    lines.push(`- ${root}: ${list.length} skills${disabled ? `, ${disabled} disabled` : ""}`);
  }

  return `${lines.join("\n").trimEnd()}\n`;
};

/**
 * @param {RunSkillAuditInput} [input]
 * @returns {{ reportPath: string, skills: Skill[], logFiles: string[], report: string, cardsCreated: { skillName: string, path: string, relativePath: string }[], health?: SkillHealth }}
 */
export const runSkillAudit = ({
  homeDir = os.homedir(),
  repoRoot = process.cwd(),
  generatedAt = new Date().toISOString(),
  ...rawOptions
} = {}) => {
  const options = {
    ...parseArgs([]),
    ...rawOptions,
    homeDir,
  };
  const skills = discoverSkills({
    homeDir,
    repoRoot,
    extraRoots: options.extraRoots ?? [],
  });
  const considered = skills.filter((skill) => skill.enabled || options.includeAll);
  const cardsCreated = options.writeCards
    ? writeMissingSkillCards({
        repoRoot,
        skills: considered,
        generatedAt,
      })
    : [];
  const logFiles = recentLogFiles({
    homeDir,
    months: options.months,
    includeLogs: options.includeLogs,
    deepLogs: options.deepLogs,
  });
  const usage = scanUsage({
    skills,
    logFiles,
    maxLogBytes: Number(options.maxLogMb || 300) * 1024 * 1024,
  });
  const report = buildSkillAuditReport({
    skills,
    usage,
    logFiles,
    options,
    repoRoot,
    generatedAt,
    cardsCreated: cardsCreated.length,
  });
  const defaultOut = `.agent-optimization/reports/skill-cleaner-${generatedAt.slice(0, 10)}.md`;
  const reportPath = path.resolve(repoRoot, options.out || defaultOut);
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, report, "utf8");
  const health = options.health
    ? buildSkillHealth({
        repoRoot,
        skills: considered,
        reportPath,
        cardsCreated: cardsCreated.length,
        generatedAt,
        statePath: options.state,
      })
    : undefined;
  return {
    reportPath,
    skills,
    logFiles,
    report,
    cardsCreated,
    ...(health ? { health } : {}),
  };
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/skill-cleaner.mjs [--out .agent-optimization/reports/skill-cleaner-YYYY-MM-DD.md]");
  console.log("  node scripts/skill-cleaner.mjs --include-logs --months 3");
  console.log("  node scripts/skill-cleaner.mjs --deep-logs --months 6 --max-log-mb 800");
  console.log("  node scripts/skill-cleaner.mjs --write-cards");
  console.log("  node scripts/skill-cleaner.mjs --write-cards --health --state .agent-optimization/state/skill-health-state.json");
  console.log("  node scripts/skill-cleaner.mjs --root ~/extra/skills --context-tokens 272000");
};

const runCli = () => {
  const rawArgs = process.argv.slice(2);
  if (rawArgs.includes("--help") || rawArgs.includes("-h")) {
    printUsage();
    return;
  }
  const options = parseArgs(rawArgs);
  const result = runSkillAudit({
    ...options,
    repoRoot: process.cwd(),
    homeDir: os.homedir(),
  });
  if (options.json) {
    console.log(JSON.stringify({
      reportPath: result.reportPath,
      skills: result.skills,
      logFiles: result.logFiles,
      cardsCreated: result.cardsCreated,
      health: result.health,
    }, null, 2));
    return;
  }
  if (options.health && result.health) {
    if (!options.onlyChanged || result.health.inventoryChanged || result.health.cardsCreated > 0 || result.health.missingSkillTargets > 0) {
      console.log(renderHealthLines(result.health).join("\n"));
    } else {
      console.log(`Skill health unchanged: ${result.health.skills} skills, coverage ${result.health.coveredSkillTargets}/${result.health.skillTargets}`);
    }
    return;
  }
  console.log(`Skill audit report written: ${path.relative(process.cwd(), result.reportPath)}`);
  console.log(`Skills discovered: ${result.skills.length}`);
  if (options.writeCards) {
    console.log(`Generated cards created: ${result.cardsCreated.length}`);
  }
  console.log(`Log files scanned: ${result.logFiles.length}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    console.error(`[skill-cleaner] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
