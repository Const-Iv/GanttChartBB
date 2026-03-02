import { describe, expect, it } from "vitest";
import { ensurePreviewDefaults, normalizePreviewMode } from "./worktree-preview-utils.mjs";

describe("worktree-preview-utils helpers", () => {
  it("normalizes preview mode with fallback", () => {
    expect(normalizePreviewMode(null, "ask")).toBe("ask");
    expect(normalizePreviewMode("reuse", "ask")).toBe("reuse");
    expect(normalizePreviewMode("RESTART", "ask")).toBe("restart");
  });

  it("throws on unsupported preview mode", () => {
    expect(() => normalizePreviewMode("invalid", "ask")).toThrow(
      /Unsupported preview mode/i,
    );
  });

  it("fills preview managed flag default", () => {
    const state = ensurePreviewDefaults({
      previewPid: 12345,
      previewLogPath: "/tmp/preview.log",
    });
    expect(state.previewManagedByTask).toBe(true);
  });
});
