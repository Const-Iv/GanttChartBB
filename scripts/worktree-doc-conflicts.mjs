import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { TASK_HISTORY_PATH } from "./worktree-task-utils.mjs";

export const APPEND_ONLY_DOC_PATHS = [
  "Docs/qa-implementation-log.md",
  "Docs/triz-usage-log.md",
];

export const AUTO_RESOLVABLE_DOC_PATHS = [
  TASK_HISTORY_PATH,
  ...APPEND_ONLY_DOC_PATHS,
];
export const LEGACY_PREVIEW_TSCONFIG_PATH = "tsconfig.json";

const PREVIEW_INCLUDE_CANONICAL_ENTRIES = {
  types: "tmp/qa-next-runs/preview-*/types/**/*.ts",
  devTypes: "tmp/qa-next-runs/preview-*/dev/types/**/*.ts",
};
const PREVIEW_INCLUDE_LEGACY_PATTERNS = {
  types: /^tmp\/qa-next-runs\/preview-[^/]+\/types\/\*\*\/\*\.ts$/,
  devTypes: /^tmp\/qa-next-runs\/preview-[^/]+\/dev\/types\/\*\*\/\*\.ts$/,
};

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

const normalizeMultilineText = (value) => {
  return String(value ?? "")
    .replaceAll("\r\n", "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
};

const splitMarkdownSections = (content) => {
  const normalized = String(content ?? "").replaceAll("\r\n", "\n");
  const lines = normalized.split("\n");
  const preambleLines = [];
  const sections = [];
  let currentSection = [];

  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (currentSection.length > 0) {
        sections.push(currentSection.join("\n").trim());
      }
      currentSection = [line];
      continue;
    }

    if (currentSection.length > 0) {
      currentSection.push(line);
      continue;
    }

    preambleLines.push(line);
  }

  if (currentSection.length > 0) {
    sections.push(currentSection.join("\n").trim());
  }

  return {
    preamble: preambleLines.join("\n").trim(),
    sections: sections
      .map((raw, index) => ({
        raw: normalizeMultilineText(raw),
        index,
      }))
      .filter((entry) => entry.raw.length > 0),
  };
};

