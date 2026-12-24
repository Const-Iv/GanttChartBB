import { buildProgressRollup } from "@/lib/progress/projectProgress";
import { getTaskWorkHours } from "@/lib/schedule/taskWorkHours";
import taskLoadModel from "@/lib/schedule/taskLoadModel";
import type { Task, TaskType, WorkNorm } from "@/lib/types";
import {
  buildTimeDoctorMaterializationPlan,
  buildTimeDoctorNewTargetPlannedHours,
  getTimeDoctorEffectiveTargetIdentityKey,
  type TimeDoctorCompletedConflict,
  type TimeDoctorImportPreview,
} from "@/lib/import/timeDoctorImportPlanner";

const { resolveDefaultTaskWorkUnits } = taskLoadModel;

export type TimeDoctorProgressForecastReason = {
  id: string;
  name: string;
};

export type TimeDoctorProgressForecast = {
  beforePercent: number;
  afterPercent: number;
  deltaPercent: number;
  newTasks: TimeDoctorProgressForecastReason[];
  reopenedTasks: TimeDoctorProgressForecastReason[];
};

const roundPercent = (value: number) => Math.round(value * 100) / 100;
const normalizeProgressValue = (progress: number) =>
  Math.max(0, Math.min(100, Math.round(progress / 5) * 5));
export const buildTimeDoctorProgressForecast = ({
  preview,
  completedConflicts,
  tasks,
  taskTypes,
  workNorms,
}: {
  preview: TimeDoctorImportPreview;
  completedConflicts: TimeDoctorCompletedConflict[];
  tasks: Task[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
}): TimeDoctorProgressForecast => {
  const before = buildProgressRollup(tasks, workNorms);
  const tasksAfter = tasks.map(task => ({ ...task }));
  const taskIndexById = new Map(tasksAfter.map((task, index) => [task.id, index]));
  const materialized = buildTimeDoctorMaterializationPlan(preview).decisions;
  const newTargetPlannedHours = buildTimeDoctorNewTargetPlannedHours(preview);
  const aliases = new Map(preview.newResources.map(r => [r.id, r.matchedResourceId || r.id]));
  const newDecisionGroups = new Map<string, typeof materialized>();

  materialized.forEach(decision => {
    if (
      decision.administrativeCategory ||
      decision.selectedTargetTaskId ||
      (!decision.createNewTaskConfirmed && !decision.selectedCatalogTaskTypeId)
    ) {
      if (decision.selectedTargetTaskId) {
        const index = taskIndexById.get(decision.selectedTargetTaskId);
        if (index === undefined) return;
        const task = tasksAfter[index];
        if (decision.completionAction === "mark-done" && task.status !== "done") {
          tasksAfter[index] = { ...task, status: "done", progress: 100 };
        }
      }
      return;
    }
    const key = getTimeDoctorEffectiveTargetIdentityKey(decision, aliases.get(decision.resourceId));
    const decisions = newDecisionGroups.get(key) ?? [];
    decisions.push(decision);
    newDecisionGroups.set(key, decisions);
  });

  const newTasks: TimeDoctorProgressForecastReason[] = [];
  newDecisionGroups.forEach((decisions, targetIdentityKey) => {
    const first = decisions[0];
    if (!first) return;
    const catalogTaskType = first.selectedCatalogTaskTypeId
      ? taskTypes.find(taskType => taskType.id === first.selectedCatalogTaskTypeId) ?? null
      : null;
    const norm = catalogTaskType
      ? workNorms.find(item => item.taskTypeId === catalogTaskType.id) ?? null
      : null;
    const isDone = decisions.some(decision => decision.completionAction === "mark-done");
    const dateKey = decisions
      .flatMap(decision => decision.dateKeys)
      .sort()[0] ?? "1970-01-01";
    const startDate = new Date(`${dateKey}T00:00:00`);
    const task: Task = {
      id: `time-doctor-forecast:${targetIdentityKey}`,
      name: catalogTaskType?.name ??
        ((first.newTaskName ?? first.effectiveTaskName).trim() || first.effectiveTaskName),
      startDate: Number.isNaN(startDate.getTime()) ? new Date(0) : startDate,
      duration: 1,
      dependencies: [],
      status: isDone ? "done" : "todo",
      groupId: preview.groupsSnapshot[0]?.id ?? "time-doctor-forecast-group",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: tasksAfter.length,
      taskTypeId: catalogTaskType?.id ?? null,
      workUnits: catalogTaskType ? resolveDefaultTaskWorkUnits(catalogTaskType, norm) : undefined,
      work: catalogTaskType ? undefined : newTargetPlannedHours.get(targetIdentityKey) ?? first.totalHours,
      progress: isDone ? 100 : 0,
      assignedResources: Array.from(new Set(decisions.map(decision => decision.resourceId))),
    };
    tasksAfter.push(task);
    taskIndexById.set(task.id, tasksAfter.length - 1);
    if (!isDone) newTasks.push({ id: task.id, name: task.name });
  });

  const reopenedTasksById = new Map<string, TimeDoctorProgressForecastReason>();
  completedConflicts.forEach(conflict => {
    if (conflict.resolution !== "reopen") return;
    const index = taskIndexById.get(conflict.taskId);
    if (index === undefined) return;
    const task = tasksAfter[index];
    const planHours = getTaskWorkHours(task, workNorms);
    const computedProgress = planHours > 0
      ? normalizeProgressValue((conflict.mergedActualHours / planHours) * 100)
      : 0;
    const progress = computedProgress >= 100 ? 99 : computedProgress;
    tasksAfter[index] = {
      ...task,
      status: conflict.mergedActualHours > 0 ? "in-progress" : "todo",
      progress,
      actualFinish: null,
    };
    reopenedTasksById.set(conflict.taskId, { id: conflict.taskId, name: conflict.taskName });
  });

  const after = buildProgressRollup(tasksAfter, workNorms);
  return {
    beforePercent: before.progressPercent,
    afterPercent: after.progressPercent,
    deltaPercent: roundPercent(after.progressPercent - before.progressPercent),
    newTasks,
    reopenedTasks: Array.from(reopenedTasksById.values()),
  };
};
