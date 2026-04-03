import { describe, expect, it } from "vitest";
import {
  ensurePreviewDefaults,
  normalizePreviewMode,
  selectTaskScopedPreviewPorts,
} from "./worktree-preview-utils.mjs";

describe("worktree-preview-utils helpers", () => {
  it("normalizes preview mode with fallback", () => {
    expect(normalizePreviewMode(null, "auto")).toBe("auto");
    expect(normalizePreviewMode("reuse", "auto")).toBe("auto");
    expect(normalizePreviewMode("ask", "auto")).toBe("auto");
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
    expect(state.previewFrontendPort).toBeNull();
    expect(state.previewBackendPort).toBeNull();
    expect(state.previewDistDir).toBeNull();
  });

  it("allocates deterministic task-scoped preview port pairs", () => {
    const first = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-a",
      reservedPorts: new Set(),
      isPortFree: () => true,
    });
    const repeated = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-a",
      reservedPorts: new Set(),
      isPortFree: () => true,
    });

    expect(repeated).toEqual(first);
    expect(first.frontendPort).toBeGreaterThanOrEqual(3100);
    expect(first.backendPort - first.frontendPort).toBe(1000);
  });

  it("skips reserved task-scoped preview pairs", () => {
    const preferred = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-b",
      reservedPorts: new Set(),
      isPortFree: () => true,
    });
    const reservedPorts = new Set([preferred.frontendPort, preferred.backendPort]);

    const fallback = selectTaskScopedPreviewPorts({
      branch: "codex/preview-task-b",
      preferredFrontendPort: preferred.frontendPort,
      preferredBackendPort: preferred.backendPort,
      reservedPorts,
      isPortFree: (port) => !reservedPorts.has(port),
    });

    expect(fallback).not.toEqual(preferred);
  });
});
