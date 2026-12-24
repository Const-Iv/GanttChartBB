import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { describeChanges, objectKeys } from "./diagnosticChanges";
import { sanitizeEvent } from "../../backend/src/diagnostics/schema";

describe("safe field-level history", () => {
  it.each([
    ["name", "rename"], ["dependencies", "depend"], ["parentId", "reparent"], ["order", "reorder"],
    ["segments", "segment"], ["assignedResources", "assign"], ["duration", "reschedule"],
  ])("labels %s without including previous or new values", (field, action) => {
    const diff = describeChanges("tasks", [{ id: "PRIVATE", before: "{}", after: JSON.stringify({ [field]: "PRIVATE" }) }], 0, 1, 0);
    expect(diff).toMatchObject({ action, fields: [field] });
    expect(JSON.stringify(diff)).not.toContain("PRIVATE");
  });
  it("shows safe status and day deltas, keeps view changes separate, and bounds mass edits", () => {
    const sample = { id: "task", before: '{"startDate":"2026-01-01","status":"todo"}',
      after: '{"startDate":"2026-01-03","status":"done","secret":"PRIVATE"}' };
    const diff = describeChanges("tasks", [sample], 0, 1, 0);
    expect(sanitizeEvent({ event: "workspace.edit", ...diff })).toMatchObject({
      shiftDays: 2, beforeStatus: "todo", afterStatus: "done", fields: ["startDate", "status"],
    });
    expect(describeChanges("viewState", [{ id: "", before: "{}", after: '{"tableFilters":{"name":"PRIVATE"}}' }], 0, 1, 0))
      .toMatchObject({ action: "view", fields: ["tableFilters"] });
    expect(describeChanges("tasks", [sample], 10, 40, 50)).toMatchObject({ action: "bulk", omitted: 99 });
    expect(describeChanges("tasks", [], 0, 0, 5)).toMatchObject({ action: "remove", removed: 5 });
    expect(describeChanges("tasks", [], 5, 0, 0)).toMatchObject({ action: "create", added: 5 });
  });
  it.each([
    ["dependencies", { predecessorId: "private", type: "FS", lag: 1 }, { predecessorId: "private", type: "FF", lag: 2 }, ["dependencyType", "dependencyLag"]],
    ["dependencies", { predecessorId: "private" }, { predecessorId: "new" }, ["dependencyAdded", "dependencyRemoved"]],
    ["segments", { id: "private", duration: 1, status: "todo" }, { id: "private", duration: 2, status: "done" }, ["segmentDuration", "segmentStatus"]],
    ["exceptions", { id: "private", startDate: "start" }, { id: "private", startDate: "next" }, ["exceptionStart"]],
    ["tasks", { id: "private", title: "old" }, { id: "private", title: "new" }, ["templateTaskTitle"]],
  ] as const)("identifies detailed %s changes without values", (field, oldRow, newRow, labels) => {
    const before = JSON.stringify({ [field]: [oldRow] });
    const after = JSON.stringify({ [field]: [newRow] });
    const event = describeChanges(field === "tasks" ? "epicTemplates" : "tasks", [{ id: "private", before, after }], 0, 1, 0);
    expect(event.fields).toEqual([field, ...labels]);
    expect(JSON.stringify(event)).not.toContain("private");
  });

  it("limits nested work and accepts only known decisions and safe row counts", () => {
    const after = JSON.stringify({ segments: Array(513).fill({ id: "private" }) });
    expect(describeChanges("tasks", [{ id: "private", before: "{}", after }], 0, 1, 0)).toMatchObject({ detailsLimited: true });
    for (const decision of ["replace", "sum", "update-rate", "ignore-role", "skip-payment", "delete", "include"]) {
      const fields = { decision, duplicateCount: 1, excludedCount: 2, blockedCount: 3, removedCount: 4 };
      expect(sanitizeEvent({ event: "client.action", ...fields })).toMatchObject(fields);
    }
    expect(sanitizeEvent({ event: "client.action", decision: "private" })).not.toHaveProperty("decision");
  });

  it("uses the same object key as the operator and samples at most six objects", async () => {
    const keys = await objectKeys(Array(100).fill("task"));
    expect(keys).toHaveLength(6);
    expect(keys[0]).toBe(createHash("sha256").update("object\0task").digest("hex").slice(0, 32));
  });
});
