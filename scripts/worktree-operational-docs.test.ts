import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it } from "vitest";

import {
  OPERATIONAL_ARTIFACT_FILES,
  assertMainOperationalAutoCommitFiles,
  assertMainOperationalAutoCommitDiff,
  captureTopLevelDocArtifacts,
  captureCodexMemoryArtifacts,
  captureOperationalDocs,
  reconcilePostCommitOperationalResidue,
  reopenPublishedRecoveryState,
  mergeCodexMemoryArtifacts,
  markOperationalArtifactsSynced,
  resolveOperationalArtifactPaths,
  syncOperationalDocs,
} from "./worktree-operational-docs.mjs";

const tempRoots: string[] = [];

const runCommand = (cwd: string, command: string, args: string[]) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed: ${result.error?.message || result.stderr || `exit ${String(result.status)}`}`,
    );
  }
  return result.stdout.trim();
};

const writeBaseOperationalDocs = (repoRoot: string) => {
  const docsDir = path.join(repoRoot, "Docs");
  fs.mkdirSync(docsDir, { recursive: true });
  fs.mkdirSync(path.join(repoRoot, "src"), { recursive: true });
  fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'base';\n", "utf8");
  fs.writeFileSync(
    path.join(repoRoot, "Docs", "qa-implementation-log.md"),
    [
      "# QA implementation log",
      "",
      "## 2026-03-01 10:00 MSK — Base",
      "- value: base",
      "",
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(
    path.join(repoRoot, "Docs", "triz-usage-log.md"),
    [
      "# TRIZ Usage Log",
      "",
      "## 2026-03-01 10:00:00 — TRIZ_TRIGGER",
      "- Task ID: base-task",
      "- Summary: base",
      "",
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(
    path.join(repoRoot, "CODEX_MEMORY.md"),
    [
      "# CODEX Project Memory",
      "",
      "Intro",
      "",
      "## Hard Rules",
      "",
      "- keep base",
      "",
      "## Learned Rules",
      "",
      "Template:",
      "- Date:",
      "",
      "Entries:",
      "- 2026-03-01",
      "  - Context: base learned",
      "",
      "## Project Notes",
      "",
      "Template:",
      "- Date:",
      "",
      "Entries:",
      "- 2026-03-01",
      "  - Task: base project note",
      "",
    ].join("\n"),
    "utf8",
  );
};

const prependMemoryEntry = (content: string, sectionHeading: string, entry: string) => {
  const marker = `## ${sectionHeading}\n\nTemplate:\n- Date:\n\nEntries:\n`;
  return content.replace(marker, `${marker}${entry.trim()}\n\n`);
};

afterEach(() => {
  for (const rootPath of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(rootPath, { recursive: true, force: true });
  }
});

