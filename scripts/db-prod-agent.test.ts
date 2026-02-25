import { describe, expect, it } from "vitest";
import {
  buildBackupFilePath,
  parseArgs,
  tryParseJsonLine,
} from "./db-prod-agent.mjs";

describe("db-prod-agent helpers", () => {
  it("parses subcommand arguments", () => {
    const parsed = parseArgs(["migrate", "--label", "release-2.0", "--dry-run"]);
    expect(parsed.command).toBe("migrate");
    expect(parsed.label).toBe("release-2.0");
    expect(parsed.dryRun).toBe(true);
  });

  it("builds backup path with normalized label", () => {
    const path = buildBackupFilePath("release 2.0 / hotfix");
    expect(path.startsWith("/data/backups/release-2.0-hotfix-")).toBe(true);
    expect(path.endsWith(".sqlite")).toBe(true);
  });

  it("parses trailing json line from mixed output", () => {
    const parsed = tryParseJsonLine("log line\n{\"ok\":true,\"pendingCount\":0}\n");
    expect(parsed).toEqual({
      ok: true,
      pendingCount: 0,
    });
  });
});
