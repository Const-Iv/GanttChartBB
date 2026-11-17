import { buildPeriodWorkLedger, type PeriodWorkLedger } from "./workLedger";
import {
  getPeriodPlanningTaskEndDateKey,
  type PeriodPlanningTaskFreezeResult,
} from "@/lib/period-planning/freezePolicy";
import { applyAvailabilityDraftsToCalendars } from "@/lib/period-planning/availabilityDrafts";
import { getFsRequiredStart } from "@/lib/schedule/dependencyRules";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type {
  Dependency,
  ProjectSnapshot,
  ScenarioCatalog,
  ScenarioDependency,
  ScenarioLine,
  Task,
} from "@/lib/types";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";

const PERIOD_PLANNING_TASK_TYPE_ID = "__period_planning_work";
const PERIOD_PLANNING_TASK_TYPE_NAME = "Period planning work";

const formatDateKey = formatProjectDateKey;

const getTaskLineId = (taskId: string): string => `period-task-${taskId}`;

const toScenarioDependency = (
  dependency: Dependency,
  lineIdByTaskId: Map<string, string>,
): ScenarioDependency | null => {
  const predecessorLineId = lineIdByTaskId.get(dependency.predecessorId);
  if (!predecessorLineId) return null;
  return {
    predecessorLineId,
    type: dependency.type,
    lag: dependency.lag || 0,
  };
};

const getFixedPredecessorEarliestStartDate = ({
  task,
  taskById,
  freezeByTaskId,
  lineIdByTaskId,
}: {
  task: Task;
  taskById: Map<string, Task>;
  freezeByTaskId: Map<string, PeriodPlanningTaskFreezeResult>;
  lineIdByTaskId: Map<string, string>;
}): string | undefined => {
  const requiredStarts = (task.dependencies ?? [])
    .filter((dependency) => !lineIdByTaskId.has(dependency.predecessorId))
    .map((dependency) => {
      const predecessor = taskById.get(dependency.predecessorId);
      const predecessorFreeze = predecessor ? freezeByTaskId.get(predecessor.id) : null;
      if (!predecessor || predecessorFreeze?.scope !== "fixed") return null;
      return getFsRequiredStart(predecessor, dependency.lag || 0);
    })
    .filter((date): date is Date => date !== null)
    .sort((a, b) => b.getTime() - a.getTime());

  const latest = requiredStarts[0];
  return latest ? formatDateKey(latest) : undefined;
};

export interface PeriodPlanningScenarioTaskMapItem {
  taskId: string;
  lineId: string;
  scope: PeriodPlanningTaskFreezeResult["scope"];
  remainingHours: number;
}

export interface PeriodPlanningProjectSlice {
  lines: ScenarioLine[];
  catalog: ScenarioCatalog;
  taskMap: PeriodPlanningScenarioTaskMapItem[];
  freezeResults: PeriodPlanningTaskFreezeResult[];
  fixedTaskFinishDates: Map<string, string>;
  workLedger: PeriodWorkLedger;
  request: PeriodPlanningRequest;
}

