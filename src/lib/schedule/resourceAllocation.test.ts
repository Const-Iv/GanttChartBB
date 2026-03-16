import { describe, expect, it } from "vitest";

import { calculatePlannedResourceAllocation } from "@/lib/schedule/resourceAllocation";
import type { Group, Resource, Task, TaskAssignment } from "@/lib/types";

const createTask = (overrides: Partial<Task>): Task => ({
  id: overrides.id ?? "task-1",
  name: overrides.name ?? "Task",
  startDate: overrides.startDate ?? new Date("2026-02-25T00:00:00"),
  duration: overrides.duration ?? 1,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-1",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 1,
  taskTypeId: overrides.taskTypeId ?? null,
  workUnits: overrides.workUnits ?? 1,
  work: overrides.work ?? 1,
  assignedResources: overrides.assignedResources ?? ["res-1"],
  constraintType: overrides.constraintType ?? "ASAP",
  constraintDate: overrides.constraintDate ?? null,
  progress: overrides.progress ?? 0,
  actualStart: overrides.actualStart ?? null,
  actualFinish: overrides.actualFinish ?? null,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
  segments: overrides.segments,
  plannedDailyHours: overrides.plannedDailyHours,
});

const makeAssignmentsByTask = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    const items = map.get(assignment.taskId) || [];
    items.push(assignment);
    map.set(assignment.taskId, items);
  });
  return map;
};

const makeAssignmentsByResource = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    const items = map.get(assignment.resourceId) || [];
    items.push(assignment);
    map.set(assignment.resourceId, items);
  });
  return map;
};

