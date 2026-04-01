#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import {
  COMMIT_MESSAGE_PREFIX,
  encodeBranchName,
  inferCommitDescription,
  nextCommitVersionFromLogLine,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";

const QA_LOG_PATH = "Docs/qa-implementation-log.md";
const TRIZ_LOG_PATH = "Docs/triz-usage-log.md";
const CODEX_MEMORY_PATH = "CODEX_MEMORY.md";

export const OPERATIONAL_ARTIFACTS_VERSION = 1;
export const OPERATIONAL_SYNC_STATUS = {
  NONE: "none",
  CAPTURED: "captured",
  SYNCED: "synced",
};

export const OPERATIONAL_ARTIFACT_FILES = {
  qaLog: "qa-log.md",
  trizLog: "triz.md",
  memoryLearned: "memory-learned.md",
  memoryNotes: "memory-notes.md",
};

export const SHARED_OPERATIONAL_DOC_PATHS = [
  QA_LOG_PATH,
  TRIZ_LOG_PATH,
  CODEX_MEMORY_PATH,
];

const CAPTURABLE_CODEX_MEMORY_SECTIONS = ["Learned Rules", "Project Notes"];
const ENTRY_START_PATTERN = /^- \d{4}-\d{2}-\d{2}\b/;

const normalizeMultilineText = (value) => {
  return String(value ?? "")
    .replaceAll("\r\n", "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
};

const normalizeLineEndings = (value) => String(value ?? "").replaceAll("\r\n", "\n");

const runGit = (repoRoot, args, options = {}) => {
  const result = spawnSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    throw new Error(`git ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (!options.allowFailure && result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed (${result.status}): ${result.stderr.trim()}`);
  }
  return result;
};

