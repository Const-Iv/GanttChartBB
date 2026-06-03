import { describe, expect, it } from "vitest";
import type { Resource, Task, TaskAssignment } from "@/lib/types";
import {
  applyTimeDoctorParentActualRepairPlan,
  buildTimeDoctorParentActualRepairPlan,
} from "@/lib/import/timeDoctorParentActualRepair";

const createTask = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Админ",
  startDate: new Date("2026-04-28T19:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  assignedResources: ["res-ilya"],
  ...overrides,
});

const createResource = (overrides: Partial<Resource>): Resource => ({
  id: "res-ilya",
  firstName: "Ilya",
  lastName: "Chernyshov",
  roleId: null,
  color: "#111827",
  maxUnits: 40,
  hourlyRate: 10,
  isActive: true,
  ...overrides,
});

const createAssignment = (overrides: Partial<TaskAssignment>): TaskAssignment => ({
  taskId: "task-1",
  resourceId: "res-ilya",
  units: 100,
  actualHours: 0,
  ...overrides,
});

describe("timeDoctorParentActualRepair", () => {
  it("переносит parent-факт Админ Ильи на единственный direct leaf child и очищает parent", () => {
    const parent = createTask({
      id: "task-admin-parent",
      isParent: true,
      parentId: null,
      level: 0,
    });
    const directChild = createTask({
      id: "task-admin-ilya-child",
      parentId: parent.id,
      level: 1,
      isParent: false,
      actualStart: new Date("2026-04-29T00:00:00.000Z"),
    });
    const laterTopLevel = createTask({
      id: "task-admin-ilya-later",
      parentId: null,
      isParent: false,
      startDate: new Date("2026-05-06T19:00:00.000Z"),
    });
    const assignments = [
      createAssignment({
        taskId: parent.id,
        resourceId: "res-ilya",
        actualHours: 428 / 3600,
        actualDaily: { "2026-04-28": 428 / 3600 },
      }),
      createAssignment({
        taskId: directChild.id,
        resourceId: "res-ilya",
        actualHours: 654 / 3600,
        actualDaily: { "2026-04-29": 654 / 3600 },
      }),
      createAssignment({
        taskId: laterTopLevel.id,
        resourceId: "res-ilya",
        actualHours: 996 / 3600,
        actualDaily: { "2026-05-07": 996 / 3600 },
      }),
    ];

    const plan = buildTimeDoctorParentActualRepairPlan({
      tasks: [parent, directChild, laterTopLevel],
      assignments,
      resources: [createResource({})],
    });

    expect(plan.repairableIssues).toHaveLength(1);
    expect(plan.blockedIssues).toHaveLength(0);
    expect(plan.repairableIssues[0]).toMatchObject({
      parentTaskId: parent.id,
      targetTaskId: directChild.id,
      dateKey: "2026-04-28",
    });
    expect(plan.repairableIssues[0].hours).toBeCloseTo(428 / 3600, 8);

    const result = applyTimeDoctorParentActualRepairPlan({
      assignments,
      repairPlan: plan,
    });

    expect(result.repairedIssueIds).toEqual([plan.repairableIssues[0].id]);
    expect(result.assignments.find(assignment => assignment.taskId === parent.id)?.actualHours).toBe(0);
    expect(result.assignments.find(assignment => assignment.taskId === parent.id)?.actualDaily).toBeUndefined();
    const directChildDaily = result.assignments.find(assignment => assignment.taskId === directChild.id)?.actualDaily;
    expect(directChildDaily?.["2026-04-28"]).toBeCloseTo(428 / 3600, 8);
    expect(directChildDaily?.["2026-04-29"]).toBeCloseTo(654 / 3600, 8);
  });

  it("не переносит parent-факт, если есть несколько direct leaf кандидатов того же ресурса", () => {
    const parent = createTask({ id: "task-admin-parent", isParent: true });
    const firstChild = createTask({ id: "task-admin-child-a", parentId: parent.id, level: 1 });
    const secondChild = createTask({ id: "task-admin-child-b", parentId: parent.id, level: 1 });
    const assignments = [
      createAssignment({
        taskId: parent.id,
        actualHours: 428 / 3600,
        actualDaily: { "2026-04-28": 428 / 3600 },
      }),
    ];

    const plan = buildTimeDoctorParentActualRepairPlan({
      tasks: [parent, firstChild, secondChild],
      assignments,
      resources: [createResource({})],
    });

    expect(plan.repairableIssues).toHaveLength(0);
    expect(plan.blockedIssues).toEqual([
      expect.objectContaining({
        parentTaskId: parent.id,
        targetTaskId: null,
        candidateTaskIds: [firstChild.id, secondChild.id],
        reason: "ambiguous-target",
      }),
    ]);
  });
});
