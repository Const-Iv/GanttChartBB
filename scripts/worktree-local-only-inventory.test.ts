import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  prepareLocalOnlyInventory,
  validateDisposableLocalOnlyDeclarations,
  verifyLocalOnlyInventorySnapshot,
  verifyPreservedLocalOnlyInventory,
} from "./worktree-local-only-inventory.mjs";

const disposableDeclaration = (pathValue = "_bmad-output") => ({
  path: pathValue,
  exact: true as const,
  reason: "BMAD execution scratch",
});

const roots: string[] = [];
const createRepo = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-local-inventory-"));
  const main = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-local-main-"));
  roots.push(root, main);
  execFileSync("git", ["init", "-b", "main"], { cwd: root });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
  execFileSync("git", ["config", "user.name", "Test User"], { cwd: root });
  fs.writeFileSync(path.join(root, ".gitignore"), "node_modules/\nbackend/data/\n_bmad-output/\nsecret.env\n");
  execFileSync("git", ["add", ".gitignore"], { cwd: root });
  execFileSync("git", ["commit", "-m", "base"], { cwd: root });
  execFileSync("git", ["init", "-b", "main"], { cwd: main });
  fs.writeFileSync(path.join(main, ".gitignore"), "runtime/preserved-worktree-artifacts/\n");
  fs.mkdirSync(path.join(root, "node_modules"));
  fs.writeFileSync(path.join(root, "node_modules", "generated.txt"), "generated");
  fs.mkdirSync(path.join(root, "backend", "data"), { recursive: true });
  fs.writeFileSync(path.join(root, "backend", "data", "db.sqlite"), "db");
  return { root, main };
};

