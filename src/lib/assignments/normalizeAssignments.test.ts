import { describe, expect, it } from "vitest";

import { normalizeTaskAssignments } from "@/lib/assignments/normalizeAssignments";
import type { TaskAssignment } from "@/lib/types";

const makeAssignment = (overrides: Partial<TaskAssignment> & Pick<TaskAssignment, "taskId" | "resourceId">): TaskAssignment => ({
  taskId: overrides.taskId,
  resourceId: overrides.resourceId,
  units: overrides.units ?? 100,
  actualHours: overrides.actualHours ?? 0,
  actualDaily: overrides.actualDaily,
});

describe("normalizeTaskAssignments", () => {
  it("preserves separate resources assigned to the same task", () => {
    const assignments = normalizeTaskAssignments([
      makeAssignment({
        taskId: "task-shared",
        resourceId: "resource-a",
        actualHours: 0.75,
        actualDaily: { "2026-04-28": 0.75 },
      }),
      makeAssignment({
        taskId: "task-shared",
        resourceId: "resource-b",
        actualHours: 1.05,
        actualDaily: { "2026-04-28": 1.05 },
      }),
    ]);

    expect(assignments).toHaveLength(2);
    expect(assignments.map(assignment => `${assignment.taskId}:${assignment.resourceId}`)).toEqual([
      "task-shared:resource-a",
      "task-shared:resource-b",
    ]);
  });

  it("keeps the last assignment for the same task and resource pair", () => {
    const assignments = normalizeTaskAssignments([
      makeAssignment({
        taskId: "task-shared",
        resourceId: "resource-a",
        actualHours: 0.5,
        actualDaily: { "2026-04-28": 0.5 },
      }),
      makeAssignment({
        taskId: "task-shared",
        resourceId: "resource-a",
        actualHours: 1.25,
        actualDaily: { "2026-04-28": 1.25 },
      }),
    ]);

    expect(assignments).toEqual([
      expect.objectContaining({
        taskId: "task-shared",
        resourceId: "resource-a",
        actualHours: 1.25,
        actualDaily: { "2026-04-28": 1.25 },
      }),
    ]);
  });
});
