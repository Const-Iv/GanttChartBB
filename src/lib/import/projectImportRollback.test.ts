import { describe, expect, it } from "vitest";
import {
  buildImportEntityPatch,
  selectLatestImportHistoryEntry,
  selectLatestReversibleImport,
} from "@/lib/import/projectImportRollback";
import type { ProjectImportHistoryEntry } from "@/lib/types";

const entry = (overrides: Partial<ProjectImportHistoryEntry>): ProjectImportHistoryEntry => ({
  id: "import-a",
  kind: "payment-csv",
  importedAt: new Date("2026-07-31T08:00:00.000Z"),
  sourceHash: null,
  sourceFileName: null,
  previewHours: null,
  actualHours: null,
  previewAccruedAmount: null,
  actualAccruedAmount: null,
  previewPaidAmount: 10,
  actualPaidAmount: 10,
  appliedRevision: null,
  rollbackAvailable: false,
  ...overrides,
});

describe("project import rollback helpers", () => {
  it("builds update/create/delete patches while preserving composite delete keys", () => {
    const unchanged = { taskId: "task-a", resourceId: "resource-a", units: 1 };
    const updatedBefore = { taskId: "task-b", resourceId: "resource-b", units: 1 };
    const updatedAfter = { taskId: "task-b", resourceId: "resource-b", units: 2 };
    const removed = { taskId: "task-c", resourceId: "resource-c", units: 1 };
    const created = { taskId: "task-d", resourceId: "resource-d", units: 1 };

    expect(buildImportEntityPatch(
      [unchanged, updatedBefore, removed],
      [unchanged, updatedAfter, created],
      item => `${item.taskId}\u0000${item.resourceId}`,
      item => ({ taskId: item.taskId, resourceId: item.resourceId }),
    )).toEqual({
      upsert: [updatedAfter, created],
      delete: [{ taskId: "task-c", resourceId: "resource-c" }],
    });
  });

  it("uses server revision before client timestamp and exposes only the global latest import", () => {
    const olderServerRevision = entry({
      id: "client-newer",
      importedAt: new Date("2026-07-31T10:00:00.000Z"),
      appliedRevision: 11,
      rollbackAvailable: true,
    });
    const latest = entry({
      id: "server-latest",
      importedAt: new Date("2026-07-31T09:00:00.000Z"),
      appliedRevision: 12,
      rollbackAvailable: true,
    });
    expect(selectLatestImportHistoryEntry([olderServerRevision, latest])).toBe(latest);
    expect(selectLatestReversibleImport([olderServerRevision, latest])).toBe(latest);
  });

  it("does not skip a latest legacy entry to expose an older reversible import", () => {
    const reversible = entry({ id: "older", appliedRevision: 4, rollbackAvailable: true });
    const legacyLatest = entry({
      id: "legacy-latest",
      importedAt: new Date("2026-08-01T00:00:00.000Z"),
      appliedRevision: 5,
      rollbackAvailable: false,
    });
    expect(selectLatestReversibleImport([reversible, legacyLatest])).toBeNull();
  });
});
