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

  const blockingFiles = unresolvedFiles.filter((filePath) => !AUTO_RESOLVABLE_DOC_PATHS.includes(filePath));
  if (blockingFiles.length > 0) {
    return {
      resolved: false,
      resolvedFiles: [],
      blockingFiles,
      unresolvedFiles,
    };
  }

  const resolvedFiles = [];
  for (const filePath of unresolvedFiles) {
    if (filePath === TASK_HISTORY_PATH) {
      regenerateTaskHistory();
    } else {
      const ours = readStageFile(repoRoot, 2, filePath);
      const theirs = readStageFile(repoRoot, 3, filePath);
      if (typeof ours !== "string" || typeof theirs !== "string") {
        throw new Error(`Не удалось прочитать conflict stages для ${filePath}.`);
      }
      const merged = mergeAppendOnlyMarkdown({ ours, theirs });
      const resolvedPath = path.join(repoRoot, filePath);
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
      fs.writeFileSync(resolvedPath, merged, "utf8");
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