const readFileAtRef = (repoRoot, ref, filePath) => {
  const result = runGit(repoRoot, ["show", `${ref}:${filePath}`], {
    allowFailure: true,
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout;
};

const splitTopLevelSections = (content) => {
  const normalized = normalizeLineEndings(content);
  const lines = normalized.split("\n");
  const preambleLines = [];
  const sections = [];
  let currentSectionLines = [];

  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (currentSectionLines.length > 0) {
        const raw = currentSectionLines.join("\n").trim();
        if (raw.length > 0) {
          sections.push({
            heading: raw.split("\n")[0].replace(/^##\s+/, "").trim(),
            raw,
          });
        }
      }
      currentSectionLines = [line];
      continue;
    }

    if (currentSectionLines.length > 0) {
      currentSectionLines.push(line);
      continue;
    }

    preambleLines.push(line);
  }

  if (currentSectionLines.length > 0) {
    const raw = currentSectionLines.join("\n").trim();
    if (raw.length > 0) {
      sections.push({
        heading: raw.split("\n")[0].replace(/^##\s+/, "").trim(),
        raw,
      });
    }
  }

  return {
    preamble: preambleLines.join("\n").trim(),
    sections,
  };
};

const buildTopLevelSectionsDocument = ({ preamble, sections }) => {
  const parts = [];
  const trimmedPreamble = String(preamble ?? "").trim();
  if (trimmedPreamble.length > 0) {
    parts.push(trimmedPreamble);
  }
  const normalizedSections = Array.isArray(sections)
    ? sections.map((section) => String(section ?? "").trim()).filter((section) => section.length > 0)
    : [];
  if (normalizedSections.length > 0) {
    parts.push(...normalizedSections);
  }
  return parts.length > 0 ? `${parts.join("\n\n").trimEnd()}\n` : "";
};

const findTopLevelSection = (parts, heading) => {
  return parts.sections.find((section) => section.heading === heading) ?? null;
};

const splitMemorySectionEntries = (sectionRaw) => {
  const normalized = normalizeLineEndings(sectionRaw).trim();
  if (normalized.length === 0) {
    return {
      headingLine: "",
      preamble: "",
      entries: [],
    };
  }

  const lines = normalized.split("\n");
  const [headingLine, ...bodyLines] = lines;
  const preambleLines = [];
  const entries = [];
  let currentEntryLines = [];

  for (const line of bodyLines) {
    if (ENTRY_START_PATTERN.test(line)) {
      if (currentEntryLines.length > 0) {
        entries.push(normalizeLineEndings(currentEntryLines.join("\n")).trim());
      }
      currentEntryLines = [line];
      continue;
    }

    if (currentEntryLines.length > 0) {
      currentEntryLines.push(line);
      continue;
    }

    preambleLines.push(line);
  }

  if (currentEntryLines.length > 0) {
    entries.push(normalizeLineEndings(currentEntryLines.join("\n")).trim());
  }

  return {
    headingLine,
    preamble: preambleLines.join("\n").trimEnd(),
    entries: entries.filter((entry) => entry.length > 0),
  };
};

const parseMemoryArtifactEntries = (content) => {
  const normalized = normalizeLineEndings(content).trim();
  if (normalized.length === 0) {
    return [];
  }

  const lines = normalized.split("\n");
  const entries = [];
  let currentEntryLines = [];

  for (const line of lines) {
    if (ENTRY_START_PATTERN.test(line)) {
      if (currentEntryLines.length > 0) {
        entries.push(currentEntryLines.join("\n").trim());
      }
      currentEntryLines = [line];
      continue;
    }

    if (currentEntryLines.length > 0) {
      currentEntryLines.push(line);
      continue;
    }
  }

  if (currentEntryLines.length > 0) {
    entries.push(currentEntryLines.join("\n").trim());
  }

  return entries.filter((entry) => entry.length > 0);
};

const buildMemorySection = ({ headingLine, preamble, entries }) => {
  const parts = [String(headingLine ?? "").trim()];
  const trimmedPreamble = String(preamble ?? "").trimEnd();
  if (trimmedPreamble.length > 0) {
    parts.push(trimmedPreamble);
  }
  if (Array.isArray(entries) && entries.length > 0) {
    parts.push(entries.join("\n\n"));
  }
  return `${parts.filter((part) => part.length > 0).join("\n\n").trimEnd()}\n`;
};

const hashContent = (content) => {
  return crypto.createHash("sha1").update(String(content ?? ""), "utf8").digest("hex");
};

const getLatestCommitVersion = (repoRoot) => {
  const latest = runGit(
    repoRoot,
    ["log", "--oneline", "--grep", "^\\(Ver\\.\\|MVP\\) [0-9]\\+\\.[0-9]\\+", "-n", "1"],
    { allowFailure: true },
  );
  const line = latest.status === 0 ? latest.stdout.trim() : "";
  return nextCommitVersionFromLogLine(line);
};

const getChangedFiles = (repoRoot) => {
  return runGit(repoRoot, ["status", "--porcelain"])
    .stdout
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length >= 4)
    .map((line) => line.slice(3).trim())
    .filter((line) => line.length > 0);
};

const resolveGitCommonDir = (repoRoot) => {
  const raw = runGit(repoRoot, ["rev-parse", "--git-common-dir"]).stdout.trim();
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
};

const resolveStatePath = (commonDir, branch) => {
  return path.join(commonDir, "codex-task-pipeline", "tasks", `${encodeBranchName(branch)}.json`);
};

const loadState = (statePath) => {
  if (!fs.existsSync(statePath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(statePath, "utf8"));
};

const saveState = (statePath, state) => {
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
};

const restorePathToRef = (repoRoot, ref, filePath) => {
  const restore = runGit(repoRoot, ["restore", "--source", ref, "--staged", "--worktree", "--", filePath], {
    allowFailure: true,
    stdio: "inherit",
  });
  if (restore.status === 0) {
    return;
  }

  const checkout = runGit(repoRoot, ["checkout", ref, "--", filePath], {
    allowFailure: true,
    stdio: "inherit",
  });
  if (checkout.status !== 0) {
    throw new Error(`Не удалось восстановить ${filePath} из ${ref}.`);
  }
};

const captureTopLevelDocArtifacts = ({ baseContent, currentContent, fileLabel }) => {
  const issues = [];
  const baseParts = splitTopLevelSections(baseContent);
  const currentParts = splitTopLevelSections(currentContent);

  if (normalizeMultilineText(baseParts.preamble) !== normalizeMultilineText(currentParts.preamble)) {
    issues.push(`${fileLabel}: изменен preamble/заголовок, capture разрешен только для append-only sections.`);
  }

  const currentSectionSet = new Set(currentParts.sections.map((section) => normalizeMultilineText(section.raw)));
  const missingBaseSections = baseParts.sections.filter(
    (section) => !currentSectionSet.has(normalizeMultilineText(section.raw)),
  );
  if (missingBaseSections.length > 0) {
    issues.push(
      `${fileLabel}: изменены или удалены существующие sections (${missingBaseSections.map((section) => section.heading).join(", ")}).`,
    );
  }

  const baseSectionSet = new Set(baseParts.sections.map((section) => normalizeMultilineText(section.raw)));
  const newSections = currentParts.sections
    .filter((section) => !baseSectionSet.has(normalizeMultilineText(section.raw)))
    .map((section) => section.raw);

  return {
    issues,
    artifactContent: newSections.length > 0 ? `${newSections.join("\n\n").trimEnd()}\n` : "",
  };
};

const captureCodexMemoryArtifacts = ({ baseContent, currentContent }) => {
  const issues = [];
  const baseParts = splitTopLevelSections(baseContent);
  const currentParts = splitTopLevelSections(currentContent);

  if (normalizeMultilineText(baseParts.preamble) !== normalizeMultilineText(currentParts.preamble)) {
    issues.push("CODEX_MEMORY.md: изменен preamble/заголовок файла; auto-capture разрешен только для Learned Rules / Project Notes.");
  }

  const baseHeadings = baseParts.sections.map((section) => section.heading);
  const currentHeadings = currentParts.sections.map((section) => section.heading);
  if (baseHeadings.join("|") !== currentHeadings.join("|")) {
    issues.push("CODEX_MEMORY.md: изменена структура top-level sections; capture остановлен.");
  }

  const artifacts = {
    [OPERATIONAL_ARTIFACT_FILES.memoryLearned]: "",
    [OPERATIONAL_ARTIFACT_FILES.memoryNotes]: "",
  };

  for (const section of baseParts.sections) {
    const currentSection = findTopLevelSection(currentParts, section.heading);
    if (!currentSection) {
      issues.push(`CODEX_MEMORY.md: отсутствует секция ${section.heading}.`);
      continue;
    }

    if (!CAPTURABLE_CODEX_MEMORY_SECTIONS.includes(section.heading)) {
      if (normalizeMultilineText(section.raw) !== normalizeMultilineText(currentSection.raw)) {
        issues.push(`CODEX_MEMORY.md: секция ${section.heading} изменена вне разрешенного auto-sync.`);
      }
      continue;
    }

    const baseSection = splitMemorySectionEntries(section.raw);
    const currentMemorySection = splitMemorySectionEntries(currentSection.raw);

    if (normalizeMultilineText(baseSection.preamble) !== normalizeMultilineText(currentMemorySection.preamble)) {
      issues.push(`CODEX_MEMORY.md: секция ${section.heading} изменила template/preamble; auto-capture остановлен.`);
      continue;
    }

    const currentEntriesSet = new Set(currentMemorySection.entries.map((entry) => normalizeMultilineText(entry)));
    const missingBaseEntries = baseSection.entries.filter(
      (entry) => !currentEntriesSet.has(normalizeMultilineText(entry)),
    );
    if (missingBaseEntries.length > 0) {
      issues.push(`CODEX_MEMORY.md: секция ${section.heading} содержит измененные существующие entries.`);
      continue;
    }

    const baseEntrySet = new Set(baseSection.entries.map((entry) => normalizeMultilineText(entry)));
    const newEntries = currentMemorySection.entries.filter(
      (entry) => !baseEntrySet.has(normalizeMultilineText(entry)),
    );

    const artifactFile = section.heading === "Learned Rules"
      ? OPERATIONAL_ARTIFACT_FILES.memoryLearned
      : OPERATIONAL_ARTIFACT_FILES.memoryNotes;
    artifacts[artifactFile] = newEntries.length > 0 ? `${newEntries.join("\n\n").trimEnd()}\n` : "";
  }

  return {
    issues,
    artifacts,
  };
};

const mergeTopLevelArtifactSections = ({ currentContent, artifactContent }) => {
  const currentParts = splitTopLevelSections(currentContent);
  const incomingParts = splitTopLevelSections(artifactContent);
  const mergedSections = [];
  const seen = new Set();

  for (const section of [...incomingParts.sections, ...currentParts.sections]) {
    const normalized = normalizeMultilineText(section.raw);
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    mergedSections.push(section.raw);
  }

  return buildTopLevelSectionsDocument({
    preamble: currentParts.preamble || incomingParts.preamble,
    sections: mergedSections,
  });
};

const mergeCodexMemoryArtifacts = ({ currentContent, learnedContent, notesContent }) => {
  const parts = splitTopLevelSections(currentContent);
  const sections = [];

  for (const section of parts.sections) {
    if (!CAPTURABLE_CODEX_MEMORY_SECTIONS.includes(section.heading)) {
      sections.push(section.raw);
      continue;
    }

    const parsed = splitMemorySectionEntries(section.raw);
    const existingEntries = parsed.entries;
    const incomingEntries = section.heading === "Learned Rules"
      ? parseMemoryArtifactEntries(learnedContent)
      : parseMemoryArtifactEntries(notesContent);
    const mergedEntries = [];
    const seen = new Set();

    for (const entry of [...incomingEntries, ...existingEntries]) {
      const normalized = normalizeMultilineText(entry);
      if (!normalized || seen.has(normalized)) {
        continue;
      }
      seen.add(normalized);
      mergedEntries.push(entry);
    }

    sections.push(buildMemorySection({
      headingLine: parsed.headingLine,
      preamble: parsed.preamble,
      entries: mergedEntries,
    }).trim());
  }

  return buildTopLevelSectionsDocument({
    preamble: parts.preamble,
    sections,
  });
};

const writeArtifactFile = (artifactPath, content) => {
  if (typeof content !== "string" || content.trim().length === 0) {
    fs.rmSync(artifactPath, { force: true });
    return null;
  }
  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  fs.writeFileSync(artifactPath, content, "utf8");
  return hashContent(content);
};

const readArtifactFile = (artifactPath) => {
  if (!fs.existsSync(artifactPath)) {
    return "";
  }
  return fs.readFileSync(artifactPath, "utf8");
};

/**
 * @param {string} commonDir
 * @param {string} taskId
 * @returns {string}
 */
export const resolveOperationalArtifactsDir = (commonDir, taskId) => {
  return path.join(commonDir, "codex-task-pipeline", "artifacts", taskId);
};

/**
 * @param {string} commonDir
 * @param {string} taskId
 * @returns {{ dir: string; qaLog: string; trizLog: string; memoryLearned: string; memoryNotes: string }}
 */
export const resolveOperationalArtifactPaths = (commonDir, taskId) => {
  const dir = resolveOperationalArtifactsDir(commonDir, taskId);
  return {
    dir,
    qaLog: path.join(dir, OPERATIONAL_ARTIFACT_FILES.qaLog),
    trizLog: path.join(dir, OPERATIONAL_ARTIFACT_FILES.trizLog),
    memoryLearned: path.join(dir, OPERATIONAL_ARTIFACT_FILES.memoryLearned),
    memoryNotes: path.join(dir, OPERATIONAL_ARTIFACT_FILES.memoryNotes),
  };
};

/**
 * @param {Record<string, any>} state
 * @returns {Record<string, any>}
 */
export const ensureOperationalDocsStateDefaults = (state) => {
  const next = state;
  if (!Object.hasOwn(next, "operationalArtifactsVersion")) {
    next.operationalArtifactsVersion = OPERATIONAL_ARTIFACTS_VERSION;
  }
  if (!Object.hasOwn(next, "operationalSyncStatus")) {
    next.operationalSyncStatus = OPERATIONAL_SYNC_STATUS.NONE;
  }
  if (!Object.hasOwn(next, "operationalSyncedAt")) {
    next.operationalSyncedAt = null;
  }
  if (!Object.hasOwn(next, "operationalArtifactHashes") || typeof next.operationalArtifactHashes !== "object" || next.operationalArtifactHashes === null) {
    next.operationalArtifactHashes = {};
  }
  return next;
};

/**
 * @param {Record<string, any> | null | undefined} state
 * @returns {boolean}
 */
export const hasPendingOperationalArtifacts = (state) => {
  const hashes = state?.operationalArtifactHashes;
  return state?.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.CAPTURED
    && hashes
    && typeof hashes === "object"
    && Object.keys(hashes).length > 0;
};

/**
 * @param {{ repoRoot: string; commonDir: string; state: Record<string, any>; statePath?: string | null }} params
 * @returns {{ artifactHashes: Record<string, string>; normalizedFiles: string[]; hasArtifacts: boolean }}
 */
export const captureOperationalDocs = ({ repoRoot, commonDir, state, statePath = null }) => {
  ensureOperationalDocsStateDefaults(state);

  const baselineRef = state.startedSha || state.baseRef || "HEAD";
  const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);
  const issues = [];

  const qaBase = readFileAtRef(repoRoot, baselineRef, QA_LOG_PATH);
  const qaCurrentPath = path.join(repoRoot, QA_LOG_PATH);
  const qaCurrent = fs.existsSync(qaCurrentPath) ? fs.readFileSync(qaCurrentPath, "utf8") : null;
  if (typeof qaBase !== "string" || typeof qaCurrent !== "string") {
    throw new Error(`Не удалось прочитать ${QA_LOG_PATH} из ${baselineRef} или рабочего дерева.`);
  }
  const qaCapture = captureTopLevelDocArtifacts({
    baseContent: qaBase,
    currentContent: qaCurrent,
    fileLabel: QA_LOG_PATH,
  });
  issues.push(...qaCapture.issues);

  const trizBase = readFileAtRef(repoRoot, baselineRef, TRIZ_LOG_PATH);
  const trizCurrentPath = path.join(repoRoot, TRIZ_LOG_PATH);
  const trizCurrent = fs.existsSync(trizCurrentPath) ? fs.readFileSync(trizCurrentPath, "utf8") : null;
  if (typeof trizBase !== "string" || typeof trizCurrent !== "string") {
    throw new Error(`Не удалось прочитать ${TRIZ_LOG_PATH} из ${baselineRef} или рабочего дерева.`);
  }
  const trizCapture = captureTopLevelDocArtifacts({
    baseContent: trizBase,
    currentContent: trizCurrent,
    fileLabel: TRIZ_LOG_PATH,
  });
  issues.push(...trizCapture.issues);

  const memoryBase = readFileAtRef(repoRoot, baselineRef, CODEX_MEMORY_PATH);
  const memoryCurrentPath = path.join(repoRoot, CODEX_MEMORY_PATH);
  const memoryCurrent = fs.existsSync(memoryCurrentPath) ? fs.readFileSync(memoryCurrentPath, "utf8") : null;
  if (typeof memoryBase !== "string" || typeof memoryCurrent !== "string") {
    throw new Error(`Не удалось прочитать ${CODEX_MEMORY_PATH} из ${baselineRef} или рабочего дерева.`);
  }
  const memoryCapture = captureCodexMemoryArtifacts({
    baseContent: memoryBase,
    currentContent: memoryCurrent,
  });
  issues.push(...memoryCapture.issues);

  if (issues.length > 0) {
    throw new Error(`Operational docs capture blocked:\n- ${issues.join("\n- ")}`);
  }

  const artifactHashes = {};
  const qaHash = writeArtifactFile(artifactPaths.qaLog, qaCapture.artifactContent);
  if (qaHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.qaLog] = qaHash;
  }
  const trizHash = writeArtifactFile(artifactPaths.trizLog, trizCapture.artifactContent);
  if (trizHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.trizLog] = trizHash;
  }
  const learnedHash = writeArtifactFile(
    artifactPaths.memoryLearned,
    memoryCapture.artifacts[OPERATIONAL_ARTIFACT_FILES.memoryLearned],
  );
  if (learnedHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.memoryLearned] = learnedHash;
  }
  const notesHash = writeArtifactFile(
    artifactPaths.memoryNotes,
    memoryCapture.artifacts[OPERATIONAL_ARTIFACT_FILES.memoryNotes],
  );
  if (notesHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.memoryNotes] = notesHash;
  }

  const normalizedFiles = [];
  for (const filePath of SHARED_OPERATIONAL_DOC_PATHS) {
    const baseContent = readFileAtRef(repoRoot, baselineRef, filePath);
    const absolutePath = path.join(repoRoot, filePath);
    const currentContent = fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, "utf8") : null;
    if (typeof baseContent !== "string" || typeof currentContent !== "string") {
      continue;
    }
    if (normalizeLineEndings(baseContent) === normalizeLineEndings(currentContent)) {
      continue;
    }
    restorePathToRef(repoRoot, baselineRef, filePath);
    normalizedFiles.push(filePath);
  }

  state.operationalArtifactsVersion = OPERATIONAL_ARTIFACTS_VERSION;
  state.operationalArtifactHashes = artifactHashes;
  state.operationalSyncStatus = Object.keys(artifactHashes).length > 0
    ? OPERATIONAL_SYNC_STATUS.CAPTURED
    : OPERATIONAL_SYNC_STATUS.NONE;
  state.operationalSyncedAt = null;
  if (statePath) {
    saveState(statePath, state);
  }

  return {
    artifactHashes,
    normalizedFiles,
    hasArtifacts: Object.keys(artifactHashes).length > 0,
  };
};