describe("worktree-operational-docs helpers", () => {
  it("rejects reordered existing operational sections", () => {
    const result = captureTopLevelDocArtifacts({
      baseContent: "# Log\n\n## A\n- a\n\n## B\n- b\n",
      currentContent: "# Log\n\n## B\n- b\n\n## A\n- a\n",
      fileLabel: "Docs/log.md",
    });
    expect(result.issues).toContain(
      "Docs/log.md: изменен порядок существующих sections; разрешены только новые append-only sections.",
    );
  });

  it("captures only CODEX_MEMORY learned/project entries and rejects hard-rule edits", () => {
    const base = [
      "# CODEX Project Memory",
      "",
      "Intro",
      "",
      "## Hard Rules",
      "",
      "- keep base",
      "",
      "## Learned Rules",
      "",
      "Template:",
      "- Date:",
      "",
      "Entries:",
      "- 2026-03-01",
      "  - Context: base learned",
      "",
      "## Project Notes",
      "",
      "Template:",
      "- Date:",
      "",
      "Entries:",
      "- 2026-03-01",
      "  - Task: base project note",
      "",
    ].join("\n");
    const current = base
      .replace("- keep base", "- keep changed")
    ;
    const currentWithLearned = prependMemoryEntry(current, "Learned Rules", "- 2026-04-01\n  - Context: new learned");
    const currentWithProject = prependMemoryEntry(currentWithLearned, "Project Notes", "- 2026-04-01\n  - Task: new note");

    const captured = captureCodexMemoryArtifacts({
      baseContent: base,
      currentContent: currentWithProject,
    });

    expect(captured.issues).toContain("CODEX_MEMORY.md: секция Hard Rules изменена вне разрешенного auto-sync.");
    expect(captured.artifacts[OPERATIONAL_ARTIFACT_FILES.memoryLearned]).toContain("2026-04-01");
    expect(captured.artifacts[OPERATIONAL_ARTIFACT_FILES.memoryNotes]).toContain("2026-04-01");
  });

  it("merges CODEX_MEMORY artifacts by prepending unique new entries", () => {
    const current = [
      "# CODEX Project Memory",
      "",
      "Intro",
      "",
      "## Hard Rules",
      "",
      "- keep base",
      "",
      "## Learned Rules",
      "",
      "Template:",
      "- Date:",
      "",
      "Entries:",
      "- 2026-03-01",
      "  - Context: base learned",
      "",
      "## Project Notes",
      "",
      "Template:",
      "- Date:",
      "",
      "Entries:",
      "- 2026-03-01",
      "  - Task: base project note",
      "",
    ].join("\n");

    const merged = mergeCodexMemoryArtifacts({
      currentContent: current,
      learnedContent: [
        "- 2026-04-01",
        "  - Context: new learned",
        "",
      ].join("\n"),
      notesContent: [
        "- 2026-04-01",
        "  - Task: new note",
        "",
      ].join("\n"),
    });

    expect(merged).toContain("- 2026-04-01\n  - Context: new learned\n\n- 2026-03-01");
    expect(merged).toContain("- 2026-04-01\n  - Task: new note\n\n- 2026-03-01");
  });

  it("captures and syncs a log larger than Git's default subprocess buffer without losing history", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-docs-large-"));
    tempRoots.push(repoRoot);
    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    const qaPath = path.join(repoRoot, "Docs", "qa-implementation-log.md");
    const base = `${fs.readFileSync(qaPath, "utf8")}\n## Large historical section\n${"Ж".repeat(600_000)}\n`;
    expect(Buffer.byteLength(base)).toBeGreaterThan(1024 * 1024);
    fs.writeFileSync(qaPath, base);
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "large baseline"]);
    const startedSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);
    const commonDir = path.join(repoRoot, ".git");
    const state = { taskId: "large-log", startedSha, baseRef: "main" };
    fs.appendFileSync(qaPath, "\n## New task entry\n- preserved update\n");

    const result = captureOperationalDocs({ repoRoot, commonDir, state });

    expect(result.hasArtifacts).toBe(true);
    expect(fs.readFileSync(qaPath, "utf8") === base).toBe(true);
    const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);
    expect(fs.readFileSync(artifactPaths.qaLog, "utf8")).toContain("preserved update");
    expect(fs.readFileSync(artifactPaths.qaLog, "utf8")).not.toContain("Large historical section");
    syncOperationalDocs({ repoRoot, commonDir, state });
    const synced = fs.readFileSync(qaPath, "utf8");
    expect(synced.includes("Ж".repeat(600_000))).toBe(true);
    expect(synced).toContain("preserved update");
  });

  it("captures, restores and syncs a committed multibyte QA document above the subprocess buffer limit", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-docs-large-"));
    tempRoots.push(repoRoot);
    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    const qaPath = path.join(repoRoot, "Docs", "qa-implementation-log.md");
    const baseContent = fs.readFileSync(qaPath, "utf8").replace("- value: base", `- value: ${"Ж😀".repeat(200_000)}`);
    expect(Buffer.byteLength(baseContent)).toBeGreaterThan(1024 * 1024);
    fs.writeFileSync(qaPath, baseContent, "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "large base"]);
    const startedSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);
    const commonDir = path.join(repoRoot, ".git");
    runCommand(repoRoot, "git", ["checkout", "-b", "codex/large-doc"]);
    const newSection = "## 2026-04-01 12:00 MSK — Новая запись 😀\n- value: byte-exact";
    const currentContent = baseContent.replace("\n\n## ", `\n\n${newSection}\n\n## `);
    fs.writeFileSync(qaPath, currentContent, "utf8");
    const state = { taskId: "large-doc", startedSha, baseRef: "main" };

    const captured = captureOperationalDocs({ repoRoot, commonDir, state });

    expect(captured.hasArtifacts).toBe(true);
    expect(fs.readFileSync(qaPath)).toEqual(Buffer.from(baseContent));
    const artifacts = resolveOperationalArtifactPaths(commonDir, state.taskId);
    expect(fs.readFileSync(artifacts.qaLog)).toEqual(Buffer.from(`${newSection}\n`));
    runCommand(repoRoot, "git", ["checkout", "main"]);
    expect(syncOperationalDocs({ repoRoot, commonDir, state }).changedFiles).toEqual(["Docs/qa-implementation-log.md"]);
    expect(fs.readFileSync(qaPath)).toEqual(Buffer.from(currentContent));
  });

  it("captures shared operational docs into runtime artifacts and restores task tree before commit", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-docs-capture-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    fs.writeFileSync(path.join(repoRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts", "tmp/qa-next-runs/preview-*/types/**/*.ts"],
    }, null, 2) + "\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    const startedSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "codex/task-operational"]);

    fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'task';\n", "utf8");
    fs.writeFileSync(path.join(repoRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        "tmp/qa-next-runs/preview-*/types/**/*.ts",
        "tmp/qa-next-runs/preview-task/types/**/*.ts",
        "tmp/qa-next-runs/preview-task/dev/types/**/*.ts",
      ],
    }, null, 2) + "\n", "utf8");

    const qaPath = path.join(repoRoot, "Docs", "qa-implementation-log.md");
    fs.writeFileSync(
      qaPath,
      [
        "# QA implementation log",
        "",
        "## 2026-04-01 12:00 MSK — Task",
        "- value: task",
        "",
        "## 2026-03-01 10:00 MSK — Base",
        "- value: base",
        "",
      ].join("\n"),
      "utf8",
    );

    const trizPath = path.join(repoRoot, "Docs", "triz-usage-log.md");
    fs.writeFileSync(
      trizPath,
      [
        "# TRIZ Usage Log",
        "",
        "## 2026-04-01 12:00:00 — TRIZ_TRIGGER",
        "- Task ID: task-operational",
        "- Summary: task",
        "",
        "## 2026-03-01 10:00:00 — TRIZ_TRIGGER",
        "- Task ID: base-task",
        "- Summary: base",
        "",
      ].join("\n"),
      "utf8",
    );

    const memoryPath = path.join(repoRoot, "CODEX_MEMORY.md");
    fs.writeFileSync(
      memoryPath,
      prependMemoryEntry(
        prependMemoryEntry(
          fs.readFileSync(memoryPath, "utf8"),
          "Learned Rules",
          "- 2026-04-01\n  - Context: task learned",
        ),
        "Project Notes",
        "- 2026-04-01\n  - Task: task project note",
      ),
      "utf8",
    );

    const commonDirRaw = runCommand(repoRoot, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(repoRoot, commonDirRaw);
    const state = {
      taskId: "task-operational",
      startedSha,
      baseRef: "main",
      operationalArtifactsVersion: 1,
      operationalSyncStatus: "none",
      operationalSyncedAt: null,
      operationalArtifactHashes: {},
    };

    const result = captureOperationalDocs({
      repoRoot,
      commonDir,
      state,
    });

    expect(result.hasArtifacts).toBe(true);
    expect(result.normalizedFiles).toEqual([
      "Docs/qa-implementation-log.md",
      "Docs/triz-usage-log.md",
      "CODEX_MEMORY.md",
      "tsconfig.json",
    ]);

    const qaBase = runCommand(repoRoot, "git", ["show", `${startedSha}:Docs/qa-implementation-log.md`]);
    const trizBase = runCommand(repoRoot, "git", ["show", `${startedSha}:Docs/triz-usage-log.md`]);
    const memoryBase = runCommand(repoRoot, "git", ["show", `${startedSha}:CODEX_MEMORY.md`]);

    expect(fs.readFileSync(qaPath, "utf8").trim()).toBe(qaBase.trim());
    expect(fs.readFileSync(trizPath, "utf8").trim()).toBe(trizBase.trim());
    expect(fs.readFileSync(memoryPath, "utf8").trim()).toBe(memoryBase.trim());
    expect(fs.readFileSync(path.join(repoRoot, "tsconfig.json"), "utf8")).not.toContain("preview-task");
    expect(fs.readFileSync(path.join(repoRoot, "src", "feature.ts"), "utf8")).toContain("task");

    const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);
    expect(fs.readFileSync(artifactPaths.qaLog, "utf8")).toContain("2026-04-01 12:00 MSK");
    expect(fs.readFileSync(artifactPaths.trizLog, "utf8")).toContain("task-operational");
    expect(fs.readFileSync(artifactPaths.memoryLearned, "utf8")).toContain("task learned");
    expect(fs.readFileSync(artifactPaths.memoryNotes, "utf8")).toContain("task project note");

    fs.rmSync(artifactPaths.trizLog);
    expect(() => syncOperationalDocs({ repoRoot, commonDir, state })).toThrow(
      /Operational artifact integrity check failed: file\/hash set mismatch/,
    );
  });

  it("captures only late operational residue relative to commitSha", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-docs-post-commit-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);
    const startedSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/post-commit"]);
    const qaPath = path.join(repoRoot, "Docs", "qa-implementation-log.md");
    fs.writeFileSync(
      qaPath,
      fs.readFileSync(qaPath, "utf8").replace(
        "## 2026-03-01 10:00 MSK — Base",
        "## 2026-04-01 11:00 MSK — Committed task\n- value: committed\n\n## 2026-03-01 10:00 MSK — Base",
      ),
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "task commit"]);
    const commitSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);

    const trizPath = path.join(repoRoot, "Docs", "triz-usage-log.md");
    fs.writeFileSync(
      trizPath,
      fs.readFileSync(trizPath, "utf8").replace(
        "## 2026-03-01 10:00:00 — TRIZ_TRIGGER",
        "## 2026-04-01 12:00:00 — TRIZ_TRIGGER\n- Task ID: post-commit\n- Summary: late QA\n\n## 2026-03-01 10:00:00 — TRIZ_TRIGGER",
      ),
      "utf8",
    );

    const commonDirRaw = runCommand(repoRoot, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(repoRoot, commonDirRaw);
    const state = {
      taskId: "post-commit",
      startedSha,
      commitSha,
      operationalSyncStatus: "none",
      operationalArtifactHashes: {},
    };

    const result = captureOperationalDocs({ repoRoot, commonDir, state });
    const artifactPaths = resolveOperationalArtifactPaths(commonDir, state.taskId);

    expect(result.baselineRef).toBe(commitSha);
    expect(result.capturePhase).toBe("post_commit");
    expect(fs.readFileSync(artifactPaths.trizLog, "utf8")).toContain("late QA");
    expect(fs.existsSync(artifactPaths.qaLog)).toBe(false);
    expect(fs.readFileSync(qaPath, "utf8")).toContain("Committed task");
    expect(fs.readFileSync(trizPath, "utf8")).not.toContain("late QA");
  });

  it("blocks post-commit capture when commitSha is unavailable", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-docs-invalid-commit-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);
    const startedSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);
    const commonDirRaw = runCommand(repoRoot, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(repoRoot, commonDirRaw);

    expect(() => captureOperationalDocs({
      repoRoot,
      commonDir,
      state: {
        taskId: "invalid-post-commit",
        startedSha,
        commitSha: "deadbeef",
      },
    })).toThrow(/commitSha.*недоступен/);
  });

  it("reconciles operational and preview-only residue but reports ordinary blockers", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-residue-reconcile-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    fs.writeFileSync(path.join(repoRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts", "tmp/qa-next-runs/preview-*/types/**/*.ts"],
    }, null, 2) + "\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);
    const commitSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);
    const commonDirRaw = runCommand(repoRoot, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(repoRoot, commonDirRaw);

    fs.writeFileSync(path.join(repoRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        "tmp/qa-next-runs/preview-*/types/**/*.ts",
        "tmp/qa-next-runs/preview-task/types/**/*.ts",
      ],
    }, null, 2) + "\n", "utf8");
    fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'dirty';\n", "utf8");

    const result = reconcilePostCommitOperationalResidue({
      repoRoot,
      commonDir,
      state: { taskId: "reconcile", commitSha },
    });

    expect(result.normalizedFiles).toContain("tsconfig.json");
    expect(result.blockingFiles).toEqual(["src/feature.ts"]);
    expect(fs.readFileSync(path.join(repoRoot, "tsconfig.json"), "utf8")).not.toContain("preview-task");

    expect(() => reconcilePostCommitOperationalResidue({
      repoRoot,
      commonDir,
      state: { taskId: "wrong-branch", branch: "codex/other", commitSha },
    })).toThrow(/branch mismatch: expected codex\/other, got main/);
  });

  it("allows main auto-commit only for operational snapshots and task history", () => {
    expect(() => assertMainOperationalAutoCommitFiles([
      "Docs/qa-implementation-log.md",
      "Docs/triz-usage-log.md",
      "Docs/task-history.md",
      "CODEX_MEMORY.md",
    ])).not.toThrow();
    expect(() => assertMainOperationalAutoCommitFiles([
      "Docs/task-history.md",
      "scripts/worktree-finish-core.mjs",
    ])).toThrow(/scripts\/worktree-finish-core\.mjs/);
  });

  it("reopens published recovery from pending artifact state without a worktree", () => {
    const pendingState = {
      mainPublishStatus: "done",
      mainPublishedAt: "2026-04-01 12:00:00",
      operationalSyncStatus: "captured",
      operationalArtifactHashes: { "triz.md": "hash" },
    };
    expect(reopenPublishedRecoveryState(pendingState)).toBe(true);
    expect(pendingState.mainPublishStatus).toBeNull();
    expect(pendingState.mainPublishedAt).toBeNull();
    expect(reopenPublishedRecoveryState(pendingState)).toBe(false);
  });

  it("blocks main auto-commit when CODEX_MEMORY changes outside append-only sections", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-main-allowlist-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    const memoryPath = path.join(repoRoot, "CODEX_MEMORY.md");
    fs.writeFileSync(
      memoryPath,
      fs.readFileSync(memoryPath, "utf8").replace("- keep base", "- changed hard rule"),
      "utf8",
    );
    expect(() => assertMainOperationalAutoCommitDiff({
      repoRoot,
      filePaths: ["CODEX_MEMORY.md"],
    })).toThrow(/Hard Rules/);

    runCommand(repoRoot, "git", ["restore", "CODEX_MEMORY.md"]);
    fs.writeFileSync(
      memoryPath,
      prependMemoryEntry(
        fs.readFileSync(memoryPath, "utf8"),
        "Learned Rules",
        "- 2026-04-02\n  - Context: safe append",
      ),
      "utf8",
    );
    expect(() => assertMainOperationalAutoCommitDiff({
      repoRoot,
      filePaths: ["CODEX_MEMORY.md"],
    })).not.toThrow();
  });

  it("syncs operational artifacts from two task branches into one main snapshot without merge conflicts", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "operational-docs-sync-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    writeBaseOperationalDocs(repoRoot);
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);
    const commonDirRaw = runCommand(repoRoot, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(repoRoot, commonDirRaw);

    const makeTask = (branchName: string, taskId: string, codeValue: string, qaLabel: string) => {
      runCommand(repoRoot, "git", ["checkout", "main"]);
      const startedSha = runCommand(repoRoot, "git", ["rev-parse", "HEAD"]);
      runCommand(repoRoot, "git", ["checkout", "-b", branchName]);

      fs.writeFileSync(path.join(repoRoot, "src", `feature-${codeValue}.ts`), `export const feature${codeValue} = '${qaLabel}';\n`, "utf8");
      fs.writeFileSync(
        path.join(repoRoot, "Docs", "qa-implementation-log.md"),
        [
          "# QA implementation log",
          "",
          `## 2026-04-01 12:0${codeValue} MSK — ${qaLabel}`,
          `- value: ${qaLabel}`,
          "",
          "## 2026-03-01 10:00 MSK — Base",
          "- value: base",
          "",
        ].join("\n"),
        "utf8",
      );
      fs.writeFileSync(
        path.join(repoRoot, "Docs", "triz-usage-log.md"),
        [
          "# TRIZ Usage Log",
          "",
          `## 2026-04-01 12:0${codeValue}:00 — TRIZ_TRIGGER`,
          `- Task ID: ${taskId}`,
          `- Summary: ${qaLabel}`,
          "",
          "## 2026-03-01 10:00:00 — TRIZ_TRIGGER",
          "- Task ID: base-task",
          "- Summary: base",
          "",
        ].join("\n"),
        "utf8",
      );

      const memoryPath = path.join(repoRoot, "CODEX_MEMORY.md");
      fs.writeFileSync(
        memoryPath,
        prependMemoryEntry(
          prependMemoryEntry(
            fs.readFileSync(memoryPath, "utf8"),
            "Learned Rules",
            `- 2026-04-0${codeValue}\n  - Context: learned ${qaLabel}`,
          ),
          "Project Notes",
          `- 2026-04-0${codeValue}\n  - Task: note ${qaLabel}`,
        ),
        "utf8",
      );

      const state = {
        taskId,
        startedSha,
        baseRef: "main",
        operationalArtifactsVersion: 1,
        operationalSyncStatus: "none",
        operationalSyncedAt: null,
        operationalArtifactHashes: {},
      };
      captureOperationalDocs({
        repoRoot,
        commonDir,
        state,
      });

      runCommand(repoRoot, "git", ["add", "-A"]);
      runCommand(repoRoot, "git", ["commit", "-m", `task ${qaLabel}`]);
      return state;
    };

    const stateA = makeTask("codex/task-a", "task-a", "1", "Task A");
    const stateB = makeTask("codex/task-b", "task-b", "2", "Task B");

    runCommand(repoRoot, "git", ["checkout", "main"]);
    runCommand(repoRoot, "git", ["merge", "--no-ff", "codex/task-a", "-m", "merge task a"]);
    const syncA = syncOperationalDocs({
      repoRoot,
      commonDir,
      state: stateA,
    });
    expect(syncA.changedFiles).toContain("Docs/qa-implementation-log.md");
    expect(stateA.operationalSyncStatus).toBe("applied");
    runCommand(repoRoot, "git", ["add", "-A"]);
    runCommand(repoRoot, "git", ["commit", "-m", "sync task a artifacts"]);
    markOperationalArtifactsSynced({ state: stateA });
    expect(stateA.operationalSyncStatus).toBe("synced");

    runCommand(repoRoot, "git", ["merge", "--no-ff", "codex/task-b", "-m", "merge task b"]);
    const syncB = syncOperationalDocs({
      repoRoot,
      commonDir,
      state: stateB,
    });
    expect(syncB.changedFiles).toContain("Docs/qa-implementation-log.md");

    const qaLog = fs.readFileSync(path.join(repoRoot, "Docs", "qa-implementation-log.md"), "utf8");
    const trizLog = fs.readFileSync(path.join(repoRoot, "Docs", "triz-usage-log.md"), "utf8");
    const memory = fs.readFileSync(path.join(repoRoot, "CODEX_MEMORY.md"), "utf8");

    expect(qaLog).toContain("Task A");
    expect(qaLog).toContain("Task B");
    expect(trizLog).toContain("task-a");
    expect(trizLog).toContain("task-b");
    expect(memory).toContain("learned Task A");
    expect(memory).toContain("learned Task B");
    expect(memory).toContain("note Task A");
    expect(memory).toContain("note Task B");
  });
});