describe("resourceAllocation", () => {
  it("keeps overlapping planned work on the same day (overload is not auto-trimmed)", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Петр",
        lastName: "Палыч",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];

    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const tasks: Task[] = [
      createTask({
        id: "task-1",
        order: 1,
        startDate: new Date("2026-02-24T00:00:00"),
        duration: 1,
        work: 1,
      }),
      createTask({
        id: "task-2",
        order: 2,
        startDate: new Date("2026-02-24T00:00:00"),
        duration: 1,
        work: 1,
      }),
    ];

    const assignments: TaskAssignment[] = [
      { taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 },
      { taskId: "task-2", resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks,
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (task) => task.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-02-24"]).toBe(2);
    expect(result.spilloverByTaskId.size).toBe(0);
  });

  it("keeps total 3h when 2h task and 1h task start on the same date for 1h/day resource", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Иван",
        lastName: "Саныч",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];

    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const tasks: Task[] = [
      createTask({
        id: "task-1",
        order: 1,
        startDate: new Date("2026-02-24T00:00:00"),
        duration: 2,
        work: 2,
      }),
      createTask({
        id: "task-2",
        order: 2,
        startDate: new Date("2026-02-24T00:00:00"),
        duration: 1,
        work: 1,
      }),
    ];

    const assignments: TaskAssignment[] = [
      { taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 },
      { taskId: "task-2", resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks,
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (task) => task.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-02-24"]).toBe(2);
    expect(load["2026-02-25"]).toBe(1);
    expect(result.spilloverByTaskId.size).toBe(0);

    const task1Load = result.taskResourceLoadMap.get("task-1")?.get("res-1") || {};
    const task2Load = result.taskResourceLoadMap.get("task-2")?.get("res-1") || {};
    expect(task1Load["2026-02-24"]).toBe(1);
    expect(task1Load["2026-02-25"]).toBe(1);
    expect(task2Load["2026-02-24"]).toBe(1);
  });

  it("не переключается на fallback duration×capacity при маленьких ненулевых часах задачи", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Ольга",
        lastName: "К.",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 10,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const tasks: Task[] = [
      createTask({
        id: "task-small",
        startDate: new Date("2026-02-24T00:00:00"),
        duration: 5,
        work: 0.2,
      }),
    ];
    const assignments: TaskAssignment[] = [
      { taskId: "task-small", resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks,
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (task) => task.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 2 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    const totalAllocated = Object.values(load).reduce((sum, value) => sum + value, 0);
    expect(totalAllocated).toBeCloseTo(0.2, 6);
    expect(load["2026-02-24"]).toBeCloseTo(0.2, 6);
    expect(result.spilloverByTaskId.size).toBe(0);
  });

  it("distributes 2h + 1h over 25/26/27 Feb for resource with 1h per day", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Петр",
        lastName: "Палыч",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];

    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const tasks: Task[] = [
      createTask({
        id: "task-1",
        order: 1,
        startDate: new Date("2026-02-25T00:00:00"),
        duration: 2,
        work: 2,
      }),
      createTask({
        id: "task-2",
        order: 2,
        startDate: new Date("2026-02-27T00:00:00"),
        duration: 1,
        work: 1,
      }),
    ];

    const assignments: TaskAssignment[] = [
      { taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 },
      { taskId: "task-2", resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks,
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (task) => task.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-02-25"]).toBe(1);
    expect(load["2026-02-26"]).toBe(1);
    expect(load["2026-02-27"]).toBe(1);
    expect(result.spilloverByTaskId.size).toBe(0);
  });

  it("writes spillover when task window is shorter than required hours", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Петр",
        lastName: "Палыч",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const tasks: Task[] = [
      createTask({
        id: "task-1",
        startDate: new Date("2026-02-25T00:00:00"),
        duration: 1,
        work: 2,
      }),
    ];
    const assignments: TaskAssignment[] = [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 }];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks,
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (task) => task.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-02-25"]).toBe(1);
    expect(result.spilloverByTaskId.get("task-1")).toBe(1);
  });

  it("keeps manual weekend plannedDailyHours in load map instead of spilling them away", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Константин",
        lastName: "И.",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const task = createTask({
      id: "task-manual-weekend-profile",
      startDate: new Date("2026-03-20T00:00:00"),
      duration: 2,
      work: 2,
      manualWorkingDates: ["2026-03-21"],
      plannedDailyHours: {
        "2026-03-09": 1,
        "2026-03-10": 1,
      },
    });
    const assignments: TaskAssignment[] = [
      { taskId: task.id, resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks: [task],
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (item) => item.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: (_resourceId, date) => ![0, 6].includes(date.getDay()),
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-03-20"]).toBeCloseTo(1, 6);
    expect(load["2026-03-21"]).toBeCloseTo(1, 6);
    expect(result.spilloverByTaskId.size).toBe(0);
  });

  it("keeps manual weekend work-based hours in load map", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Константин",
        lastName: "И.",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const task = createTask({
      id: "task-manual-weekend-work",
      startDate: new Date("2026-03-20T00:00:00"),
      duration: 2,
      work: 2,
      manualWorkingDates: ["2026-03-21"],
    });
    const assignments: TaskAssignment[] = [
      { taskId: task.id, resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks: [task],
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (item) => item.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: (_resourceId, date) => ![0, 6].includes(date.getDay()),
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-03-20"]).toBeCloseTo(1, 6);
    expect(load["2026-03-21"]).toBeCloseTo(1, 6);
    expect(result.spilloverByTaskId.size).toBe(0);
  });

  it("still spills hours when resource is unavailable on a non-manual task day", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Константин",
        lastName: "И.",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 5,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const task = createTask({
      id: "task-unavailable-working-day",
      startDate: new Date("2026-03-20T00:00:00"),
      duration: 1,
      work: 1,
    });
    const assignments: TaskAssignment[] = [
      { taskId: task.id, resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks: [task],
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (item) => item.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 1 }),
      isResourceAvailableOnDate: () => false,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-03-20"]).toBeUndefined();
    expect(result.spilloverByTaskId.get(task.id)).toBeCloseTo(1, 6);
  });

  it("prioritizes plannedDailyHours over segments/work and remaps profile to current task window", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Сегмент",
        lastName: "Тест",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 10,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const task = createTask({
      id: "task-segmented",
      startDate: new Date("2026-02-25T00:00:00"),
      duration: 2,
      work: 9, // must be ignored in favor of explicit planned profile
      plannedDailyHours: {
        // Dates from scenario slot are historical; allocation must follow current task window (25/26).
        "2026-03-09": 1,
        "2026-03-10": 0.5,
      },
      segments: [
        {
          id: "segment-1",
          startDate: new Date("2026-02-25T00:00:00"),
          duration: 1,
          status: "todo",
          loadHours: 1,
        },
        {
          id: "segment-2",
          startDate: new Date("2026-02-26T00:00:00"),
          duration: 1,
          status: "todo",
          loadHours: 0.5,
        },
      ],
    });
    const assignments: TaskAssignment[] = [
      { taskId: task.id, resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks: [task],
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (item) => item.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 4 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-02-25"]).toBeCloseTo(1, 6);
    expect(load["2026-02-26"]).toBeCloseTo(0.5, 6);
    expect(result.spilloverByTaskId.size).toBe(0);
    const taskLoad = result.taskResourceLoadMap.get(task.id)?.get("res-1") || {};
    expect(taskLoad["2026-02-25"]).toBeCloseTo(1, 6);
    expect(taskLoad["2026-02-26"]).toBeCloseTo(0.5, 6);
  });

  it("writes spillover when plannedDailyHours has more days than current task window", () => {
    const resources: Resource[] = [
      {
        id: "res-1",
        firstName: "Профиль",
        lastName: "Окно",
        nickname: "",
        roleId: null,
        color: "#000000",
        maxUnits: 10,
        hourlyRate: 100,
        isActive: true,
      },
    ];
    const groups: Group[] = [{ id: "group-1", name: "G", color: "#000", isCollapsed: false, order: 0 }];
    const task = createTask({
      id: "task-profile-overflow",
      startDate: new Date("2026-02-25T00:00:00"),
      duration: 1,
      work: 10,
      plannedDailyHours: {
        "2026-03-09": 0.8,
        "2026-03-10": 0.6,
      },
    });
    const assignments: TaskAssignment[] = [
      { taskId: task.id, resourceId: "res-1", units: 100, actualHours: 0 },
    ];

    const result = calculatePlannedResourceAllocation({
      activeResources: resources,
      tasks: [task],
      groups,
      assignmentsByResourceIdMap: makeAssignmentsByResource(assignments),
      assignmentsByTaskIdMap: makeAssignmentsByTask(assignments),
      resourceByIdMap: new Map(resources.map((resource) => [resource.id, resource])),
      getTaskWorkHours: (item) => item.work ?? 0,
      getResourceCalendar: () => ({ workingHoursPerDay: 4 }),
      isResourceAvailableOnDate: () => true,
      maxAllocationDays: 30,
      skipParentTasks: true,
    });

    const load = result.resourceLoadMap.get("res-1") || {};
    expect(load["2026-02-25"]).toBeCloseTo(0.8, 6);
    expect(result.spilloverByTaskId.get(task.id)).toBeCloseTo(0.6, 6);
  });
});
