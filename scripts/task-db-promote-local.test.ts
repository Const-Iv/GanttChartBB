import { describe, expect, it } from "vitest";
import {
  ensureDbPromoteDefaults,
  parseArgs,
} from "./task-db-promote-local.mjs";

describe("task-db-promote-local helpers", () => {
  it("parses task-id mode", () => {
    const parsed = parseArgs(["--task-id", "20260226-1111-abcd", "--yes"]);
    expect(parsed.taskId).toBe("20260226-1111-abcd");
    expect(parsed.fromPath).toBeNull();
    expect(parsed.yes).toBe(true);
  });

  it("parses from-path mode", () => {
    const parsed = parseArgs(["--from-path", "/tmp/task-wt", "--dry-run"]);
    expect(parsed.taskId).toBeNull();
    expect(parsed.fromPath).toBe("/tmp/task-wt");
    expect(parsed.dryRun).toBe(true);
  });

  it("fills db promote defaults", () => {
    const state = ensureDbPromoteDefaults({});
    expect(state).toMatchObject({
      dbPromoteStatus: null,
      dbPromoteAt: null,
      dbPromoteSource: null,
      dbPromoteBackup: null,
    });
  });
});
