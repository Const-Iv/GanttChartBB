import type {
  Group,
  Resource,
  ResourceCalendar,
  Task,
  TaskAssignment,
  WorkNorm,
} from "@/lib/types";

export const LARGE_PROJECT_TASK_COUNT = 2600;
export const LARGE_PROJECT_ASSIGNMENT_COUNT = 2450;

export type LargeProjectFixture = {
  tasks: Task[];
  groups: Group[];
  assignments: TaskAssignment[];
  resources: Resource[];
  resourceCalendars: ResourceCalendar[];
  workNorms: WorkNorm[];
};

const RESOURCE_COUNT = 35;
const GROUP_COUNT = 20;

export const buildLargeProjectFixture = (): LargeProjectFixture => {
  const groups = Array.from({ length: GROUP_COUNT }, (_, index): Group => ({
    id: `large-group-${index + 1}`,
    name: `Large group ${index + 1}`,
    color: "#FFD200",
    isCollapsed: false,
    order: index,
  }));
  const resources = Array.from({ length: RESOURCE_COUNT }, (_, index): Resource => ({
    id: `large-resource-${index + 1}`,
    firstName: "QA",
    lastName: `Resource ${String(index + 1).padStart(2, "0")}`,
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 0,
    isActive: true,
  }));
  const workNorms: WorkNorm[] = [{
    id: "large-work-norm",
    taskTypeId: "large-task-type",
    unitCount: 1,
    minutesPerUnit: 60,
  }];
  const tasks = Array.from({ length: LARGE_PROJECT_TASK_COUNT }, (_, index): Task => {
    const groupIndex = index % groups.length;
    return {
      id: `large-task-${index + 1}`,
      name: `Large task ${index + 1}`,
      startDate: new Date(Date.UTC(2026, 0, 5 + (index % 20), 12)),
      duration: 1 + (index % 3),
      dependencies: index > 0 && index % 5 === 0
        ? [{ predecessorId: `large-task-${index}`, type: "FS", lag: 0 }]
        : [],
      status: "todo",
      groupId: groups[groupIndex].id,
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: Math.floor(index / groups.length),
      taskTypeId: "large-task-type",
      workUnits: 8,
      work: 8,
      assignedResources: index < LARGE_PROJECT_ASSIGNMENT_COUNT
        ? [resources[index % resources.length].id]
        : [],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
    };
  });
  const assignments = tasks
    .slice(0, LARGE_PROJECT_ASSIGNMENT_COUNT)
    .map((task, index): TaskAssignment => ({
      taskId: task.id,
      resourceId: resources[index % resources.length].id,
      units: 100,
      actualHours: 0,
    }));
  const resourceCalendars = resources.map((resource): ResourceCalendar => ({
    resourceId: resource.id,
    workingDays: [1, 2, 3, 4, 5],
    workingHoursPerDay: 8,
    exceptions: [],
  }));

  return { tasks, groups, assignments, resources, resourceCalendars, workNorms };
};
