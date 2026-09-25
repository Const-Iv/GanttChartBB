import {
  formatProjectDateKey,
  isProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { Resource, Task, TaskAssignment } from "@/lib/types";
import workEstimate from "../../../backend/src/lib/taskWorkEstimate";

export type ActualWorkLedgerReason = "budgeted" | "parent-task" | "missing-task" | "missing-resource";

export type ActualWorkLedgerEntry = {
  taskId: string;
  resourceId: string;
  dateKey: string | null;
  seconds: number;
  bucket: "budgeted" | "unbudgeted";
  reason: ActualWorkLedgerReason;
  provenance: "actualDaily" | "legacyActualHours";
};

export type ActualWorkLedger = {
  formulaVersion: "actual-work-ledger-v1";
  entries: ActualWorkLedgerEntry[];
  totals: {
    allSeconds: number;
    datedSeconds: number;
    undatedSeconds: number;
    budgetedSeconds: number;
    unbudgetedSeconds: number;
  };
  completeness: "complete" | "partial" | "missing";
};

const toSeconds = (hours: number) => Math.max(0, hours * 60 * 60);

export const getCountableActualDailyEntries = (
  actualDaily: Record<string, number> | null | undefined
): [string, number][] =>
  Object.entries(actualDaily ?? {}).filter(
    ([dateKey, hours]) => isProjectDateKey(dateKey) && Number.isFinite(hours) && hours > 0
  );

export const buildActualWorkLedger = ({
  tasks,
  assignments,
  resources,
  cutoffDate,
}: {
  tasks: Task[];
  assignments: TaskAssignment[];
  resources: Resource[];
  cutoffDate?: Date;
}): ActualWorkLedger => {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const resourceIds = new Set(resources.map((resource) => resource.id));
  const cutoffKey = cutoffDate ? formatProjectDateKey(cutoffDate) : null;
  const entries: ActualWorkLedgerEntry[] = [];

  assignments.forEach((assignment) => {
    const task = taskById.get(assignment.taskId);
    const reason: ActualWorkLedgerReason = !task
      ? "missing-task"
      : task.isParent
        ? "parent-task"
        : !resourceIds.has(assignment.resourceId)
          ? "missing-resource"
          : "budgeted";
    const bucket = reason === "budgeted" ? "budgeted" : "unbudgeted";
    const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0
      ? assignment.actualDaily
      : null;

    if (daily) {
      getCountableActualDailyEntries(daily)
        .sort(([left], [right]) => left.localeCompare(right))
        .forEach(([dateKey, hours]) => {
          if (cutoffKey && dateKey > cutoffKey) return;
          const seconds = toSeconds(hours);
          if (seconds <= 0) return;
          entries.push({
            taskId: assignment.taskId,
            resourceId: assignment.resourceId,
            dateKey,
            seconds,
            bucket,
            reason,
            provenance: "actualDaily",
          });
        });
    }

    const datedHours = workEstimate.sumWorkHours(getCountableActualDailyEntries(daily).map(([, hours]) => hours));
    const seconds = Number.isFinite(assignment.actualHours) ? toSeconds(Math.max(0, assignment.actualHours - datedHours)) : 0;
    if (seconds <= 0) return;
    entries.push({
      taskId: assignment.taskId,
      resourceId: assignment.resourceId,
      dateKey: null,
      seconds,
      bucket,
      reason,
      provenance: "legacyActualHours",
    });
  });

  const totals = entries.reduce(
    (result, entry) => {
      result.allSeconds += entry.seconds;
      if (entry.dateKey) result.datedSeconds += entry.seconds;
      else result.undatedSeconds += entry.seconds;
      if (entry.bucket === "budgeted") result.budgetedSeconds += entry.seconds;
      else result.unbudgetedSeconds += entry.seconds;
      return result;
    },
    {
      allSeconds: 0,
      datedSeconds: 0,
      undatedSeconds: 0,
      budgetedSeconds: 0,
      unbudgetedSeconds: 0,
    }
  );

  return {
    formulaVersion: "actual-work-ledger-v1",
    entries,
    totals,
    completeness:
      entries.length === 0
        ? "missing"
        : totals.undatedSeconds > 0 || totals.unbudgetedSeconds > 0
          ? "partial"
          : "complete",
  };
};
