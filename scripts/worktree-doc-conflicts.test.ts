import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it } from "vitest";

import {
  mergeAppendOnlyMarkdown,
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
});
