import { describe, expect, it } from "vitest";
import path from "node:path";
import {
  isCanonicalWorktreeRoot,
  resolveCanonicalWorktreeRoot,
} from "./time-doctor-companion-install.mjs";

describe("Time Doctor companion installer", () => {
  it("derives the canonical worktree from the shared git directory", () => {
    expect(resolveCanonicalWorktreeRoot("/repo/.git")).toBe(path.resolve("/repo"));
    expect(isCanonicalWorktreeRoot("/repo", "/repo/.git")).toBe(true);
    expect(isCanonicalWorktreeRoot("/tmp/task-worktree", "/repo/.git")).toBe(false);
  });
});
