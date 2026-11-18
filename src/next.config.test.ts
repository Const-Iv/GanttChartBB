import { describe, expect, it, vi } from "vitest";
import path from "node:path";
import {
  createNextConfig,
  resolveGitHeadBuildId,
  type GitHeadBuildIdRunner,
} from "../next.config";

describe("resolveGitHeadBuildId", () => {
  it("returns the full lower-case git HEAD SHA", () => {
    const runGitHead: GitHeadBuildIdRunner = vi.fn(() => "  ABCDEF1234567890ABCDEF1234567890ABCDEF12  ");

    expect(resolveGitHeadBuildId(runGitHead)).toBe(
      "abcdef1234567890abcdef1234567890abcdef12",
    );
    expect(runGitHead).toHaveBeenCalledWith(path.resolve(__dirname, ".."));
  });

  it("throws for malformed git output", () => {
    const runGitHead: GitHeadBuildIdRunner = vi.fn(() => "deadbeef");

    expect(() => resolveGitHeadBuildId(runGitHead)).toThrow(
      /full 40-character lowercase git SHA/i,
    );
  });

  it("throws when git HEAD cannot be read", () => {
    const runGitHead: GitHeadBuildIdRunner = vi.fn(() => {
      throw new Error("git failed");
    });

    expect(() => resolveGitHeadBuildId(runGitHead)).toThrow(
      /failed to read git HEAD/i,
    );
  });
});

describe("createNextConfig", () => {
  it("preserves project-owned agent instructions during development", () => {
    expect(createNextConfig().agentRules).toBe(false);
  });

  it("wires generateBuildId through the validated injected git reader", async () => {
    const config = createNextConfig({
      runGitHead: () => "abcdef1234567890abcdef1234567890abcdef12",
    });

    await expect(config.generateBuildId?.()).resolves.toBe(
      "abcdef1234567890abcdef1234567890abcdef12",
    );
    expect(config.env?.NEXT_PUBLIC_RELEASE_SHA).toBe("abcdef1234567890abcdef1234567890abcdef12");
  });

  it("rejects a malformed release before embedding it in the client", () => {
    expect(() => createNextConfig({ runGitHead: () => "deadbeef" })).toThrow(
      /full 40-character lowercase git SHA/i,
    );
  });
});