/**
 * @param {{ repoRoot: string; commonDir: string; state: Record<string, any>; statePath?: string | null }} params
 * @returns {{ changedFiles: string[]; synced: boolean }}
 */
export const syncOperationalDocs = ({ repoRoot, commonDir, state, statePath = null }) => {
  ensureOperationalDocsStateDefaults(state);
  if (state.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.SYNCED) {
    return {
      changedFiles: [],
      synced: false,
    };
  }

  const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);
  const qaArtifact = readArtifactFile(artifactPaths.qaLog);
  const trizArtifact = readArtifactFile(artifactPaths.trizLog);
  const learnedArtifact = readArtifactFile(artifactPaths.memoryLearned);
  const notesArtifact = readArtifactFile(artifactPaths.memoryNotes);

  if (
    normalizeMultilineText(qaArtifact).length === 0
    && normalizeMultilineText(trizArtifact).length === 0
    && normalizeMultilineText(learnedArtifact).length === 0
    && normalizeMultilineText(notesArtifact).length === 0
  ) {
    state.operationalArtifactHashes = {};
    state.operationalSyncStatus = OPERATIONAL_SYNC_STATUS.NONE;
    state.operationalSyncedAt = null;
    if (statePath) {
      saveState(statePath, state);
    }
    return {
      changedFiles: [],
      synced: false,
    };
  }

  const changedFiles = [];

  if (normalizeMultilineText(qaArtifact).length > 0) {
    const absolutePath = path.join(repoRoot, QA_LOG_PATH);
    const currentContent = fs.readFileSync(absolutePath, "utf8");
    const nextContent = mergeTopLevelArtifactSections({
      currentContent,
      artifactContent: qaArtifact,
    });
    if (normalizeLineEndings(currentContent) !== normalizeLineEndings(nextContent)) {
      fs.writeFileSync(absolutePath, nextContent, "utf8");
      changedFiles.push(QA_LOG_PATH);
    }
  }

  if (normalizeMultilineText(trizArtifact).length > 0) {
    const absolutePath = path.join(repoRoot, TRIZ_LOG_PATH);
    const currentContent = fs.readFileSync(absolutePath, "utf8");
    const nextContent = mergeTopLevelArtifactSections({
      currentContent,
      artifactContent: trizArtifact,
    });
    if (normalizeLineEndings(currentContent) !== normalizeLineEndings(nextContent)) {
      fs.writeFileSync(absolutePath, nextContent, "utf8");
      changedFiles.push(TRIZ_LOG_PATH);
    }
  }

  if (
    normalizeMultilineText(learnedArtifact).length > 0
    || normalizeMultilineText(notesArtifact).length > 0
  ) {
    const absolutePath = path.join(repoRoot, CODEX_MEMORY_PATH);
    const currentContent = fs.readFileSync(absolutePath, "utf8");
    const nextContent = mergeCodexMemoryArtifacts({
      currentContent,
      learnedContent: learnedArtifact,
      notesContent: notesArtifact,
    });
    if (normalizeLineEndings(currentContent) !== normalizeLineEndings(nextContent)) {
      fs.writeFileSync(absolutePath, nextContent, "utf8");
      changedFiles.push(CODEX_MEMORY_PATH);
    }
  }

  state.operationalSyncStatus = OPERATIONAL_SYNC_STATUS.SYNCED;
  state.operationalSyncedAt = toIsoDateTime(new Date());
  if (statePath) {
    saveState(statePath, state);
  }

  return {
    changedFiles,
    synced: changedFiles.length > 0,
  };
};

