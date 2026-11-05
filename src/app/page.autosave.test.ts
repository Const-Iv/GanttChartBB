import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

// Exercise the actual page callback with controlled transport and timers.
// This keeps the regression tied to the shared queue without mounting the entire workspace.
const source = readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");
const start = source.indexOf("const flushChanges = useCallback");
const end = source.indexOf("const retryWorkspaceSave =", start);
if (start < 0 || end < 0) throw new Error("Workspace autosave callback not found.");
const callback = ts.transpileModule(`${source.slice(start, end)}\nreturn flushChanges;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

class ProjectWriteError extends Error {
  constructor(message: string, public status: number, public code: string) {
    super(message);
  }
}

const write = (changeId: string) => ({
  projectId: "weekly-project",
  attempts: 0,
  businessTouched: true,
  payload: { write: { changeId, baseProjectRevision: 0, baseViewRevision: 0 } },
});
type QueuedWrite = ReturnType<typeof write>;
const ack = (projectRevision: number) => ({ projectRevision, viewRevision: 0 });

const setup = ({ projectReadOnly = false } = {}) => {
  vi.useFakeTimers();
  const save = vi.fn().mockResolvedValue(ack(2));
  const scope = {
    projectReadOnly,
    currentAccessSessionKey: "owner-session",
    getActiveAccessSessionKey: vi.fn((): string | null => "owner-session"),
    useCallback: (fn: () => Promise<void>) => fn,
    isSavingRef: { current: false },
    projectRevisionConflictRef: { current: null as ProjectWriteError | null },
    pendingChangesRef: { current: null as QueuedWrite | null },
    retryChangesRef: { current: [] as QueuedWrite[] },
    projectRevisionRef: { current: 0 },
    viewRevisionRef: { current: 0 },
    flushTimeoutRef: { current: null as ReturnType<typeof setTimeout> | null },
    savedProjectPayloadRef: { current: null },
    setWorkspaceSaveStatus: vi.fn(),
    setWorkspaceSaveError: vi.fn(),
    setPlanBaselinesCatalogLoaded: vi.fn(),
    setScenariosCatalogLoaded: vi.fn(),
    setProjectPmKpi: vi.fn(),
    serializeProjectAutosaveBaseline: vi.fn(),
    saveProjectChanges: save,
    ProjectWriteError,
    setTimeout,
  };
  const flush = new Function(...Object.keys(scope), callback)(...Object.values(scope)) as () => Promise<void>;
  return { ...scope, save, flush };
};

afterEach(() => vi.useRealTimers());

describe("workspace autosave queue", () => {
  it("never writes in viewer mode and drops both pending and retry queues", async () => {
    const q = setup({ projectReadOnly: true });
    q.pendingChangesRef.current = write("viewer-pending");
    q.retryChangesRef.current.push(write("viewer-retry"));
    await q.flush();
    expect(q.save).not.toHaveBeenCalled();
    expect(q.pendingChangesRef.current).toBeNull();
    expect(q.retryChangesRef.current).toEqual([]);
  });

  it("drops old session queues even when the same account later regains editing", async () => {
    const q = setup();
    q.pendingChangesRef.current = write("old-session-pending");
    q.retryChangesRef.current.push(write("old-session-retry"));
    q.getActiveAccessSessionKey.mockReturnValue("different-account-or-permissions");
    await q.flush();
    q.getActiveAccessSessionKey.mockReturnValue("owner-session");
    await q.flush();
    expect(q.save).not.toHaveBeenCalled();
    expect(q.pendingChangesRef.current).toBeNull();
    expect(q.retryChangesRef.current).toEqual([]);
  });

  it("sends edits queued while the previous request was in flight", async () => {
    const q = setup();
    let acknowledge!: (value: ReturnType<typeof ack>) => void;
    q.save.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    q.pendingChangesRef.current = write("first-report-version");
    const first = q.flush();
    q.pendingChangesRef.current = write("latest-report-version");
    await q.flush(); // The debounce fires while the first request is still running.
    expect(q.save).toHaveBeenCalledTimes(1);
    acknowledge(ack(1));
    await first;
    await vi.advanceTimersByTimeAsync(200);
    expect(q.save).toHaveBeenCalledTimes(2);
    expect(q.save.mock.calls[1][0].write).toMatchObject({
      changeId: "latest-report-version", baseProjectRevision: 1,
    });
    expect(q.pendingChangesRef.current).toBeNull();
    expect(q.setWorkspaceSaveStatus).toHaveBeenLastCalledWith("saved");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drains newer edits after a manual retry succeeds without bypassing the retry limit", async () => {
    const q = setup();
    q.save.mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));
    q.pendingChangesRef.current = write("failed-version");
    await q.flush();
    q.pendingChangesRef.current = write("latest-version");
    await vi.advanceTimersByTimeAsync(1200);
    expect(q.save).toHaveBeenCalledTimes(3);
    expect(q.retryChangesRef.current[0].attempts).toBe(3);
    expect(q.setWorkspaceSaveStatus).toHaveBeenLastCalledWith("error");
    expect(vi.getTimerCount()).toBe(0);
    q.save.mockResolvedValueOnce(ack(1));
    await q.flush(); // Existing Retry button uses the same callback.
    await vi.advanceTimersByTimeAsync(200);
    expect(q.save).toHaveBeenCalledTimes(5);
    expect(q.save.mock.calls.slice(0, 4).map(call => call[0].write.changeId))
      .toEqual(Array(4).fill("failed-version"));
    expect(q.save.mock.calls[4][0].write).toMatchObject({
      changeId: "latest-version", baseProjectRevision: 1,
    });
    expect(q.retryChangesRef.current).toEqual([]);
    expect(q.pendingChangesRef.current).toBeNull();
    expect(q.setWorkspaceSaveStatus).toHaveBeenLastCalledWith("saved");
  });

  it("keeps queued edits stopped at a revision conflict", async () => {
    const q = setup();
    q.save.mockRejectedValueOnce(new ProjectWriteError("conflict", 409, "PROJECT_REVISION_CONFLICT"));
    q.retryChangesRef.current.push(write("conflicting-version"));
    q.pendingChangesRef.current = write("newer-version");
    await q.flush();
    await vi.advanceTimersByTimeAsync(5000);
    await q.flush();
    expect(q.save).toHaveBeenCalledTimes(1);
    expect(q.pendingChangesRef.current?.payload.write.changeId).toBe("newer-version");
    expect(q.setWorkspaceSaveStatus).toHaveBeenLastCalledWith("conflict");
    expect(vi.getTimerCount()).toBe(0);
  });
});
