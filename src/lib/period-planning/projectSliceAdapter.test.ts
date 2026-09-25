import { describe, expect, it } from "vitest";

import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot, Task } from "@/lib/types";

const task = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-05-18T00:00:00.000Z"),
  duration: 2,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: 16,
  assignedResources: ["res-1"],
  progress: 0,
  ...overrides,
});

const request: PeriodPlanningRequest = {
  kind: "custom",
  range: {
    kind: "custom",
    id: "custom",
    label: "Custom",
    startDate: "2026-05-18",
    endDate: "2026-05-24",
  },
  freezeMode: "status",
  freezeBoundary: "2026-05-18",
  budgetRows: [],
  availabilityDrafts: [],
};

const snapshot = (tasksData: Task[]): ProjectSnapshot => ({
  tasksData,
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [{ id: "role-1", name: "Role", color: "#000" }],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: "role-1",
      color: "#000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-05-18T00:00:00.000Z"),
  projectName: "Project",
});

describe("period planning project slice adapter", () => {
  it("keeps done tasks fixed and converts todo tasks to scenario lines", () => {
    const result = adaptProjectSliceToScenarioInput({
      snapshot: snapshot([
        task({ id: "done", status: "done", progress: 100 }),
        task({ id: "todo", name: "Future", status: "todo", order: 2 }),
      ]),
      request,
    });

    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({
      id: "period-task-todo",
      title: "Future",
      customHoursPerUnit: 16,
      assignments: [{ resourceId: "res-1" }],
    });
    expect(result.freezeResults.find((item) => item.taskId === "done")?.scope).toBe("fixed");
  });

  it("preserves dependencies between recalculated tasks", () => {
    const result = adaptProjectSliceToScenarioInput({
      snapshot: snapshot([
        task({ id: "first", order: 1 }),
        task({
          id: "second",
          order: 2,
          dependencies: [{ predecessorId: "first", type: "FS", lag: 0 }],
        }),
      ]),
      request,
    });

    expect(result.lines.find((line) => line.id === "period-task-second")?.dependencies).toEqual([
      {
        predecessorLineId: "period-task-first",
        type: "FS",
        lag: 0,
      },
    ]);
  });

  it("keeps planned time before boundary and only includes unfinished remainders", () => {
    const result = adaptProjectSliceToScenarioInput({
      snapshot: snapshot([
        task({
          id: "before-todo",
          name: "Before todo",
          startDate: new Date("2026-05-10T00:00:00.000Z"),
          duration: 2,
          status: "todo",
          order: 1,
        }),
        task({
          id: "split-todo",
          name: "Split todo",
          startDate: new Date("2026-05-16T00:00:00.000Z"),
          duration: 4,
          manualWorkingDates: ["2026-05-16", "2026-05-17"],
          status: "todo",
          work: 32,
          order: 2,
        }),
        task({
          id: "done-before",
          name: "Done before",
          startDate: new Date("2026-05-12T00:00:00.000Z"),
          duration: 2,
          status: "done",
          progress: 100,
          order: 3,
        }),
      ]),
      request: {
        ...request,
        freezeMode: "boundary",
        freezeBoundary: "2026-05-18",
      },
    });

    expect(result.lines.map((line) => line.id)).toEqual(["period-task-before-todo", "period-task-split-todo"]);
    expect(result.lines[1]).toMatchObject({
      id: "period-task-split-todo",
      customHoursPerUnit: 32,
    });
    expect(result.freezeResults.find((item) => item.taskId === "before-todo")?.scope).toBe("remainder");
    expect(result.freezeResults.find((item) => item.taskId === "split-todo")?.scope).toBe("remainder");
    expect(result.freezeResults.find((item) => item.taskId === "done-before")?.scope).toBe("fixed");
  });

  it("keeps dependency from fixed predecessor as earliest start constraint", () => {
    const result = adaptProjectSliceToScenarioInput({
      snapshot: snapshot([
        task({ id: "done", status: "done", progress: 100, duration: 2 }),
        task({
          id: "future",
          order: 2,
          dependencies: [{ predecessorId: "done", type: "FS", lag: 1 }],
        }),
      ]),
      request,
    });

    const futureLine = result.lines.find((line) => line.id === "period-task-future");
    expect(futureLine?.dependencies).toEqual([]);
    expect(futureLine?.earliestStartDate).toBe("2026-05-20");
    expect(result.fixedTaskFinishDates.get("done")).toBe("2026-05-19");
  });

  it("preserves one shared epic block identity for sibling project tasks", () => {
    const result = adaptProjectSliceToScenarioInput({
      snapshot: snapshot([
        task({
          id: "epic-1",
          name: "Lesson 1",
          isParent: true,
          level: 0,
          order: 1,
        }),
        task({ id: "child-1", name: "Script", parentId: "epic-1", level: 1, order: 2 }),
        task({ id: "child-2", name: "Slides", parentId: "epic-1", level: 1, order: 3 }),
      ]),
      request,
    });

    expect(result.lines).toHaveLength(2);
    expect(result.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "period-task-child-1",
          epicId: "epic-1",
          epicName: "Lesson 1",
          epicGroupId: "group-1",
          epicGroupName: "Group",
        }),
        expect.objectContaining({
          id: "period-task-child-2",
          epicId: "epic-1",
          epicName: "Lesson 1",
          epicGroupId: "group-1",
          epicGroupName: "Group",
        }),
      ])
    );
  });
});
