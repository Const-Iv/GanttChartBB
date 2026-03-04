import { describe, expect, it } from "vitest";

import { buildMilestoneMarkers } from "@/lib/gantt/milestoneMarkers";
import type { Group, Task } from "@/lib/types";

type TaskFactoryInput = {
  id: string;
  name: string;
  startDate: Date;
  groupId: string;
  isMilestone?: boolean;
  isParent?: boolean;
};

const createTask = ({
  id,
  name,
  startDate,
  groupId,
  isMilestone = false,
  isParent = false,
}: TaskFactoryInput): Task => ({
  id,
  name,
  startDate,
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId,
  parentId: null,
  isParent,
  isMilestone,
  isCollapsed: false,
  level: 0,
  order: 0,
  taskTypeId: null,
  workUnits: undefined,
  work: undefined,
  assignedResources: [],
  constraintType: "ASAP",
  constraintDate: null,
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  manualWorkingDates: [],
});

const groups: Group[] = [
  {
    id: "group-1",
    name: "Новая группа",
    color: "#FFD200",
    isCollapsed: false,
    order: 0,
  },
  {
    id: "group-2",
    name: "Вторая группа",
    color: "#00AEEF",
    isCollapsed: false,
    order: 1,
  },
];

describe("buildMilestoneMarkers", () => {
  it("returns day aggregate for a single milestone", () => {
    const projectStartDate = new Date(2026, 11, 1);
    const markers = buildMilestoneMarkers({
      tasks: [
        createTask({
          id: "task-1",
          name: "Веха A",
          startDate: new Date(2026, 11, 3),
          groupId: "group-1",
          isMilestone: true,
        }),
      ],
      projectStartDate,
      totalProjectDays: 10,
      groups,
    });

    const aggregate = markers.getDayAggregate(2);
    expect(aggregate.milestoneCount).toBe(1);
    expect(aggregate.milestoneTitle).toContain("Вехи: 1");
    expect(aggregate.milestoneTitle).toContain("◆ Веха A (Новая группа)");
  });

  it("aggregates several milestones in one day and applies title limit", () => {
    const projectStartDate = new Date(2026, 11, 1);
    const tasks = [
      createTask({
        id: "task-1",
        name: "Веха 1",
        startDate: new Date(2026, 11, 2),
        groupId: "group-1",
        isMilestone: true,
      }),
      createTask({
        id: "task-2",
        name: "Веха 2",
        startDate: new Date(2026, 11, 2),
        groupId: "group-2",
        isMilestone: true,
      }),
      createTask({
        id: "task-3",
        name: "Веха 3",
        startDate: new Date(2026, 11, 2),
        groupId: "group-2",
        isMilestone: true,
      }),
    ];

    const markers = buildMilestoneMarkers({
      tasks,
      projectStartDate,
      totalProjectDays: 10,
      groups,
      titleLimit: 2,
    });

    const aggregate = markers.getDayAggregate(1);
    expect(aggregate.milestoneCount).toBe(3);
    expect(aggregate.milestoneTitle).toContain("Вехи: 3");
    expect(aggregate.milestoneTitle).toContain("◆ Веха 1 (Новая группа)");
    expect(aggregate.milestoneTitle).toContain("◆ Веха 2 (Вторая группа)");
    expect(aggregate.milestoneTitle).toContain("+1 еще");
  });

  it("aggregates milestones in collapsed range", () => {
    const projectStartDate = new Date(2026, 11, 1);
    const markers = buildMilestoneMarkers({
      tasks: [
        createTask({
          id: "task-1",
          name: "Веха A",
          startDate: new Date(2026, 11, 2),
          groupId: "group-1",
          isMilestone: true,
        }),
        createTask({
          id: "task-2",
          name: "Веха B",
          startDate: new Date(2026, 11, 4),
          groupId: "group-2",
          isMilestone: true,
        }),
      ],
      projectStartDate,
      totalProjectDays: 10,
      groups,
    });

    const aggregate = markers.getRangeAggregate(1, 3);
    expect(aggregate.milestoneCount).toBe(2);
    expect(aggregate.milestoneTitle).toContain("Вехи: 2");
    expect(aggregate.milestones.map(item => item.taskId)).toEqual(["task-1", "task-2"]);
  });

  it("ignores milestones outside of project range", () => {
    const projectStartDate = new Date(2026, 11, 1);
    const markers = buildMilestoneMarkers({
      tasks: [
        createTask({
          id: "task-1",
          name: "Внутри диапазона",
          startDate: new Date(2026, 11, 1),
          groupId: "group-1",
          isMilestone: true,
        }),
        createTask({
          id: "task-2",
          name: "Вне диапазона",
          startDate: new Date(2026, 11, 30),
          groupId: "group-2",
          isMilestone: true,
        }),
      ],
      projectStartDate,
      totalProjectDays: 5,
      groups,
    });

    expect(markers.getDayAggregate(0).milestoneCount).toBe(1);
    expect(markers.getRangeAggregate(0, 4).milestoneCount).toBe(1);
    expect(markers.getRangeAggregate(5, 20).milestoneCount).toBe(0);
  });
});