afterEach(() => {
  while (roots.length > 0) fs.rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("prepareLocalOnlyInventory", () => {
  it("blocks a symlinked backup parent before copying outside canonical main", () => {
    const fixture = createRepo();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-backup-outside-")); roots.push(outside);
    fs.symlinkSync(outside, path.join(fixture.main, "runtime"));
    expect(() => prepareLocalOnlyInventory({ taskId: "symlink-backup", worktreePath: fixture.root,
      mainWorktreePath: fixture.main, preservePaths: ["backend/data"] })).toThrow(/symlink/i);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it("preserves declared local state without copying generated dependency output", () => {
    const fixture = createRepo();
    const inventory = prepareLocalOnlyInventory({
      taskId: "task-1",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
    });
    expect(inventory.status).toBe("passed");
    expect(inventory.generated).toContain("node_modules");
    expect(inventory.preserved[0]?.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyPreservedLocalOnlyInventory(inventory)).toEqual([]);
  });

  it("blocks an undeclared ignored path", () => {
    const fixture = createRepo();
    fs.writeFileSync(path.join(fixture.root, "secret.env"), "do not print");
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-2",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
    })).toThrow(/secret\.env/);
  });

  it("classifies an exact project-declared BMAD scratch root as disposable", () => {
    const fixture = createRepo();
    const scratchRoot = path.join(fixture.root, "_bmad-output", "implementation-artifacts");
    fs.mkdirSync(scratchRoot, { recursive: true });
    fs.writeFileSync(path.join(scratchRoot, "spec.md"), "execution scratch");
    const inventory = prepareLocalOnlyInventory({
      taskId: "task-disposable",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
      disposableDeclarations: [disposableDeclaration()],
    });
    expect(inventory.disposableRoots).toEqual(["_bmad-output"]);
    expect(inventory.disposable).toEqual([expect.objectContaining({
      relativePath: "_bmad-output",
      entryCount: 1,
      sizeBytes: 17,
      digest: expect.stringMatching(/^[0-9a-f]{64}$/),
      reason: "BMAD execution scratch",
    })]);
  });

  it("keeps undeclared BMAD scratch fail-closed", () => {
    const fixture = createRepo();
    const scratchRoot = path.join(fixture.root, "_bmad-output", "implementation-artifacts");
    fs.mkdirSync(scratchRoot, { recursive: true });
    fs.writeFileSync(path.join(scratchRoot, "spec.md"), "execution scratch");
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-undeclared-bmad",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
    })).toThrow(/_bmad-output/);
  });

  it("rejects overlapping preserve and disposable declarations", () => {
    const fixture = createRepo();
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-overlap",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data/db.sqlite"],
      disposableDeclarations: [disposableDeclaration("backend/data")],
    })).toThrow(/both preserved and disposable/);
  });

  it("rejects symlinks inside declared disposable scratch", () => {
    const fixture = createRepo();
    const scratchRoot = path.join(fixture.root, "_bmad-output");
    fs.mkdirSync(scratchRoot, { recursive: true });
    fs.symlinkSync(path.join(fixture.root, ".gitignore"), path.join(scratchRoot, "linked-spec.md"));
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-disposable-symlink",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
      disposableDeclarations: [disposableDeclaration()],
    })).toThrow(/refuses symlinks/);
  });

  it("blocks a nested declaration when Git reports a broader ignored root", () => {
    const fixture = createRepo();
    const scratchRoot = path.join(fixture.root, "_bmad-output", "implementation-artifacts");
    fs.mkdirSync(scratchRoot, { recursive: true });
    fs.writeFileSync(path.join(scratchRoot, "spec.md"), "execution scratch");
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-nested-disposable",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
      disposableDeclarations: [disposableDeclaration("_bmad-output/implementation-artifacts")],
    })).toThrow(/_bmad-output/);
  });

  it("rejects a disposable root that is itself a symlink", () => {
    const fixture = createRepo();
    fs.appendFileSync(path.join(fixture.root, ".gitignore"), "_bmad-link\n");
    execFileSync("git", ["add", ".gitignore"], { cwd: fixture.root });
    execFileSync("git", ["commit", "-m", "ignore disposable link"], { cwd: fixture.root });
    fs.symlinkSync(path.join(fixture.root, ".gitignore"), path.join(fixture.root, "_bmad-link"));
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-disposable-root-symlink",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
      disposableDeclarations: [disposableDeclaration("_bmad-link")],
    })).toThrow(/refuses symlinks/);
  });

  it("blocks a disposable declaration as soon as the root contains tracked content", () => {
    const fixture = createRepo();
    const trackedPath = path.join(fixture.root, "_bmad-output", "tracked.md");
    fs.mkdirSync(path.dirname(trackedPath), { recursive: true });
    fs.writeFileSync(trackedPath, "tracked source of truth");
    execFileSync("git", ["add", "-f", "_bmad-output/tracked.md"], { cwd: fixture.root });
    execFileSync("git", ["commit", "-m", "track former scratch"], { cwd: fixture.root });
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-disposable-tracked",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
      disposableDeclarations: [disposableDeclaration()],
    })).toThrow(/contains tracked paths/);
  });

  it("detects disposable or ignored-root drift before removal", () => {
    const fixture = createRepo();
    const scratchRoot = path.join(fixture.root, "_bmad-output", "implementation-artifacts");
    fs.mkdirSync(scratchRoot, { recursive: true });
    const specPath = path.join(scratchRoot, "spec.md");
    fs.writeFileSync(specPath, "execution scratch");
    const inventory = prepareLocalOnlyInventory({
      taskId: "task-disposable-drift",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
      disposableDeclarations: [disposableDeclaration()],
    });
    expect(verifyLocalOnlyInventorySnapshot(inventory)).toEqual([]);
    fs.appendFileSync(specPath, " changed");
    expect(verifyLocalOnlyInventorySnapshot(inventory)).toContain(
      "_bmad-output: disposable source changed after inventory was recorded",
    );
  });

  it.each([
    [[{ path: "_bmad-output", exact: false, reason: "scratch" }], /exact=true/],
    [[{ path: "_bmad-output", exact: true, reason: "" }], /non-empty reason/],
    [[disposableDeclaration("../_bmad-output")], /stay inside/],
    [[disposableDeclaration("./_bmad-output")], /canonical relative syntax/],
    [[disposableDeclaration(), disposableDeclaration()], /overlap/],
    [[disposableDeclaration("_bmad-output"), disposableDeclaration("_bmad-output/nested")], /overlap/],
  ])("rejects malformed disposable policy %#", (declarations, expected) => {
    expect(() => validateDisposableLocalOnlyDeclarations(declarations)).toThrow(expected);
  });

  it("preserves one exact file when it fully covers the ignored root contents", () => {
    const fixture = createRepo();
    const inventory = prepareLocalOnlyInventory({
      taskId: "task-partial",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data/db.sqlite"],
    });
    expect(inventory.preserved.map((entry) => entry.relativePath)).toEqual(["backend/data/db.sqlite"]);
  });

  it("blocks undeclared siblings inside a wider ignored root", () => {
    const fixture = createRepo();
    fs.writeFileSync(path.join(fixture.root, "backend", "data", "other.sqlite"), "other");
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-partial-sibling",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data/db.sqlite"],
    })).toThrow(/backend\/data/);
  });

  it("refuses to overwrite a different backup", () => {
    const fixture = createRepo();
    const destination = path.join(fixture.main, "runtime", "preserved-worktree-artifacts", "task-3", "backend", "data");
    fs.mkdirSync(destination, { recursive: true });
    fs.writeFileSync(path.join(destination, "db.sqlite"), "different");
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-3",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
    })).toThrow(/different content/);
  });

  it("blocks preservation when canonical main would track the backup", () => {
    const fixture = createRepo();
    fs.writeFileSync(path.join(fixture.main, ".gitignore"), "");
    expect(() => prepareLocalOnlyInventory({
      taskId: "task-4",
      worktreePath: fixture.root,
      mainWorktreePath: fixture.main,
      preservePaths: ["backend/data"],
    })).toThrow(/must be ignored/);
  });
});
