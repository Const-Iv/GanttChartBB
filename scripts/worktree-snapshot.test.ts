import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertNoForbiddenGeneratedChanges,
  assertNoForbiddenGeneratedPaths,
  computeWorktreeSnapshotDigest,
  listForbiddenGeneratedChanges,
} from "./worktree-snapshot.mjs";

const roots: string[] = [];

const createRepo = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-worktree-snapshot-"));
  roots.push(root);
  execFileSync("git", ["init", "-b", "main"], { cwd: root });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
  execFileSync("git", ["config", "user.name", "Test User"], { cwd: root });
  fs.writeFileSync(path.join(root, "tracked.txt"), "base\n");
  execFileSync("git", ["add", "tracked.txt"], { cwd: root });
  execFileSync("git", ["commit", "-m", "base"], { cwd: root });
  return root;
};

afterEach(() => {
  while (roots.length > 0) fs.rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("worktree snapshot", () => {
  it("rejects forbidden generated paths from an already committed range", () => {
    expect(() => assertNoForbiddenGeneratedPaths([
      "src/__pycache__/render.cpython-313.pyc",
      "assets/.DS_Store",
    ])).toThrow(/assets\/\.DS_Store, src\/__pycache__\/render\.cpython-313\.pyc/);
    expect(assertNoForbiddenGeneratedPaths(["src/feature.ts"])).toEqual([]);
    expect(() => assertNoForbiddenGeneratedPaths("src/__pycache__/render.pyc" as unknown as string[]))
      .toThrow(/must be an array/);
  });

  it("changes when tracked or untracked content changes without a new HEAD", () => {
    const root = createRepo();
    const clean = computeWorktreeSnapshotDigest(root);
    fs.writeFileSync(path.join(root, "tracked.txt"), "changed\n");
    const trackedDirty = computeWorktreeSnapshotDigest(root);
    expect(trackedDirty).not.toBe(clean);

    fs.writeFileSync(path.join(root, "untracked.txt"), "one\n");
    const untrackedOne = computeWorktreeSnapshotDigest(root);
    fs.writeFileSync(path.join(root, "untracked.txt"), "two\n");
    expect(computeWorktreeSnapshotDigest(root)).not.toBe(untrackedOne);
  });

  it("detects generated artifacts before commit", () => {
    const root = createRepo();
    fs.mkdirSync(path.join(root, "scripts", "pdf", "__pycache__"), { recursive: true });
    fs.writeFileSync(path.join(root, "scripts", "pdf", "__pycache__", "render.pyc"), "bytecode");
    expect(listForbiddenGeneratedChanges(root)).toEqual(["scripts/pdf/__pycache__/render.pyc"]);
    expect(() => assertNoForbiddenGeneratedChanges(root)).toThrow(/render\.pyc/);
  });
});
