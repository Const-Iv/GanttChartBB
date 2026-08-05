import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { prepareLocalOnlyInventory, verifyPreservedLocalOnlyInventory } from "./worktree-local-only-inventory.mjs";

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