export const adaptProjectSliceToScenarioInput = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): PeriodPlanningProjectSlice => {
  const resourceCalendars = applyAvailabilityDraftsToCalendars({
    resourceCalendars: snapshot.resourceCalendars,
    resources: snapshot.resources,
    availabilityDrafts: request.availabilityDrafts,
  });
  const taskById = new Map(snapshot.tasksData.map((task) => [task.id, task]));
  const groupById = new Map(snapshot.groups.map((group) => [group.id, group]));
  const workLedger = buildPeriodWorkLedger({ snapshot, request });
  const freezeResults = workLedger.entries;
  const resourceById = new Map(snapshot.resources.map((resource) => [resource.id, resource]));
  const taskTypeById = new Map(snapshot.taskTypes.map((taskType) => [taskType.id, taskType]));
  const firstAssignmentByTaskId = new Map<string, string>();
  for (const assignment of snapshot.assignments) {
    if (!firstAssignmentByTaskId.has(assignment.taskId)) firstAssignmentByTaskId.set(assignment.taskId, assignment.resourceId);
  }
  const freezeByTaskId = new Map(freezeResults.map((result) => [result.taskId, result]));
  const lineIdByTaskId = new Map<string, string>();
  const taskMap: PeriodPlanningScenarioTaskMapItem[] = [];
  const fixedTaskFinishDates = new Map<string, string>();

  freezeResults.forEach((result) => {
    if (result.scope !== "fixed") return;
    const task = taskById.get(result.taskId);
    if (task) {
      fixedTaskFinishDates.set(result.taskId, getPeriodPlanningTaskEndDateKey(task));
    }
  });

  snapshot.tasksData.forEach((task) => {
    const freeze = freezeByTaskId.get(task.id);
    const remainingHours = freeze && "movableRemainingHours" in freeze
      ? Number(freeze.movableRemainingHours) : freeze?.remainingHours ?? 0;
    if (!freeze || freeze.scope === "fixed" || remainingHours <= 0) return;
    const lineId = getTaskLineId(task.id);
    lineIdByTaskId.set(task.id, lineId);
    taskMap.push({
      taskId: task.id,
      lineId,
      scope: freeze.scope,
      remainingHours,
    });
  });

  const lines: ScenarioLine[] = taskMap.map((item) => {
    const task = taskById.get(item.taskId);
    if (!task) {
      throw new Error(`Task ${item.taskId} was not found while building period planning slice.`);
    }
    const resourceId = task.assignedResources?.find((id) => {
      const resource = resourceById.get(id);
      return resource && resource.isActive !== false;
    }) ?? firstAssignmentByTaskId.get(task.id) ?? null;
    const resource = resourceId ? resourceById.get(resourceId) : null;
    const roleId = resource?.roleId ?? taskTypeById.get(task.taskTypeId ?? "")?.preferredRoleIds?.[0] ?? null;
    const parentTask = task.parentId ? taskById.get(task.parentId) : null;
    const epicTask = parentTask?.isParent ? parentTask : null;
    const group = groupById.get(task.groupId);
    return {
      id: item.lineId,
      taskTypeId: task.taskTypeId || PERIOD_PLANNING_TASK_TYPE_ID,
      units: 1,
      customHoursPerUnit: item.remainingHours,
      title: task.name,
      ...(epicTask
        ? {
            epicId: epicTask.id,
            epicName: epicTask.name,
            epicGroupId: group?.id ?? task.groupId,
            epicGroupName: group?.name ?? "",
            epicGroupOrder: group?.order ?? 0,
            epicTypeOrder: epicTask.order,
          }
        : {}),
      roleId,
      earliestStartDate: getFixedPredecessorEarliestStartDate({
        task,
        taskById,
        freezeByTaskId,
        lineIdByTaskId,
      }),
      assignments: resourceId ? [{ resourceId }] : [],
      dependencies: (task.dependencies ?? [])
        .map((dependency) => toScenarioDependency(dependency, lineIdByTaskId))
        .filter((dependency): dependency is ScenarioDependency => dependency !== null),
    };
  });

  const needsFallbackTaskType = lines.some((line) => line.taskTypeId === PERIOD_PLANNING_TASK_TYPE_ID);
  const catalog: ScenarioCatalog = {
    roles: snapshot.roles,
    taskTypes: needsFallbackTaskType
      ? [
          ...snapshot.taskTypes,
          {
            id: PERIOD_PLANNING_TASK_TYPE_ID,
            name: PERIOD_PLANNING_TASK_TYPE_NAME,
            preferredRoleIds: [],
            defaultUnits: 1,
          },
        ]
      : snapshot.taskTypes,
    workNorms: snapshot.workNorms,
    resources: snapshot.resources,
    resourceRates: snapshot.resourceRates,
    resourceLoads: snapshot.resourceLoads,
    resourcePayments: snapshot.resourcePayments,
    resourceCalendars,
  };

  return {
    lines,
    catalog,
    taskMap,
    freezeResults,
    fixedTaskFinishDates,
    workLedger,
    request,
  };
};
