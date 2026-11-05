import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";

const roots: string[] = [];
const command = (cwd: string, executable: string, args: string[]) => {
  const result = spawnSync(executable, args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  return result.stdout.trim();
};
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });

describe("native publication retry", () => {
  it.each([
    ["worktree-finish-core.mjs", false, false], ["worktree-merge-main.mjs", false, false],
    ["worktree-finish-core.mjs", true, false], ["worktree-merge-main.mjs", true, false],
    ["worktree-finish-core.mjs", false, true], ["worktree-merge-main.mjs", false, true],
  ] as const)("%s binds sent SHA, dependency drift=%s, previously pushed without proof=%s", (script, drift, alreadyPublished) => {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "publication-checkpoint-")); roots.push(sandbox);
    const main = path.join(sandbox, "main"); const task = path.join(sandbox, "task");
    const git = (...args: string[]) => command(main, "git", args);
    command(sandbox, "git", ["init", "--bare", "origin.git"]);
    command(sandbox, "git", ["clone", "origin.git", main]);
    git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
    git("checkout", "-b", "main");
    fs.mkdirSync(path.join(main, "Docs"));
    fs.writeFileSync(path.join(main, "Docs/qa-implementation-log.md"), "# QA log\n");
    fs.writeFileSync(path.join(main, "Docs/triz-usage-log.md"), "# TRIZ log\n");
    fs.writeFileSync(path.join(main, "Docs/task-history.md"), "# Task History\n");
    fs.writeFileSync(path.join(main, "CODEX_MEMORY.md"), "# Memory\n\n## Learned Rules\n\n## Project Notes\n");
    fs.writeFileSync(path.join(main, ".gitignore"), "node_modules/\n");
    for (const directory of [".", "backend"]) {
      const base = path.join(main, directory); fs.mkdirSync(path.join(base, "node_modules/pkg"), { recursive: true });
      const manifest = { name: "fixture", version: "1.0.0", dependencies: { pkg: "1.0.0" } };
      fs.writeFileSync(path.join(base, "package.json"), JSON.stringify(manifest));
      fs.writeFileSync(path.join(base, "package-lock.json"), JSON.stringify({ lockfileVersion: 3,
        packages: { "": manifest, "node_modules/pkg": { version: "1.0.0" } } }));
      fs.writeFileSync(path.join(base, "node_modules/pkg/package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(base, "node_modules/pkg/index.js"), "module.exports = 1;\n");
    }
    git("add", "."); git("commit", "-m", "base"); git("push", "-u", "origin", "main");
    const base = git("rev-parse", "HEAD");
    const branch = "codex/checkpoint";
    git("worktree", "add", "-b", branch, task, "main");
    fs.writeFileSync(path.join(task, "source.js"), "module.exports = 1;\n");
    command(task, "git", ["add", "source.js"]); command(task, "git", ["commit", "-m", "task"]);
    const taskSha = command(task, "git", ["rev-parse", "HEAD"]);
    command(task, "git", ["push", "-u", "origin", branch]);
    git("merge", "--no-ff", branch, "-m", "merge task");
    const mergeSha = git("rev-parse", "HEAD");
    if (alreadyPublished) git("push", "origin", "main");
    const statePath = path.join(main, ".git/codex-task-pipeline/tasks/codex%2Fcheckpoint.json");
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify({ taskId: "checkpoint", title: "Fixture", branch,
      worktreePath: task, originRepoRoot: main, startedSha: base, baseRef: "origin/main", createdAt: "2026-11-04 10:00:00",
      commitSha: taskSha, pushStatus: "ok", qaFinalStatus: "pass", qaAttempts: [],
      localMainMergeStatus: "done", localMainMergeCommitSha: mergeSha,
      mainMergeStatus: "done", mainPublishStatus: "fail", mainPublishQaStatus: "fail" }));
    const bin = path.join(sandbox, "bin"); fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "npm"), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo 11.0.0; exit 0; fi\nif [ "$1" = "config" ]; then echo node-options=null; echo script-shell=null; exit 0; fi\ngit rev-parse HEAD >> "$QA_FIXTURE_LOG"\nexit 0\n', { mode: 0o755 });
    const hook = path.join(sandbox, "origin.git/hooks/pre-receive");
    fs.writeFileSync(hook, '#!/bin/sh\nwhile read old new ref; do\nif [ "$ref" = "refs/heads/main" ]; then exit 1; fi\ndone\n', { mode: 0o755 });
    const log = path.join(sandbox, "qa.log");
    const env = { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME, NODE_ENV: "test" as const, QA_FIXTURE_LOG: log };
    const args = script === "worktree-finish-core.mjs" ? ["--task-id", "checkpoint", "--publish-main", "retry"] : ["--task-id", "checkpoint"];
    const run = () => spawnSync(process.execPath, [path.resolve("scripts", script), ...args], { cwd: main, env, encoding: "utf8" });
    const first = run();
    expect(first.status, first.stdout + first.stderr).toBe(1);
    const failed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(failed.mainQaCheckpoint).toBeTruthy();
    const candidate = git("rev-parse", "HEAD");
    expect(fs.readFileSync(log, "utf8").trim()).toBe(candidate);
    expect(candidate).not.toBe(mergeSha);
    const commits = git("rev-list", "--count", "HEAD");
    fs.rmSync(hook);
    if (drift) fs.appendFileSync(path.join(main, "node_modules/pkg/index.js"), "// changed installed bytes\n");
    const second = run();
    expect(second.status, second.stdout + second.stderr).toBe(script === "worktree-finish-core.mjs" ? 40 : 0);
    const lines = fs.readFileSync(log, "utf8").trim().split("\n");
    expect(lines).toHaveLength(drift ? 2 : 1);
    if (!drift) expect(git("rev-list", "--count", "HEAD")).toBe(commits);
    const final = git("rev-parse", "HEAD");
    expect(git("ls-remote", "origin", "refs/heads/main").split(/\s+/)[0]).toBe(final);
    expect(lines.at(-1)).toBe(final);
    const published = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(published.mainPublishStatus).toBe("done");
    expect(published.cleanupStatus ?? "pending").toBe("pending");
    if (script === "worktree-finish-core.mjs") expect(published.pendingCleanupDecision).toBe(true);
    expect(fs.existsSync(task)).toBe(true);
    expect(git("show-ref", "--verify", `refs/heads/${branch}`)).toContain(taskSha);
  });
});
