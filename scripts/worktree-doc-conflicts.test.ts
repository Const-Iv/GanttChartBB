import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it } from "vitest";

import {
  isAutoResolvableConflictByContents,
  mergeAppendOnlyMarkdown,
  normalizeLegacyPreviewTsconfig,
  normalizePreviewOnlyTsconfigWorktree,
  resolveAutoResolvableDocConflicts,
} from "./worktree-doc-conflicts.mjs";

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
};

afterEach(() => {
  for (const tempRoot of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

describe("worktree-doc-conflicts helpers", () => {
  it("normalizes legacy preview tsconfig entries to wildcard includes only", () => {
    const normalized = normalizeLegacyPreviewTsconfig([
      "{",
      "  \"include\": [",
      "    \"next-env.d.ts\",",
      "    \"tmp/qa-next-runs/preview-task-a/types/**/*.ts\",",
      "    \"tmp/qa-next-runs/preview-task-a/dev/types/**/*.ts\",",
      "    \"tmp/qa-next-runs/preview-*/types/**/*.ts\"",
      "  ]",
      "}",
      "",
    ].join("\n"));

    expect(normalized).toContain("\"tmp/qa-next-runs/preview-*/types/**/*.ts\"");
    expect(normalized).toContain("\"tmp/qa-next-runs/preview-*/dev/types/**/*.ts\"");
    expect(normalized).not.toContain("preview-task-a/types");
    expect(normalized).not.toContain("preview-task-a/dev/types");
  });

  it("recognizes legacy preview tsconfig conflict as auto-resolvable only when normalized configs match", () => {
    const matchingConflict = isAutoResolvableConflictByContents({
      filePath: "tsconfig.json",
      ours: [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-task-a/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-task-a/dev/types/**/*.ts\"",
        "  ]",
        "}",
      ].join("\n"),
      theirs: [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-task-b/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-task-b/dev/types/**/*.ts\"",
        "  ]",
        "}",
      ].join("\n"),
    });
    expect(matchingConflict).toBe(true);

    const blockingConflict = isAutoResolvableConflictByContents({
      filePath: "tsconfig.json",
      ours: [
        "{",
        "  \"compilerOptions\": {",
        "    \"strict\": true",
        "  },",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-task-a/types/**/*.ts\"",
        "  ]",
        "}",
      ].join("\n"),
      theirs: [
        "{",
        "  \"compilerOptions\": {",
        "    \"strict\": false",
        "  },",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-task-b/types/**/*.ts\"",
        "  ]",
        "}",
      ].join("\n"),
    });
    expect(blockingConflict).toBe(false);
  });

  it("restores exact committed tsconfig only when drift is preview-only", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "preview-tsconfig-worktree-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    const tsconfigPath = path.join(repoRoot, "tsconfig.json");
    const committed = JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        "tmp/qa-next-runs/preview-*/types/**/*.ts",
        "tmp/qa-next-runs/preview-old/types/**/*.ts",
      ],
    }, null, 2) + "\n";
    fs.writeFileSync(tsconfigPath, committed, "utf8");
    runCommand(repoRoot, "git", ["add", "tsconfig.json"]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);
    const baselineRef = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).stdout.trim();

    fs.writeFileSync(tsconfigPath, JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        "tmp/qa-next-runs/preview-*/types/**/*.ts",
        "tmp/qa-next-runs/preview-task/types/**/*.ts",
      ],
    }, null, 2) + "\n", "utf8");
    expect(normalizePreviewOnlyTsconfigWorktree({ repoRoot, baselineRef }).normalized).toBe(true);
    expect(fs.readFileSync(tsconfigPath, "utf8")).toBe(JSON.stringify({
      compilerOptions: { strict: true },
      include: ["next-env.d.ts", "tmp/qa-next-runs/preview-*/types/**/*.ts"],
    }, null, 2) + "\n");

    fs.writeFileSync(tsconfigPath, committed.replace("\"strict\": true", "\"strict\": false"), "utf8");
    expect(normalizePreviewOnlyTsconfigWorktree({ repoRoot, baselineRef }).normalized).toBe(false);
    expect(fs.readFileSync(tsconfigPath, "utf8")).toContain("\"strict\": false");

    fs.writeFileSync(tsconfigPath, JSON.stringify({
      compilerOptions: { strict: true },
      include: [
        "next-env.d.ts",
        "next-env.d.ts",
        "tmp/qa-next-runs/preview-*/types/**/*.ts",
        "tmp/qa-next-runs/preview-task/types/**/*.ts",
      ],
    }, null, 2) + "\n", "utf8");
    expect(normalizePreviewOnlyTsconfigWorktree({ repoRoot, baselineRef }).normalized).toBe(false);
    expect(fs.readFileSync(tsconfigPath, "utf8").match(/next-env\.d\.ts/g)).toHaveLength(2);

    const formattingOnly = JSON.stringify(JSON.parse(committed));
    fs.writeFileSync(tsconfigPath, formattingOnly, "utf8");
    expect(normalizePreviewOnlyTsconfigWorktree({ repoRoot, baselineRef }).normalized).toBe(false);
    expect(fs.readFileSync(tsconfigPath, "utf8")).toBe(formattingOnly);
  });

  it("merges append-only markdown sections without duplicating blocks", () => {
    const merged = mergeAppendOnlyMarkdown({
      ours: [
        "# Log",
        "",
        "## 2026-03-13 12:00:00 — Entry A",
        "- value: A",
      ].join("\n"),
      theirs: [
        "# Log",
        "",
        "## 2026-03-13 12:00:00 — Entry A",
        "- value: A",
        "",
        "## 2026-03-13 12:10:00 — Entry B",
        "- value: B",
      ].join("\n"),
    });

    expect(merged).toContain("Entry A");
    expect(merged).toContain("Entry B");
    expect(merged.match(/Entry A/g)).toHaveLength(1);
  });

  it("auto-resolves docs-only merge conflicts and blocks CODEX_MEMORY conflicts", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "doc-conflicts-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(repoRoot, "Docs"), { recursive: true });
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-implementation-log.md"),
      ["# QA Log", "", "## 2026-03-13 12:00:00 — Main", "- value: main"].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(repoRoot, "CODEX_MEMORY.md"),
      "# Memory\n\nmain\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/docs-conflict"]);
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-implementation-log.md"),
      ["# QA Log", "", "## 2026-03-13 12:05:00 — Branch", "- value: branch"].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(repoRoot, "CODEX_MEMORY.md"),
      "# Memory\n\nbranch\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "branch update"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-implementation-log.md"),
      ["# QA Log", "", "## 2026-03-13 12:10:00 — Main Later", "- value: main-later"].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(repoRoot, "CODEX_MEMORY.md"),
      "# Memory\n\nmain-later\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "main update"]);

    const mergeResult = spawnSync("git", ["merge", "--no-ff", "codex/docs-conflict"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(mergeResult.status).not.toBe(0);

    const blocked = resolveAutoResolvableDocConflicts({
      repoRoot,
      regenerateTaskHistory: () => {},
    });
    expect(blocked.resolved).toBe(false);
    expect(blocked.blockingFiles).toContain("CODEX_MEMORY.md");

    runCommand(repoRoot, "git", ["merge", "--abort"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(
      path.join(repoRoot, "CODEX_MEMORY.md"),
      "# Memory\n\nshared\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "CODEX_MEMORY.md"]);
    runCommand(repoRoot, "git", ["commit", "-m", "main memory shared"]);

    runCommand(repoRoot, "git", ["checkout", "codex/docs-conflict"]);
    fs.writeFileSync(
      path.join(repoRoot, "CODEX_MEMORY.md"),
      "# Memory\n\nshared\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "CODEX_MEMORY.md"]);
    runCommand(repoRoot, "git", ["commit", "-m", "branch memory shared"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    const docsOnlyMerge = spawnSync("git", ["merge", "--no-ff", "codex/docs-conflict"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(docsOnlyMerge.status).not.toBe(0);

    const resolved = resolveAutoResolvableDocConflicts({
      repoRoot,
      regenerateTaskHistory: () => {},
    });
    expect(resolved.resolved).toBe(true);
    expect(resolved.resolvedFiles).toContain("Docs/qa-implementation-log.md");
  });

  it("auto-resolves legacy preview tsconfig merge conflicts to wildcard includes", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "doc-conflicts-tsconfig-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    fs.writeFileSync(
      path.join(repoRoot, "tsconfig.json"),
      [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-main/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-main/dev/types/**/*.ts\"",
        "  ]",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/preview-conflict"]);
    fs.writeFileSync(
      path.join(repoRoot, "tsconfig.json"),
      [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-branch/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-branch/dev/types/**/*.ts\"",
        "  ]",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "branch tsconfig"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(
      path.join(repoRoot, "tsconfig.json"),
      [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-main-updated/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-main-updated/dev/types/**/*.ts\"",
        "  ]",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "main tsconfig"]);

    const mergeResult = spawnSync("git", ["merge", "--no-ff", "codex/preview-conflict"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(mergeResult.status).not.toBe(0);

    const resolved = resolveAutoResolvableDocConflicts({
      repoRoot,
      regenerateTaskHistory: () => {},
    });
    expect(resolved.resolved).toBe(true);
    expect(resolved.resolvedFiles).toContain("tsconfig.json");

    const mergedTsconfig = fs.readFileSync(path.join(repoRoot, "tsconfig.json"), "utf8");
    expect(mergedTsconfig).toContain("\"tmp/qa-next-runs/preview-*/types/**/*.ts\"");
    expect(mergedTsconfig).toContain("\"tmp/qa-next-runs/preview-*/dev/types/**/*.ts\"");
    expect(mergedTsconfig).not.toContain("preview-main-updated");
    expect(mergedTsconfig).not.toContain("preview-branch");
  });
});