const resolveTaskStateFromSelectors = ({ currentRepoRoot, selectors }) => {
  const commonDir = resolveGitCommonDir(currentRepoRoot);
  const currentBranch = runGit(currentRepoRoot, ["branch", "--show-current"]).stdout.trim();

  const tryCurrent = () => {
    if (!currentBranch.startsWith("codex/")) {
      return null;
    }
    const statePath = resolveStatePath(commonDir, currentBranch);
    const state = loadState(statePath);
    if (!state) {
      return null;
    }
    return {
      repoRoot: currentRepoRoot,
      commonDir,
      state,
      statePath,
    };
  };

  if (!selectors.taskId && !selectors.branch) {
    const current = tryCurrent();
    if (!current) {
      throw new Error("Не удалось определить task-state из текущей ветки. Укажите --task-id или --branch.");
    }
    return current;
  }

  const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  const stateFiles = fs.existsSync(tasksDir)
    ? fs.readdirSync(tasksDir).filter((fileName) => fileName.endsWith(".json"))
    : [];
  for (const fileName of stateFiles) {
    const statePath = path.join(tasksDir, fileName);
    const state = loadState(statePath);
    if (!state) {
      continue;
    }
    if (selectors.taskId && state.taskId !== selectors.taskId) {
      continue;
    }
    if (selectors.branch && state.branch !== selectors.branch) {
      continue;
    }
    const repoRoot = selectors.branch || selectors.taskId
      ? (state.worktreePath && fs.existsSync(state.worktreePath) ? state.worktreePath : currentRepoRoot)
      : currentRepoRoot;
    return {
      repoRoot,
      commonDir,
      state,
      statePath,
    };
  }

  throw new Error("Task-state для migration не найден.");
};

