import { describe, expect, it, vi } from "vitest";

import { bindProjectListAutoRefresh } from "@/lib/projectListAutoRefresh";

class MockWindowTarget extends EventTarget {}

class MockDocumentTarget extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";
}

describe("projectListAutoRefresh", () => {
  it("requests refresh on focus and pageshow when the list becomes active again", () => {
    const onRefreshRequested = vi.fn();
    const windowTarget = new MockWindowTarget();
    const documentTarget = new MockDocumentTarget();

    const cleanup = bindProjectListAutoRefresh({
      windowTarget,
      documentTarget,
      onRefreshRequested,
    });

    windowTarget.dispatchEvent(new Event("focus"));
    windowTarget.dispatchEvent(new Event("pageshow"));

    expect(onRefreshRequested).toHaveBeenCalledTimes(2);

    cleanup();
  });

  it("requests refresh when the document becomes visible again", () => {
    const onRefreshRequested = vi.fn();
    const windowTarget = new MockWindowTarget();
    const documentTarget = new MockDocumentTarget();
    documentTarget.visibilityState = "hidden";

    const cleanup = bindProjectListAutoRefresh({
      windowTarget,
      documentTarget,
      onRefreshRequested,
    });

    documentTarget.visibilityState = "visible";
    documentTarget.dispatchEvent(new Event("visibilitychange"));

    expect(onRefreshRequested).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it("does not refresh while the document stays hidden", () => {
    const onRefreshRequested = vi.fn();
    const windowTarget = new MockWindowTarget();
    const documentTarget = new MockDocumentTarget();
    documentTarget.visibilityState = "hidden";

    const cleanup = bindProjectListAutoRefresh({
      windowTarget,
      documentTarget,
      onRefreshRequested,
    });

    windowTarget.dispatchEvent(new Event("focus"));
    windowTarget.dispatchEvent(new Event("pageshow"));
    documentTarget.dispatchEvent(new Event("visibilitychange"));

    expect(onRefreshRequested).not.toHaveBeenCalled();

    cleanup();
  });

  it("removes listeners on cleanup", () => {
    const onRefreshRequested = vi.fn();
    const windowTarget = new MockWindowTarget();
    const documentTarget = new MockDocumentTarget();

    const cleanup = bindProjectListAutoRefresh({
      windowTarget,
      documentTarget,
      onRefreshRequested,
    });

    cleanup();
    windowTarget.dispatchEvent(new Event("focus"));
    windowTarget.dispatchEvent(new Event("pageshow"));
    documentTarget.dispatchEvent(new Event("visibilitychange"));

    expect(onRefreshRequested).not.toHaveBeenCalled();
  });
});
