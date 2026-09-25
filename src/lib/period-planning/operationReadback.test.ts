import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { PeriodReplanClientError, type PeriodReplanOperationResult } from "@/lib/api";
import { createPeriodOperationAttempt, periodApplyOperationId } from "./operationReadback";
import { buildTrustworthyReviewExample } from "@/lib/design-review/trustworthyPeriodReview";
import { getPeriodPlanSnapshotHash } from "./certificate";

const snapshot = buildTrustworthyReviewExample().source;
const result = { projectId: "p", replanId: "op", snapshot, terminalReceipt: { operation: "apply", idempotencyKey: "key",
  resultingSnapshotHash: getPeriodPlanSnapshotHash(snapshot), resultingProjectRevision: 2 },
  historical: false, projectRevision: 2, currentProjectRevision: 2 } as PeriodReplanOperationResult;
const identity = { projectId: "p", replanId: "op", operation: "apply" as const, idempotencyKey: "key" };
describe("period operation readback", () => {
  it("blocks a new write when the persisted intent is malformed or storage is unavailable", async () => {
    const write = vi.fn();
    for (const value of ["{", "null", JSON.stringify({ ...identity, idempotencyKey: 42 })]) {
      vi.stubGlobal("window", { localStorage: { getItem: () => value } });
      try {
        await expect(createPeriodOperationAttempt({ ...identity, write, read: async () => result }).run()).rejects.toThrow("Нельзя отправить новую операцию");
        expect(write).not.toHaveBeenCalled();
      } finally { vi.unstubAllGlobals(); }
    }
    vi.stubGlobal("window", { localStorage: { getItem: () => { throw new Error("Unavailable"); } } });
    try {
      await expect(createPeriodOperationAttempt({ ...identity, write, read: async () => result }).run()).rejects.toThrow("Нельзя отправить новую операцию");
      expect(write).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
  it("addresses exactly the operation id used by the backend", () => {
    const key = "a UUID with unicode: й";
    expect(periodApplyOperationId(key)).toBe(`period-replan-approval-${createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 24)}`);
  });
  it("recovers a lost reply from the terminal receipt without resending the write", async () => {
    const write = vi.fn().mockRejectedValue(new Error("network"));
    const read = vi.fn().mockResolvedValue(result);
    const attempt = createPeriodOperationAttempt({ ...identity, write, read });
    await expect(attempt.run()).resolves.toBe(result);
    await expect(attempt.run()).resolves.toBe(result);
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("serializes double clicks and keeps later retries read-only after an unknown result", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const read = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(result);
    const attempt = createPeriodOperationAttempt({ ...identity, write, read });
    const first = attempt.run();
    expect(attempt.run()).toBe(first);
    await expect(first).rejects.toThrow("повторной записи не будет");
    await expect(attempt.run()).resolves.toBe(result);
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("preserves a definite rejection and refuses a receipt for another intent", async () => {
    const error = new PeriodReplanClientError("protected", 409, "IMPORT_HISTORY_PROTECTED");
    const read = vi.fn();
    await expect(createPeriodOperationAttempt({ ...identity, write: async () => { throw error; }, read }).run()).rejects.toBe(error);
    expect(read).not.toHaveBeenCalled();
    await expect(createPeriodOperationAttempt({ ...identity, write: async () => undefined,
      read: async () => ({ ...result, terminalReceipt: { ...result.terminalReceipt, idempotencyKey: "other" } }) }).run()).rejects.toThrow("другой операции");
  });
  it("persists an uncertain intent across a page reload and rejects changed snapshot content", async () => {
    const data = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key),
    } });
    try {
      const write = vi.fn().mockRejectedValue(new Error("offline"));
      await expect(createPeriodOperationAttempt({ ...identity, write, read: async () => { throw new Error("offline"); } }).run()).rejects.toThrow("не подтверждён");
      expect(data.size).toBe(1);
      const secondWrite = vi.fn();
      await expect(createPeriodOperationAttempt({ ...identity, idempotencyKey: "new-intent", write: secondWrite, read: async () => result }).run()).rejects.toThrow("предыдущей операции");
      expect(secondWrite).not.toHaveBeenCalled();
      const restored = createPeriodOperationAttempt({ ...identity, write: secondWrite,
        read: async () => ({ ...result, snapshot: { ...snapshot,
          tasksData: snapshot.tasksData.map(task => task.id === "prepare" ? { ...task, work: 999 } : task) } }) });
      await expect(restored.run()).rejects.toThrow("не совпадает");
      expect(data.size).toBe(1);
      await expect(createPeriodOperationAttempt({ ...identity, write: secondWrite, read: async () => result }).run()).resolves.toBe(result);
      expect(secondWrite).not.toHaveBeenCalled();
      expect(data.size).toBe(0);
    } finally { vi.unstubAllGlobals(); }
  });
});
