import { describe, expect, it } from "vitest";
import path from "node:path";
import {
  canaryUrl,
  isCanonicalWorktreeRoot,
  resolveCanonicalWorktreeRoot,
  statePath,
} from "./time-doctor-companion-install.mjs";

describe("Time Doctor companion installer", () => {
  it("derives the canonical worktree from the shared git directory", () => {
    expect(resolveCanonicalWorktreeRoot("/repo/.git")).toBe(path.resolve("/repo"));
    expect(isCanonicalWorktreeRoot("/repo", "/repo/.git")).toBe(true);
    expect(isCanonicalWorktreeRoot("/tmp/task-worktree", "/repo/.git")).toBe(false);
  });

  it("keeps activation evidence in local user state, outside the repository", () => {
    expect(statePath).toContain(path.join("Library", "Application Support", "GanttBB"));
    expect(statePath).toMatch(/time-doctor-companion-state\.json$/);
    expect(canaryUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/health$/);
  });
});
