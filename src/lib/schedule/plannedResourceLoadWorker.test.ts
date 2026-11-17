import { describe, expect, it } from "vitest";

import {
  calculatePlannedResourceAllocationFromSnapshot,
  deserializePlannedResourceAllocation,
  type PlannedResourceLoadSnapshot,
} from "@/lib/schedule/plannedResourceLoadSnapshot";
import { processPlannedResourceLoadWorkerRequest } from "@/lib/schedule/plannedResourceLoadWorker";
import { resolveResourceCalendarForDate } from "@/lib/resources/resourceCalendar";
import type { Group, Resource, ResourceCalendar, ResourceLoadEntry, Task, TaskAssignment, WorkNorm } from "@/lib/types";

const groups: Group[] = [{ id: "group-1", name: "Group", color: "#000000", isCollapsed: false, order: 0 }];
const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "Илья",
    lastName: "Чернышов",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 0,
    isActive: true,
  },
];
const resourceCalendars: ResourceCalendar[] = [
  {
    resourceId: "res-1",
    workingDays: [1, 2, 3, 4, 5],
    workingHoursPerDay: 8,
    exceptions: [],
  },
];
const resourceLoads: ResourceLoadEntry[] = [];
const workNorms: WorkNorm[] = [
  {
    id: "norm-1",
    taskTypeId: "type-1",
    unitCount: 1,
    minutesPerUnit: 60,
  },
];

const makeTask = (id: string, dateKeyOffset: number, work: number): Task => ({
  id,
  name: id,
  startDate: new Date(`2026-03-${String(3 + dateKeyOffset).padStart(2, "0")}T00:00:00.000Z`),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: dateKeyOffset,
  taskTypeId: "type-1",
  progress: 0,
  work,
  assignedResources: ["res-1"],
});

const makeSnapshot = (tasks: Task[], assignments: TaskAssignment[]): PlannedResourceLoadSnapshot => ({
  tasks,
  groups,
  assignments,
  resources,
  resourceCalendars,
  resourceLoads,
  workNorms,
  maxAllocationDays: 30,
});

describe("plannedResourceLoadWorker", () => {
  it("keeps prepared calendars equivalent to the legacy resolver for the complete allocation", () => {
    const input = makeSnapshot([makeTask("dated", 0, 20)], [{ taskId: "dated", resourceId: "res-1", units: 100, actualHours: 0 }]);
    input.resourceLoads = [
      { id: "initial", resourceId: "res-1", effectiveDate: new Date("2026-01-01T12:00:00Z"), maxUnits: 40 },
      { id: "later", resourceId: "res-1", effectiveDate: new Date("2026-01-07T12:00:00Z"), maxUnits: 20 },
    ];
    const before = structuredClone(input);
    const prepared = calculatePlannedResourceAllocationFromSnapshot(input);
    const legacy = calculatePlannedResourceAllocationFromSnapshot(input,
      (id, date = new Date()) => resolveResourceCalendarForDate(id, date, input));
    expect(prepared).toEqual(legacy);
    expect(input).toEqual(before);
  });

  it("matches the direct planned allocation result", () => {
    const snapshot = makeSnapshot(
      [makeTask("task-1", 0, 4), makeTask("task-2", 1, 2)],
      [
        { taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 },
        { taskId: "task-2", resourceId: "res-1", units: 100, actualHours: 0 },
      ]
    );

    const direct = calculatePlannedResourceAllocationFromSnapshot(snapshot);
    const response = processPlannedResourceLoadWorkerRequest({
      requestId: "req-1",
      snapshot,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) return;

    const fromWorker = deserializePlannedResourceAllocation(response.result, snapshot.resources);

    expect([...fromWorker.resourceLoadMap.entries()]).toEqual([...direct.resourceLoadMap.entries()]);
    expect(
      [...fromWorker.taskResourceLoadMap.entries()].map(([taskId, resourceMap]) => [
        taskId,
        [...resourceMap.entries()],
      ])
    ).toEqual(
      [...direct.taskResourceLoadMap.entries()].map(([taskId, resourceMap]) => [
        taskId,
        [...resourceMap.entries()],
      ])
    );
    expect([...fromWorker.spilloverByTaskId.entries()]).toEqual([...direct.spilloverByTaskId.entries()]);
  });

  it("still returns non-empty load map for a payload above the old lightweight threshold", () => {
    const taskCount = 120;
    const tasks = Array.from({ length: taskCount }, (_, index) => makeTask(`task-${index}`, index % 5, 1));
    const assignments = tasks.map((task) => ({
      taskId: task.id,
      resourceId: "res-1",
      units: 100,
      actualHours: 0,
    }));
    const snapshot = makeSnapshot(tasks, assignments);

    const response = processPlannedResourceLoadWorkerRequest({
      requestId: "req-large",
      snapshot,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) return;

    const allocation = deserializePlannedResourceAllocation(response.result, snapshot.resources);
    const resourceLoad = allocation.resourceLoadMap.get("res-1") ?? {};
    const totalAllocated = Object.values(resourceLoad).reduce((sum, value) => sum + value, 0);

    expect(taskCount * assignments.length).toBeGreaterThan(8000);
    expect(totalAllocated).toBeGreaterThan(0);
  });
});