const parseArgs = (argv) => {
  const parsed = {
    command: argv[0] ?? null,
    taskId: null,
    branch: null,
    help: false,
  };

  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--task-id") {
      parsed.taskId = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--branch") {
      parsed.branch = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    }
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-operational-docs.mjs capture");
  console.log("  node scripts/worktree-operational-docs.mjs migrate [--task-id <id>|--branch <codex/*>]");
};

const createNormalizationCommit = ({ repoRoot, state }) => {
  const changedFiles = getChangedFiles(repoRoot);
  if (changedFiles.length === 0) {
    return null;
  }

  runGit(repoRoot, ["add", "-A"], { stdio: "inherit" });
  const staged = runGit(repoRoot, ["diff", "--cached", "--quiet"], {
    allowFailure: true,
  });
  if (staged.status === 0) {
    return null;
  }

  const version = getLatestCommitVersion(repoRoot);
  const description = inferCommitDescription({ type: "docs", title: `${state.title} operational docs normalization` })
    || "normalize operational docs artifacts";
  const commitMessage = `${COMMIT_MESSAGE_PREFIX} ${version} docs: ${description} | билд прошел`;
  runGit(repoRoot, ["commit", "-m", commitMessage], { stdio: "inherit" });
  return commitMessage;
};

const runCli = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.command) {
    printUsage();
    return;
  }

  const currentRepoRoot = process.cwd();
  if (args.command === "capture") {
    const currentBranch = runGit(currentRepoRoot, ["branch", "--show-current"]).stdout.trim();
    if (!currentBranch.startsWith("codex/")) {
      throw new Error("capture разрешен только в codex/* worktree.");
    }
    const commonDir = resolveGitCommonDir(currentRepoRoot);
    const statePath = resolveStatePath(commonDir, currentBranch);
    const state = loadState(statePath);
    if (!state) {
      throw new Error(`State file not found: ${statePath}`);
    }
    const result = captureOperationalDocs({
      repoRoot: currentRepoRoot,
      commonDir,
      state,
      statePath,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (args.command === "migrate") {
    const resolved = resolveTaskStateFromSelectors({
      currentRepoRoot,
      selectors: {
        taskId: args.taskId,
        branch: args.branch,
      },
    });
    const result = captureOperationalDocs({
      repoRoot: resolved.repoRoot,
      commonDir: resolved.commonDir,
      state: resolved.state,
      statePath: resolved.statePath,
    });
    const commitMessage = createNormalizationCommit({
      repoRoot: resolved.repoRoot,
      state: resolved.state,
    });
    console.log(JSON.stringify({
      ...result,
      repoRoot: resolved.repoRoot,
      normalizationCommit: commitMessage,
    }, null, 2));
    return;
  }

  throw new Error(`Неизвестная команда: ${args.command}`);
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-operational-docs] ${message}`);
    process.exit(1);
  }
}

export {
  CODEX_MEMORY_PATH,
  QA_LOG_PATH,
  TRIZ_LOG_PATH,
  buildMemorySection,
  buildTopLevelSectionsDocument,
  captureCodexMemoryArtifacts,
  captureTopLevelDocArtifacts,
  mergeCodexMemoryArtifacts,
  mergeTopLevelArtifactSections,
  parseMemoryArtifactEntries,
  splitMemorySectionEntries,
  splitTopLevelSections,
};
