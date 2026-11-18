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
const drainStart = source.indexOf("const drainPendingProjectWrites = useCallback");
const drainEnd = source.indexOf("const markProjectRevisionConflict =", drainStart);
if (drainStart < 0 || drainEnd < 0) throw new Error("Workspace write drain not found.");
const drainCallback = ts.transpileModule(`${source.slice(drainStart, drainEnd)}\nreturn drainPendingProjectWrites;`, {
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
    clearTimeout,
  };
  const flush = new Function(...Object.keys(scope), callback)(...Object.values(scope)) as () => Promise<void>;
  const drain = new Function(...Object.keys(scope), "flushChanges", drainCallback)(...Object.values(scope), flush) as () => Promise<void>;
  return { ...scope, save, flush, drain };
};

afterEach(() => vi.useRealTimers());

describe("workspace autosave queue", () => {
  it("does not start a queued retry when the drain deadline has already elapsed", async () => {
    const q = setup();
    q.isSavingRef.current = true;
    q.retryChangesRef.current.push({ ...write("queued-after-busy"), attempts: 3 });
    const rejected = expect(q.drain()).rejects.toMatchObject({ code: "PENDING_PROJECT_WRITE_TIMEOUT" });
    vi.setSystemTime(Date.now() + 16_000);
    q.isSavingRef.current = false;
    await vi.advanceTimersByTimeAsync(25);
    await rejected;
    expect(q.save).not.toHaveBeenCalled();
    expect(q.retryChangesRef.current).toHaveLength(1);
  });

  it("times out a hung explicit retry without replaying or abandoning the in-flight write", async () => {
    const q = setup();
    let acknowledge!: (value: ReturnType<typeof ack>) => void;
    q.save.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    q.retryChangesRef.current.push({ ...write("hung-write"), attempts: 3 });
    const drained = q.drain();
    const rejected = expect(drained).rejects.toMatchObject({ code: "PENDING_PROJECT_WRITE_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    expect(q.save).toHaveBeenCalledTimes(1);
    expect(q.isSavingRef.current).toBe(true);
    acknowledge(ack(2));
    await vi.runAllTimersAsync();
    expect(q.isSavingRef.current).toBe(false);
    expect(q.retryChangesRef.current).toEqual([]);
    expect(q.setWorkspaceSaveStatus).toHaveBeenLastCalledWith("saved");
  });

  it("retries an exhausted write once when an explicit save drains a recovered transport", async () => {
    const q = setup();
    const failed = { ...write("same-write"), attempts: 3 };
    failed.payload.write.baseProjectRevision = 7;
    q.projectRevisionRef.current = 99;
    q.retryChangesRef.current.push(failed);
    const drained = q.drain();
    const resolved = expect(drained).resolves.toBeUndefined();
    await vi.runAllTimersAsync();
    await resolved;
    expect(q.save).toHaveBeenCalledTimes(1);
    expect(q.save.mock.calls[0][0].write).toEqual({ changeId: "same-write", baseProjectRevision: 7, baseViewRevision: 0, businessTouched: true });
    expect(q.retryChangesRef.current).toEqual([]);
    expect(q.setWorkspaceSaveStatus).toHaveBeenLastCalledWith("saved");
  });

  it("keeps a failing exhausted write queued without an automatic retry loop", async () => {
    const q = setup();
    q.save.mockRejectedValue(new Error("offline"));
    q.retryChangesRef.current.push({ ...write("still-offline"), attempts: 3 });
    const drained = q.drain();
    const rejected = expect(drained).rejects.toMatchObject({ code: "PENDING_PROJECT_WRITE_FAILED" });
    await vi.runAllTimersAsync();
    await rejected;
    expect(q.save).toHaveBeenCalledTimes(1);
    expect(q.retryChangesRef.current[0]).toMatchObject({ attempts: 4, payload: { write: { changeId: "still-offline" } } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never retries a latched revision conflict during an explicit save", async () => {
    const q = setup();
    const conflict = new ProjectWriteError("changed elsewhere", 409, "PROJECT_REVISION_CONFLICT");
    q.projectRevisionConflictRef.current = conflict;
    q.retryChangesRef.current.push({ ...write("conflicting-write"), attempts: 3 });
    await expect(q.drain()).rejects.toBe(conflict);
    expect(q.save).not.toHaveBeenCalled();
    expect(q.retryChangesRef.current).toHaveLength(1);
  });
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
