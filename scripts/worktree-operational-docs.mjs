#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { withWorkspaceMutation } from "./workspace-cycles.mjs";
import { assertSafeTaskStatePath, assertSafeTaskStateDirectory, assertSafeLifecyclePath } from "./workspace-lock.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import {
  COMMIT_MESSAGE_PREFIX,
  encodeBranchName,
  inferCommitDescription,
  nextCommitVersionFromLogLine,
  TASK_HISTORY_PATH,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { normalizePreviewOnlyTsconfigWorktree } from "./worktree-doc-conflicts.mjs";

const QA_LOG_PATH = "Docs/qa-implementation-log.md";
const TRIZ_LOG_PATH = "Docs/triz-usage-log.md";
const CODEX_MEMORY_PATH = "CODEX_MEMORY.md";

export const OPERATIONAL_ARTIFACTS_VERSION = 1;
export const OPERATIONAL_SYNC_STATUS = {
  NONE: "none",
  CAPTURED: "captured",
  APPLIED: "applied",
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
export const MAIN_OPERATIONAL_AUTOCOMMIT_PATHS = [
  ...SHARED_OPERATIONAL_DOC_PATHS,
  TASK_HISTORY_PATH,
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
    maxBuffer: 64 * 1024 * 1024,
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
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-operational-doc-read-"));
  const outputPath = path.join(tempDir, "content");
  let outputFd;
  try {
    outputFd = fs.openSync(outputPath, "wx");
    const result = runGit(repoRoot, ["show", `${ref}:${filePath}`], {
      allowFailure: true,
      stdio: ["ignore", outputFd, "pipe"],
    });
    return result.status === 0 ? fs.readFileSync(outputPath, "utf8") : null;
  } finally {
    try {
      if (outputFd !== undefined) fs.closeSync(outputFd);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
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
  assertSafeTaskStatePath(statePath);
  if (!fs.existsSync(statePath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(statePath, "utf8"));
};

const saveState = (statePath, state) => {
  assertSafeTaskStatePath(statePath);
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

const resolveCommitRef = (repoRoot, ref, label) => {
  const resolved = runGit(repoRoot, ["rev-parse", "--verify", `${ref}^{commit}`], {
    allowFailure: true,
  });
  if (resolved.status !== 0 || resolved.stdout.trim().length === 0) {
    throw new Error(`${label} ${ref} недоступен как commit в текущем repository.`);
  }
  return resolved.stdout.trim();
};

/**
 * @param {{ repoRoot: string; state: Record<string, any> }} params
 * @returns {{ baselineRef: string; capturePhase: "pre_commit" | "post_commit" }}
 */
export const resolveOperationalCaptureBaseline = ({ repoRoot, state }) => {
  if (typeof state.commitSha === "string" && state.commitSha.trim().length > 0) {
    const baselineRef = resolveCommitRef(repoRoot, state.commitSha.trim(), "commitSha");
    const headRef = resolveCommitRef(repoRoot, "HEAD", "HEAD");
    if (baselineRef !== headRef) {
      throw new Error(`commitSha ${state.commitSha} не совпадает с текущим HEAD ${headRef}; post-commit capture остановлен.`);
    }
    return { baselineRef, capturePhase: "post_commit" };
  }

  const requestedRef = state.startedSha || state.baseRef || "HEAD";
  const baselineRef = resolveCommitRef(repoRoot, requestedRef, "Operational baseline");
  const headRef = resolveCommitRef(repoRoot, "HEAD", "HEAD");
  if (headRef === baselineRef) return { baselineRef, capturePhase: "pre_commit" };
  const acceptedBase = runGit(repoRoot, ["merge-base", headRef, "refs/heads/main"], { allowFailure: true });
  if (![0, 1].includes(acceptedBase.status)) throw new Error("Git baseline proof failed: cannot resolve accepted main ancestry.");
  const acceptedRef = acceptedBase.stdout.trim();
  const isAncestor = (ancestor, descendant) => {
    const proof = runGit(repoRoot, ["merge-base", "--is-ancestor", ancestor, descendant], { allowFailure: true });
    if (![0, 1].includes(proof.status)) throw new Error("Git ancestry proof failed before operational capture.");
    return proof.status === 0;
  };
  if (
    acceptedBase.status === 0
    && acceptedRef !== baselineRef
    && isAncestor(baselineRef, acceptedRef)
  ) {
    const committedDocs = runGit(repoRoot, ["diff", "--name-only", acceptedRef, headRef, "--", ...SHARED_OPERATIONAL_DOC_PATHS]);
    if (committedDocs.stdout.trim()) {
      throw new Error(`Committed operational docs exist only in task lineage: ${committedDocs.stdout.trim()}`);
    }
    const history = runGit(repoRoot, ["rev-list", "--parents", `${acceptedRef}..${headRef}`]).stdout.trim();
    for (const entry of history.split("\n").filter(Boolean)) {
      const [commit, ...parents] = entry.split(" ");
      const changed = runGit(repoRoot, ["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "-m", commit, "--", ...SHARED_OPERATIONAL_DOC_PATHS]);
      if (!changed.stdout.trim()) continue;
      let acceptedMerge = false;
      if (parents.length > 1) {
        if (!runGit(repoRoot, ["diff", "--name-only", parents[0], commit, "--", ...SHARED_OPERATIONAL_DOC_PATHS]).stdout.trim()) continue;
        for (const parent of parents) {
          if (isAncestor(parent, acceptedRef)
            && !runGit(repoRoot, ["diff", "--name-only", parent, commit, "--", ...SHARED_OPERATIONAL_DOC_PATHS]).stdout.trim()) {
            acceptedMerge = true;
            break;
          }
        }
      }
      if (!acceptedMerge) throw new Error(`Committed operational docs exist only in task lineage: ${commit}`);
    }
    // Accepted main records must not be recaptured or reverted to the older task start.
    return { baselineRef: headRef, capturePhase: "pre_commit" };
  }
  return {
    baselineRef,
    capturePhase: "pre_commit",
  };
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

  const baseSequence = baseParts.sections.map((section) => normalizeMultilineText(section.raw));
  const currentSequence = currentParts.sections.map((section) => normalizeMultilineText(section.raw));
  let currentIndex = 0;
  const sequencePreserved = baseSequence.every((baseSection) => {
    const matchIndex = currentSequence.indexOf(baseSection, currentIndex);
    if (matchIndex < 0) {
      return false;
    }
    currentIndex = matchIndex + 1;
    return true;
  });
  if (!sequencePreserved && missingBaseSections.length === 0) {
    issues.push(`${fileLabel}: изменен порядок существующих sections; разрешены только новые append-only sections.`);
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
  if (!Object.hasOwn(next, "mainAutoCommitArtifactHashes") || typeof next.mainAutoCommitArtifactHashes !== "object" || next.mainAutoCommitArtifactHashes === null) {
    next.mainAutoCommitArtifactHashes = {};
  }
  return next;
};

/**
 * @param {Record<string, any> | null | undefined} state
 * @returns {boolean}
 */
export const hasPendingOperationalArtifacts = (state) => {
  const hashes = state?.operationalArtifactHashes;
  return (
    state?.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.CAPTURED
    || state?.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.APPLIED
  )
    && hashes
    && typeof hashes === "object"
    && Object.keys(hashes).length > 0;
};

export const assertOperationalArtifactIntegrity = ({ commonDir, state }) => {
  const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);
  for (const file of [artifactPaths.qaLog, artifactPaths.trizLog, artifactPaths.memoryLearned, artifactPaths.memoryNotes]) {
    assertSafeLifecyclePath(commonDir, file);
  }
  const artifactPathByFile = {
    [OPERATIONAL_ARTIFACT_FILES.qaLog]: artifactPaths.qaLog,
    [OPERATIONAL_ARTIFACT_FILES.trizLog]: artifactPaths.trizLog,
    [OPERATIONAL_ARTIFACT_FILES.memoryLearned]: artifactPaths.memoryLearned,
    [OPERATIONAL_ARTIFACT_FILES.memoryNotes]: artifactPaths.memoryNotes,
  };
  const recordedFiles = Object.keys(state.operationalArtifactHashes).sort();
  const existingFiles = Object.entries(artifactPathByFile)
    .filter(([, artifactPath]) => fs.existsSync(artifactPath))
    .map(([fileName]) => fileName)
    .sort();
  if (
    (state.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.CAPTURED
      || state.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.APPLIED)
    && recordedFiles.length === 0
  ) {
    throw new Error("Operational artifact integrity check failed: pending status requires recorded artifact hashes.");
  }
  if (recordedFiles.length === 0 && existingFiles.length === 0) {
    return true;
  }
  if (JSON.stringify(existingFiles) !== JSON.stringify(recordedFiles)) {
    throw new Error(
      `Operational artifact integrity check failed: file/hash set mismatch ` +
      `(files: ${existingFiles.join(", ") || "none"}; hashes: ${recordedFiles.join(", ") || "none"}).`,
    );
  }
  const invalidArtifacts = Object.entries(state.operationalArtifactHashes).flatMap(([fileName, expectedHash]) => {
    const artifactPath = artifactPathByFile[fileName];
    if (!artifactPath || !fs.existsSync(artifactPath)) {
      return [`${fileName}: missing`];
    }
    const actualHash = hashContent(fs.readFileSync(artifactPath, "utf8"));
    return actualHash === expectedHash ? [] : [`${fileName}: hash mismatch`];
  });
  if (invalidArtifacts.length > 0) {
    throw new Error(`Operational artifact integrity check failed: ${invalidArtifacts.join(", ")}.`);
  }
  return true;
};

export const hasMatchingMainAutoCommitArtifacts = (state) => {
  const current = state?.operationalArtifactHashes;
  const committed = state?.mainAutoCommitArtifactHashes;
  if (!current || !committed || typeof current !== "object" || typeof committed !== "object") {
    return false;
  }
  const normalize = (value) => Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  const currentEntries = normalize(current);
  return currentEntries.length > 0
    && JSON.stringify(currentEntries) === JSON.stringify(normalize(committed));
};

export const shouldContinuePublishedRecovery = ({ alreadyPublished, state }) => {
  return Boolean(alreadyPublished) && hasPendingOperationalArtifacts(state);
};

export const reopenPublishedRecoveryState = (state) => {
  if (!hasPendingOperationalArtifacts(state) || state.mainPublishStatus !== "done") {
    return false;
  }
  state.mainPublishStatus = null;
  state.mainPublishedAt = null;
  return true;
};

export const assertMainOperationalAutoCommitFiles = (filePaths) => {
  const blockingFiles = [...new Set(filePaths ?? [])]
    .filter((filePath) => !MAIN_OPERATIONAL_AUTOCOMMIT_PATHS.includes(filePath));
  if (blockingFiles.length > 0) {
    throw new Error(
      `Main auto-commit blocked: изменения вне operational allowlist: ${blockingFiles.join(", ")}.`,
    );
  }
  return true;
};

export const assertMainOperationalAutoCommitDiff = ({ repoRoot, filePaths }) => {
  assertMainOperationalAutoCommitFiles(filePaths);
  const issues = [];

  for (const filePath of filePaths ?? []) {
    if (filePath === TASK_HISTORY_PATH) {
      continue;
    }
    const baseContent = readFileAtRef(repoRoot, "HEAD", filePath);
    const absolutePath = path.join(repoRoot, filePath);
    const currentContent = fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, "utf8") : null;
    if (typeof baseContent !== "string" || typeof currentContent !== "string") {
      issues.push(`${filePath}: файл отсутствует в HEAD или working tree.`);
      continue;
    }

    if (filePath === CODEX_MEMORY_PATH) {
      issues.push(...captureCodexMemoryArtifacts({ baseContent, currentContent }).issues);
      continue;
    }

    if (filePath === QA_LOG_PATH || filePath === TRIZ_LOG_PATH) {
      issues.push(...captureTopLevelDocArtifacts({
        baseContent,
        currentContent,
        fileLabel: filePath,
      }).issues);
    }
  }

  if (issues.length > 0) {
    throw new Error(`Main operational auto-commit blocked:\n- ${issues.join("\n- ")}`);
  }
  return true;
};

export const assertPostCommitReconciliationClean = (result) => {
  if (Array.isArray(result?.blockingFiles) && result.blockingFiles.length > 0) {
    throw new Error(
      `Post-commit reconciliation blocked: ${result.blockingFiles.join(", ")}. ` +
      "Автоматическая очистка разрешена только для operational append и preview-only tsconfig.",
    );
  }
  return true;
};

/**
 * @param {{ repoRoot: string; commonDir: string; state: Record<string, any>; statePath?: string | null; assertInputSnapshot?: (() => void) | null }} params
 * @returns {{ artifactHashes: Record<string, string>; normalizedFiles: string[]; hasArtifacts: boolean; baselineRef: string; capturePhase: "pre_commit" | "post_commit" }}
 */
const captureOperationalDocsUnlocked = ({ repoRoot, commonDir, state, statePath = null, assertInputSnapshot = null }) => {
  ensureOperationalDocsStateDefaults(state);
  assertOperationalArtifactIntegrity({ commonDir, state });
  assertInputSnapshot?.();

  const hadPendingArtifacts = hasPendingOperationalArtifacts(state);
  const { baselineRef, capturePhase } = resolveOperationalCaptureBaseline({ repoRoot, state });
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
  assertInputSnapshot?.();

  const mergePendingTopLevelArtifact = (artifactPath, capturedContent) => {
    if (!hadPendingArtifacts) {
      return capturedContent;
    }
    const pendingContent = readArtifactFile(artifactPath);
    if (normalizeMultilineText(pendingContent).length === 0) {
      return capturedContent;
    }
    if (normalizeMultilineText(capturedContent).length === 0) {
      return pendingContent;
    }
    return mergeTopLevelArtifactSections({
      currentContent: pendingContent,
      artifactContent: capturedContent,
    });
  };
  const mergePendingMemoryArtifact = (artifactPath, capturedContent) => {
    if (!hadPendingArtifacts) {
      return capturedContent;
    }
    const entries = [
      ...parseMemoryArtifactEntries(capturedContent),
      ...parseMemoryArtifactEntries(readArtifactFile(artifactPath)),
    ];
    const seen = new Set();
    const uniqueEntries = entries.filter((entry) => {
      const key = normalizeMultilineText(entry);
      if (!key || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
    return uniqueEntries.length > 0 ? `${uniqueEntries.join("\n\n").trimEnd()}\n` : "";
  };

  const artifactHashes = {};
  const qaHash = writeArtifactFile(
    artifactPaths.qaLog,
    mergePendingTopLevelArtifact(artifactPaths.qaLog, qaCapture.artifactContent),
  );
  if (qaHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.qaLog] = qaHash;
  }
  const trizHash = writeArtifactFile(
    artifactPaths.trizLog,
    mergePendingTopLevelArtifact(artifactPaths.trizLog, trizCapture.artifactContent),
  );
  if (trizHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.trizLog] = trizHash;
  }
  const learnedHash = writeArtifactFile(
    artifactPaths.memoryLearned,
    mergePendingMemoryArtifact(
      artifactPaths.memoryLearned,
      memoryCapture.artifacts[OPERATIONAL_ARTIFACT_FILES.memoryLearned],
    ),
  );
  if (learnedHash) {
    artifactHashes[OPERATIONAL_ARTIFACT_FILES.memoryLearned] = learnedHash;
  }
  const notesHash = writeArtifactFile(
    artifactPaths.memoryNotes,
    mergePendingMemoryArtifact(
      artifactPaths.memoryNotes,
      memoryCapture.artifacts[OPERATIONAL_ARTIFACT_FILES.memoryNotes],
    ),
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

  const tsconfigResult = normalizePreviewOnlyTsconfigWorktree({ repoRoot, baselineRef });
  if (tsconfigResult.normalized) {
    normalizedFiles.push(tsconfigResult.filePath);
  }

  state.operationalArtifactsVersion = OPERATIONAL_ARTIFACTS_VERSION;
  state.operationalArtifactHashes = artifactHashes;
  state.operationalSyncStatus = Object.keys(artifactHashes).length > 0
    ? OPERATIONAL_SYNC_STATUS.CAPTURED
    : OPERATIONAL_SYNC_STATUS.NONE;
  state.operationalSyncedAt = null;
  state.operationalCaptureBaseline = baselineRef;
  state.operationalCapturePhase = capturePhase;
  if (statePath) {
    saveState(statePath, state);
  }

  return {
    artifactHashes,
    normalizedFiles,
    hasArtifacts: Object.keys(artifactHashes).length > 0,
    baselineRef,
    capturePhase,
  };
};

/**
 * Captures only post-commit operational deltas, removes proven preview-only
 * tsconfig drift, and reports every remaining worktree change as blocking.
 *
 * @param {{ repoRoot: string; commonDir: string; state: Record<string, any>; statePath?: string | null }} params
 * @returns {{ reconciled: boolean; normalizedFiles: string[]; blockingFiles: string[]; hasPendingArtifacts: boolean }}
 */
const reconcilePostCommitOperationalResidueUnlocked = ({ repoRoot, commonDir, state, statePath = null }) => {
  ensureOperationalDocsStateDefaults(state);
  if (typeof state.commitSha !== "string" || state.commitSha.trim().length === 0) {
    return {
      reconciled: false,
      normalizedFiles: [],
      blockingFiles: [],
      hasPendingArtifacts: hasPendingOperationalArtifacts(state),
    };
  }

  if (typeof state.branch === "string" && state.branch.trim().length > 0) {
    const currentBranch = runGit(repoRoot, ["branch", "--show-current"]).stdout.trim();
    if (currentBranch !== state.branch) {
      throw new Error(
        `Post-commit reconciliation branch mismatch: expected ${state.branch}, got ${currentBranch || "(detached)"}.`,
      );
    }
  }

  const { baselineRef } = resolveOperationalCaptureBaseline({ repoRoot, state });
  const normalizedFiles = [];
  const changedBefore = getChangedFiles(repoRoot);
  if (changedBefore.some((filePath) => SHARED_OPERATIONAL_DOC_PATHS.includes(filePath))) {
    const capture = captureOperationalDocs({ repoRoot, commonDir, state, statePath });
    normalizedFiles.push(...capture.normalizedFiles);
  }

  if (changedBefore.includes("tsconfig.json")) {
    const tsconfigResult = normalizePreviewOnlyTsconfigWorktree({ repoRoot, baselineRef });
    if (tsconfigResult.normalized) {
      normalizedFiles.push(tsconfigResult.filePath);
    }
  }

  const blockingFiles = getChangedFiles(repoRoot);
  return {
    reconciled: normalizedFiles.length > 0,
    normalizedFiles: [...new Set(normalizedFiles)],
    blockingFiles,
    hasPendingArtifacts: hasPendingOperationalArtifacts(state),
  };
};

/**
 * @param {{ repoRoot: string; commonDir: string; state: Record<string, any>; statePath?: string | null }} params
 * @returns {{ changedFiles: string[]; synced: boolean }}
 */
const syncOperationalDocsUnlocked = ({ repoRoot, commonDir, state, statePath = null }) => {
  ensureOperationalDocsStateDefaults(state);
  if (state.operationalSyncStatus === OPERATIONAL_SYNC_STATUS.SYNCED) {
    return {
      changedFiles: [],
      synced: false,
    };
  }

  const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);
  assertOperationalArtifactIntegrity({ commonDir, state });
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

  state.operationalSyncStatus = OPERATIONAL_SYNC_STATUS.APPLIED;
  state.operationalSyncedAt = null;
  if (statePath) {
    saveState(statePath, state);
  }

  return {
    changedFiles,
    synced: changedFiles.length > 0,
  };
};

export const markOperationalArtifactsSynced = ({ state, statePath = null }) => {
  ensureOperationalDocsStateDefaults(state);
  if (hasPendingOperationalArtifacts(state)) {
    state.operationalSyncStatus = OPERATIONAL_SYNC_STATUS.SYNCED;
    state.operationalSyncedAt = toIsoDateTime(new Date());
  }
  if (statePath) {
    saveState(statePath, state);
  }
  return state;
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
  assertSafeTaskStateDirectory(tasksDir);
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
    kind: null,
    entryFile: null,
    help: false,
  };

  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--kind" || arg === "--entry-file") {
      parsed[arg === "--kind" ? "kind" : "entryFile"] = argv[++index] ?? null;
      continue;
    }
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
  console.log("  node scripts/worktree-operational-docs.mjs append --kind qa|triz --entry-file <ignored-task-file>");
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

export const captureOperationalDocs = (input) => withWorkspaceMutation(input.commonDir, input.state, () => captureOperationalDocsUnlocked(input), { checkCheckout: false });
export const reconcilePostCommitOperationalResidue = (input) => withWorkspaceMutation(input.commonDir, input.state, () => reconcilePostCommitOperationalResidueUnlocked(input), { checkCheckout: false });
export const syncOperationalDocs = (input) => withWorkspaceMutation(input.commonDir, input.state, () => syncOperationalDocsUnlocked(input), { checkCheckout: false });

/** Append directly to the existing bundle; tracked source snapshots stay untouched. */
export const appendOperationalLogArtifact = (input) => withWorkspaceMutation(input.commonDir, input.state, () => {
  const { commonDir, state, statePath, kind, content } = input;
  if (!["qa", "triz"].includes(kind) || typeof content !== "string" || !/^## /m.test(content)) {
    throw new Error("Operational append requires a qa/triz section.");
  }
  const parsed = captureTopLevelDocArtifacts({ baseContent: "", currentContent: content, fileLabel: "operational entry" });
  if (parsed.issues.length) throw new Error("Operational entry must contain only Markdown sections.");
  ensureOperationalDocsStateDefaults(state);
  assertOperationalArtifactIntegrity({ commonDir, state });
  const paths = resolveOperationalArtifactPaths(commonDir, state.taskId);
  const artifact = kind === "qa" ? paths.qaLog : paths.trizLog;
  const file = kind === "qa" ? OPERATIONAL_ARTIFACT_FILES.qaLog : OPERATIONAL_ARTIFACT_FILES.trizLog;
  const next = mergeTopLevelArtifactSections({ currentContent: readArtifactFile(artifact), artifactContent: content });
  const hash = writeArtifactFile(artifact, next);
  state.operationalArtifactHashes[file] = hash;
  state.operationalSyncStatus = OPERATIONAL_SYNC_STATUS.CAPTURED;
  state.operationalSyncedAt = null;
  if (statePath) saveState(statePath, state);
  return artifact;
}, { writable: true });

/** Read only a bounded, single-link task-owned entry; never arbitrary ignored files. */
export const readOperationalEntryFile = ({ repoRoot, taskId, entryFile, kind }) => {
  if (!["qa", "triz"].includes(kind) || !/^[a-zA-Z0-9_-]+$/.test(taskId) || typeof entryFile !== "string") {
    throw new Error("Invalid operational entry request.");
  }
  const root = fs.realpathSync(repoRoot);
  const directory = path.join(root, "_bmad-output", "operational-entries", taskId);
  const entry = path.resolve(root, entryFile);
  const name = path.basename(entry);
  if (path.dirname(entry) !== directory || !new RegExp(`^${kind}-[a-z0-9-]+\\.md$`).test(name)
    || /secret|token|password|credential|auth|private|key/i.test(name)) {
    throw new Error("Entry must be a named QA/TRIZ note in this task's operational-entries directory.");
  }
  if (fs.realpathSync(entry) !== entry) throw new Error("Linked operational entries are forbidden.");
  const before = fs.lstatSync(entry);
  const descriptor = fs.openSync(entry, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(descriptor);
    if (before.dev !== stat.dev || before.ino !== stat.ino || fs.realpathSync(entry) !== entry) throw new Error("Operational entry changed before reading.");
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 64 * 1024) throw new Error("Operational entry must be a regular single-link file up to 64 KiB.");
    const buffer = Buffer.alloc(64 * 1024 + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const read = fs.readSync(descriptor, buffer, bytes, buffer.length - bytes, bytes);
      if (read === 0) break;
      bytes += read;
    }
    if (bytes > 64 * 1024) throw new Error("Operational entry exceeds 64 KiB.");
    const after = fs.fstatSync(descriptor);
    if (bytes !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs) {
      throw new Error("Operational entry changed during reading.");
    }
    return buffer.subarray(0, bytes).toString("utf8");
  } finally { fs.closeSync(descriptor); }
};

const runCli = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.command) {
    printUsage();
    return;
  }

  const currentRepoRoot = process.cwd();
  if (args.command === "capture" || args.command === "append") {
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
    if (args.command === "append") {
      const entry = path.resolve(currentRepoRoot, args.entryFile ?? "");
      const relative = path.relative(currentRepoRoot, entry);
      const content = readOperationalEntryFile({ repoRoot: currentRepoRoot, taskId: state.taskId,
        entryFile: args.entryFile, kind: args.kind });
      if (runGit(currentRepoRoot, ["check-ignore", "--quiet", "--", relative], { allowFailure: true }).status !== 0) throw new Error("Operational entry must be ignored.");
      const artifact = appendOperationalLogArtifact({ repoRoot: currentRepoRoot, commonDir, state, statePath,
        kind: args.kind, content });
      console.log(JSON.stringify({ artifact }));
      return;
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
    return withWorkspaceMutation(resolved.commonDir, resolved.state, () => {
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
    }, { fresh: true });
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
