import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it } from "vitest";

import { detectExistingMainMergeState } from "./worktree-main-merge-state.mjs";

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

const createRepo = () => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "merge-state-"));
  tempRoots.push(repoRoot);

  runCommand(repoRoot, "git", ["init"]);
  runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
  runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
  runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

  fs.mkdirSync(path.join(repoRoot, "Docs"), { recursive: true });
  fs.mkdirSync(path.join(repoRoot, "src"), { recursive: true });
  fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'base';\n", "utf8");
  fs.writeFileSync(path.join(repoRoot, "Docs", "qa-implementation-log.md"), "# QA implementation log\n\n## base\n- value: base\n", "utf8");
  runCommand(repoRoot, "git", ["add", "."]);
  runCommand(repoRoot, "git", ["commit", "-m", "init"]);

  return repoRoot;
};

afterEach(() => {
  for (const repoRoot of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(repoRoot, { recursive: true, force: true });
  }
});

describe("worktree-main-merge-state", () => {
  it("detects ready-to-commit merge state for the expected task branch", () => {
    const repoRoot = createRepo();

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/task-ready"]);
    fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'task';\n", "utf8");
    runCommand(repoRoot, "git", ["commit", "-am", "task"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    runCommand(repoRoot, "git", ["merge", "--no-ff", "--no-commit", "codex/task-ready"]);

    const detected = detectExistingMainMergeState({
      repoRoot,
      expectedSourceRefs: ["codex/task-ready"],
    });

    expect(detected.status).toBe("ready_to_commit");
    expect(detected.matchingSourceRef).toBe("codex/task-ready");
    expect(detected.unresolvedFiles).toEqual([]);
  });

  it("detects docs-only conflicts for the expected task branch", () => {
    const repoRoot = createRepo();

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/task-docs"]);
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-implementation-log.md"),
      "# QA implementation log\n\n## branch\n- value: branch\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "branch docs"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-implementation-log.md"),
      "# QA implementation log\n\n## main\n- value: main\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "main docs"]);

    const merge = spawnSync("git", ["merge", "--no-ff", "codex/task-docs"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(merge.status).not.toBe(0);

    const detected = detectExistingMainMergeState({
      repoRoot,
      expectedSourceRefs: ["codex/task-docs"],
    });

    expect(detected.status).toBe("docs_only_conflicts");
    expect(detected.autoResolvableFiles).toEqual(["Docs/qa-implementation-log.md"]);
    expect(detected.blockingFiles).toEqual([]);
  });

  it("detects foreign merge state and blocking files", () => {
    const repoRoot = createRepo();

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/task-other"]);
    fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'other';\n", "utf8");
    runCommand(repoRoot, "git", ["commit", "-am", "other"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(path.join(repoRoot, "src", "feature.ts"), "export const feature = 'main';\n", "utf8");
    runCommand(repoRoot, "git", ["commit", "-am", "main"]);

    const merge = spawnSync("git", ["merge", "--no-ff", "codex/task-other"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(merge.status).not.toBe(0);

    const detected = detectExistingMainMergeState({
      repoRoot,
      expectedSourceRefs: ["codex/task-current"],
    });

    expect(detected.status).toBe("foreign_merge");
    expect(detected.blockingFiles).toEqual(["src/feature.ts"]);
    expect(detected.matchingSourceRef).toBeNull();
  });

  it("treats legacy preview tsconfig conflicts as auto-resolvable merge state", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "merge-state-tsconfig-"));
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

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/task-tsconfig"]);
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

    const merge = spawnSync("git", ["merge", "--no-ff", "codex/task-tsconfig"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(merge.status).not.toBe(0);

    const detected = detectExistingMainMergeState({
      repoRoot,
      expectedSourceRefs: ["codex/task-tsconfig"],
    });

    expect(detected.status).toBe("docs_only_conflicts");
    expect(detected.autoResolvableFiles).toEqual(["tsconfig.json"]);
    expect(detected.blockingFiles).toEqual([]);
  });
});