const buildSectionSortKey = (rawSection, fallbackIndex) => {
  const firstLine = rawSection.split("\n")[0]?.trim() ?? "";
  const match = firstLine.match(/^##\s+(.+)$/);
  const label = (match?.[1] ?? firstLine).toLowerCase();
  return `${label}|${String(fallbackIndex).padStart(6, "0")}`;
};

export const mergeAppendOnlyMarkdown = ({ ours, theirs }) => {
  const oursParts = splitMarkdownSections(ours);
  const theirsParts = splitMarkdownSections(theirs);

  const preambleCandidates = [oursParts.preamble, theirsParts.preamble]
    .map((value) => normalizeMultilineText(value))
    .filter((value) => value.length > 0)
    .sort((left, right) => right.length - left.length);
  const preamble = preambleCandidates[0] ?? "";

  const mergedSections = [];
  const seen = new Set();
  for (const section of [...oursParts.sections, ...theirsParts.sections]) {
    const key = normalizeMultilineText(section.raw);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    mergedSections.push({
      raw: key,
      sortKey: buildSectionSortKey(key, mergedSections.length),
    });
  }

  mergedSections.sort((left, right) => left.sortKey.localeCompare(right.sortKey));

  const parts = [];
  if (preamble) {
    parts.push(preamble);
  }
  if (mergedSections.length > 0) {
    parts.push(...mergedSections.map((section) => section.raw));
  }

  return `${parts.filter(Boolean).join("\n\n").trimEnd()}\n`;
};

const listUnmergedFiles = (repoRoot) => {
  return runGit(repoRoot, ["diff", "--name-only", "--diff-filter=U"])
    .stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

const readStageFile = (repoRoot, stage, filePath) => {
  const result = runGit(repoRoot, ["show", `:${stage}:${filePath}`], {
    allowFailure: true,
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout;
};

const readRefFile = (repoRoot, ref, filePath) => {
  const result = runGit(repoRoot, ["show", `${ref}:${filePath}`], {
    allowFailure: true,
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout;
};

const normalizePreviewTsconfigObject = (parsed) => {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const includeEntries = Array.isArray(parsed.include) ? parsed.include : null;
  if (!includeEntries) {
    return null;
  }

  let sawLegacyTypes = false;
  let sawLegacyDevTypes = false;
  const nextInclude = [];
  const seen = new Set();

  for (const rawEntry of includeEntries) {
    if (typeof rawEntry !== "string") {
      return null;
    }
    if (PREVIEW_INCLUDE_LEGACY_PATTERNS.types.test(rawEntry)) {
      sawLegacyTypes = true;
      continue;
    }
    if (PREVIEW_INCLUDE_LEGACY_PATTERNS.devTypes.test(rawEntry)) {
      sawLegacyDevTypes = true;
      continue;
    }
    if (seen.has(rawEntry)) {
      continue;
    }
    seen.add(rawEntry);
    nextInclude.push(rawEntry);
  }

  const ensureCanonicalEntry = (entry) => {
    if (seen.has(entry)) {
      return;
    }
    seen.add(entry);
    nextInclude.push(entry);
  };

  if (sawLegacyTypes) {
    ensureCanonicalEntry(PREVIEW_INCLUDE_CANONICAL_ENTRIES.types);
  }
  if (sawLegacyDevTypes) {
    ensureCanonicalEntry(PREVIEW_INCLUDE_CANONICAL_ENTRIES.devTypes);
  }

  return {
    ...parsed,
    include: nextInclude,
  };
};

export const normalizeLegacyPreviewTsconfig = (content) => {
  if (typeof content !== "string" || content.trim().length === 0) {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  const normalized = normalizePreviewTsconfigObject(parsed);
  if (!normalized) {
    return null;
  }
  return `${JSON.stringify(normalized, null, 2)}\n`;
};

const stripTaskSpecificPreviewTsconfigEntries = (content) => {
  if (typeof content !== "string" || content.trim().length === 0) {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Array.isArray(parsed.include)) {
    return null;
  }
  if (parsed.include.some((entry) => typeof entry !== "string")) {
    return null;
  }

  const include = parsed.include.filter((entry) => {
    if (Object.values(PREVIEW_INCLUDE_CANONICAL_ENTRIES).includes(entry)) {
      return true;
    }
    return !PREVIEW_INCLUDE_LEGACY_PATTERNS.types.test(entry)
      && !PREVIEW_INCLUDE_LEGACY_PATTERNS.devTypes.test(entry);
  });
  return JSON.stringify({ ...parsed, include });
};

const listTaskSpecificPreviewTsconfigEntries = (content) => {
  if (typeof content !== "string" || content.trim().length === 0) {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Array.isArray(parsed.include)) {
    return null;
  }
  if (parsed.include.some((entry) => typeof entry !== "string")) {
    return null;
  }
  return parsed.include.filter((entry) => {
    if (Object.values(PREVIEW_INCLUDE_CANONICAL_ENTRIES).includes(entry)) {
      return false;
    }
    return PREVIEW_INCLUDE_LEGACY_PATTERNS.types.test(entry)
      || PREVIEW_INCLUDE_LEGACY_PATTERNS.devTypes.test(entry);
  });
};

/**
 * Canonicalizes tsconfig only when baseline and worktree drift collapse to
 * the same config after removing task-specific preview include paths.
 *
 * @param {{ repoRoot: string; baselineRef: string }} params
 * @returns {{ normalized: boolean; filePath: string; reason: string }}
 */
export const normalizePreviewOnlyTsconfigWorktree = ({ repoRoot, baselineRef }) => {
  const filePath = LEGACY_PREVIEW_TSCONFIG_PATH;
  const baselineContent = readRefFile(repoRoot, baselineRef, filePath);
  const absolutePath = path.join(repoRoot, filePath);
  if (typeof baselineContent !== "string" || !fs.existsSync(absolutePath)) {
    return { normalized: false, filePath, reason: "baseline_or_worktree_missing" };
  }

  const currentContent = fs.readFileSync(absolutePath, "utf8");
  if (currentContent.replaceAll("\r\n", "\n") === baselineContent.replaceAll("\r\n", "\n")) {
    return { normalized: false, filePath, reason: "unchanged" };
  }

  const normalizedBaseline = stripTaskSpecificPreviewTsconfigEntries(baselineContent);
  const normalizedCurrent = stripTaskSpecificPreviewTsconfigEntries(currentContent);
  if (!normalizedBaseline || !normalizedCurrent || normalizedBaseline !== normalizedCurrent) {
    return { normalized: false, filePath, reason: "non_preview_drift" };
  }
  const baselinePreviewEntries = listTaskSpecificPreviewTsconfigEntries(baselineContent);
  const currentPreviewEntries = listTaskSpecificPreviewTsconfigEntries(currentContent);
  if (
    !baselinePreviewEntries
    || !currentPreviewEntries
    || JSON.stringify(baselinePreviewEntries) === JSON.stringify(currentPreviewEntries)
  ) {
    return { normalized: false, filePath, reason: "no_task_specific_preview_drift" };
  }

  const canonicalContent = normalizeLegacyPreviewTsconfig(currentContent);
  if (!canonicalContent) {
    return { normalized: false, filePath, reason: "canonicalization_failed" };
  }
  fs.writeFileSync(absolutePath, canonicalContent, "utf8");
  return { normalized: true, filePath, reason: "preview_only_drift" };
};

export const isAutoResolvableConflictByContents = ({ filePath, ours, theirs }) => {
  if (AUTO_RESOLVABLE_DOC_PATHS.includes(filePath)) {
    return true;
  }
  if (filePath !== LEGACY_PREVIEW_TSCONFIG_PATH) {
    return false;
  }
  const normalizedOurs = normalizeLegacyPreviewTsconfig(ours);
  const normalizedTheirs = normalizeLegacyPreviewTsconfig(theirs);
  if (!normalizedOurs || !normalizedTheirs) {
    return false;
  }
  return normalizedOurs === normalizedTheirs;
};

export const splitAutoResolvableConflictFilesForRefs = ({
  repoRoot,
  targetRef,
  sourceRef,
  filePaths,
}) => {
  const autoResolvableFiles = [];
  const blockingFiles = [];

  for (const filePath of filePaths) {
    if (AUTO_RESOLVABLE_DOC_PATHS.includes(filePath)) {
      autoResolvableFiles.push(filePath);
      continue;
    }
    if (filePath !== LEGACY_PREVIEW_TSCONFIG_PATH) {
      blockingFiles.push(filePath);
      continue;
    }
    const ours = readRefFile(repoRoot, targetRef, filePath);
    const theirs = readRefFile(repoRoot, sourceRef, filePath);
    if (isAutoResolvableConflictByContents({ filePath, ours, theirs })) {
      autoResolvableFiles.push(filePath);
      continue;
    }
    blockingFiles.push(filePath);
  }

  return {
    autoResolvableFiles,
    blockingFiles,
  };
};

export const splitAutoResolvableConflictFilesForMergeState = ({
  repoRoot,
  filePaths,
}) => {
  const autoResolvableFiles = [];
  const blockingFiles = [];

  for (const filePath of filePaths) {
    if (AUTO_RESOLVABLE_DOC_PATHS.includes(filePath)) {
      autoResolvableFiles.push(filePath);
      continue;
    }
    if (filePath !== LEGACY_PREVIEW_TSCONFIG_PATH) {
      blockingFiles.push(filePath);
      continue;
    }
    const ours = readStageFile(repoRoot, 2, filePath);
    const theirs = readStageFile(repoRoot, 3, filePath);
    if (isAutoResolvableConflictByContents({ filePath, ours, theirs })) {
      autoResolvableFiles.push(filePath);
      continue;
    }
    blockingFiles.push(filePath);
  }

  return {
    autoResolvableFiles,
    blockingFiles,
  };
};

/**
 * @param {{ repoRoot: string; regenerateTaskHistory: () => void }} params
 * @returns {{ resolved: boolean; resolvedFiles: string[]; blockingFiles: string[]; unresolvedFiles: string[] }}
 */
export const resolveAutoResolvableDocConflicts = ({ repoRoot, regenerateTaskHistory }) => {
  const unresolvedFiles = listUnmergedFiles(repoRoot);
  if (unresolvedFiles.length === 0) {
    return {
      resolved: true,
      resolvedFiles: [],
      blockingFiles: [],
      unresolvedFiles: [],
    };
  }

  const {
    autoResolvableFiles,
    blockingFiles,
  } = splitAutoResolvableConflictFilesForMergeState({
    repoRoot,
    filePaths: unresolvedFiles,
  });
  if (blockingFiles.length > 0) {
    return {
      resolved: false,
      resolvedFiles: [],
      blockingFiles,
      unresolvedFiles,
    };
  }

  const resolvedFiles = [];
  for (const filePath of autoResolvableFiles) {
    if (filePath === TASK_HISTORY_PATH) {
      regenerateTaskHistory();
    } else if (APPEND_ONLY_DOC_PATHS.includes(filePath)) {
      const ours = readStageFile(repoRoot, 2, filePath);
      const theirs = readStageFile(repoRoot, 3, filePath);
      if (typeof ours !== "string" || typeof theirs !== "string") {
        throw new Error(`Не удалось прочитать conflict stages для ${filePath}.`);
      }
      const merged = mergeAppendOnlyMarkdown({ ours, theirs });
      const resolvedPath = path.join(repoRoot, filePath);
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
      fs.writeFileSync(resolvedPath, merged, "utf8");
    } else if (filePath === LEGACY_PREVIEW_TSCONFIG_PATH) {
      const ours = readStageFile(repoRoot, 2, filePath);
      const theirs = readStageFile(repoRoot, 3, filePath);
      const merged = normalizeLegacyPreviewTsconfig(ours) ?? normalizeLegacyPreviewTsconfig(theirs);
      if (typeof ours !== "string" || typeof theirs !== "string" || !merged) {
        throw new Error(`Не удалось авто-разрешить legacy preview conflict для ${filePath}.`);
      }
      const resolvedPath = path.join(repoRoot, filePath);
      fs.writeFileSync(resolvedPath, merged, "utf8");
    } else {
      throw new Error(`Неизвестный auto-resolve seam для ${filePath}.`);
    }

    runGit(repoRoot, ["add", "--", filePath], {
      stdio: "inherit",
    });
    resolvedFiles.push(filePath);
  }

  const remainingUnresolved = listUnmergedFiles(repoRoot);
  return {
    resolved: remainingUnresolved.length === 0,
    resolvedFiles,
    blockingFiles: remainingUnresolved.filter((filePath) => !AUTO_RESOLVABLE_DOC_PATHS.includes(filePath)),
    unresolvedFiles: remainingUnresolved,
  };
};
