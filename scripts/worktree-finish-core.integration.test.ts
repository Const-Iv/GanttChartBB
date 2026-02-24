import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { pullMainWithTaskHistoryNormalization } from "./worktree-finish-core.mjs";
import { TASK_HISTORY_PATH } from "./worktree-task-utils.mjs";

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

afterEach(() => {
  for (const rootPath of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(rootPath, { recursive: true, force: true });
  }
});

describe("worktree-finish-core main normalization integration", () => {
  it("clears legacy dirty task-history before pull and keeps main clean", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-integration-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);

    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    const historyPath = path.join(localRepo, TASK_HISTORY_PATH);
    fs.mkdirSync(path.dirname(historyPath), { recursive: true });
    fs.writeFileSync(historyPath, "# Task History\n\ninitial\n", "utf8");

    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "init"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);

    fs.appendFileSync(historyPath, "\nlegacy-dirty-change\n", "utf8");
    const dirtyBefore = runCommand(localRepo, "git", ["status", "--porcelain"]);
    expect(dirtyBefore).toContain(TASK_HISTORY_PATH);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);

    pullMainWithTaskHistoryNormalization({
      repoRoot: localRepo,
      commonDir,
      blockingMessagePrefix: "integration",
    });

    const dirtyAfter = runCommand(localRepo, "git", ["status", "--porcelain"]);
    expect(dirtyAfter).toBe("");

    const legacyDir = path.join(commonDir, "codex-task-pipeline", "history", "legacy");
    expect(fs.existsSync(legacyDir)).toBe(true);
    const archived = fs.readdirSync(legacyDir).filter((fileName) => fileName.endsWith(".md"));
    expect(archived.length).toBeGreaterThan(0);
  });
});
