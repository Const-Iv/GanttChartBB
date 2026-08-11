import type {
  PeriodPlanApprovalPreview,
  PeriodPlanComparisonTaskDelta,
} from "@/lib/api";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import {
  buildPeriodPlanningVisualPreview,
  type PeriodPlanningVisualTaskRow,
} from "@/lib/period-planning/visualPreview";
import type { ProjectSnapshot } from "@/lib/types";

export type PeriodPlanningDecisionNotice = {
  id: string;
  severity: "blocker" | "risk";
  message: string;
};

export type PeriodPlanningDecisionGroupId = "inside_period" | "after_period";

export type PeriodPlanningDecisionRow = {
  taskId: string;
  taskName: string;
  groupName: string;
  groupColor: string;
  resourceName: string;
  reason: string;
  changeType: PeriodPlanComparisonTaskDelta["changeType"] | "recalculated";
  baselineStartDate: string | null;
  baselineEndDate: string | null;
  candidateStartDate: string | null;
  candidateEndDate: string | null;
  startDeltaDays: number | null;
  endDeltaDays: number | null;
  workHours: number;
  isDeadlineDriver: boolean;
  scope: PeriodPlanningDecisionGroupId;
};

export type PeriodPlanningDecisionGroup = {
  id: PeriodPlanningDecisionGroupId;
  label: string;
  description: string;
  rows: PeriodPlanningDecisionRow[];
};

export type PeriodPlanningGanttComparison = {
  previewHash: string;
  sourceProjectRevision: number;
  rangeLabel: string;
  baselineLabel: string;
  candidateLabel: string;
  formulaVersion: PeriodPlanApprovalPreview["formulaVersion"];
  taskDeltas: PeriodPlanComparisonTaskDelta[];
};

export const resolvePeriodPlanningVisibleRowLimit = ({
  rows,
  selectedTaskId,
  storedLimit,
  pageSize,
}: {
  rows: Array<{ taskId: string }>;
  selectedTaskId: string | null;
  storedLimit: number;
  pageSize: number;
}): number => {
  const selectedIndex = selectedTaskId
    ? rows.findIndex((row) => row.taskId === selectedTaskId)
    : -1;
  return Math.max(pageSize, storedLimit, selectedIndex + 1);
};

export type PeriodPlanningDecisionCockpit = {
  comparisonAvailable: boolean;
  notices: PeriodPlanningDecisionNotice[];
  groups: PeriodPlanningDecisionGroup[];
  selectedTaskId: string | null;
  ganttComparison: PeriodPlanningGanttComparison | null;
};

const parseDateKey = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day).getTime();
};

const dateRangeTouches = ({
  start,
  end,
  rangeStart,
  rangeEnd,
}: {
  start: string | null;
  end: string | null;
  rangeStart: string;
  rangeEnd: string;
}): boolean => {
  const startTime = parseDateKey(start);
  const endTime = parseDateKey(end);
  const rangeStartTime = parseDateKey(rangeStart);
  const rangeEndTime = parseDateKey(rangeEnd);
  if (startTime === null || endTime === null || rangeStartTime === null || rangeEndTime === null) return false;
  return startTime <= rangeEndTime && endTime >= rangeStartTime;
};

const normalizeNotice = (value: string): string =>
  value
    .trim()
    .toLocaleLowerCase("ru")
    .replace(/^нельзя применить:\s*/u, "")
    .replace(/\s+/gu, " ")
    .replace(/[.!]+$/u, "");

const buildNotices = (
  preview: PeriodPlanningPreview,
  approvalPreview: PeriodPlanApprovalPreview | null
): PeriodPlanningDecisionNotice[] => {
  const candidates: Array<Omit<PeriodPlanningDecisionNotice, "id">> = [
    ...(!approvalPreview
      ? [{ severity: "blocker" as const, message: "Сравнение с baseline недоступно. Перестройте Preview после сохранения проекта." }]
      : []),
    ...(preview.applyBlockedReason
      ? [{ severity: "blocker" as const, message: preview.applyBlockedReason }]
      : []),
    ...preview.blockingErrors.map((error) => ({ severity: "blocker" as const, message: error.message })),
    ...preview.warnings.map((message) => ({
      severity: message.includes("блокирует применение") ? "blocker" as const : "risk" as const,
      message,
    })),
  ];
  const unique = new Map<string, Omit<PeriodPlanningDecisionNotice, "id">>();
  candidates.forEach((candidate) => {
    const key = normalizeNotice(candidate.message);
    const existing = unique.get(key);
    if (!existing || (candidate.severity === "blocker" && existing.severity !== "blocker")) {
      unique.set(key, candidate);
    }
  });
  return Array.from(unique.entries()).map(([id, notice]) => ({ id, ...notice }));
};

const getChangeReason = (
  delta: PeriodPlanComparisonTaskDelta | undefined,
  visualRow: PeriodPlanningVisualTaskRow | undefined,
  deadlineReason: string | undefined
): string => {
  if (deadlineReason) return deadlineReason;
  if (visualRow?.reason) return visualRow.reason;
  if (delta?.changeType === "added") return "Добавлена в новый план";
  if (delta?.changeType === "removed") return "Убрана из нового плана";
  if (delta?.changeType === "workload") return "Изменилась нагрузка";
  return "Изменились даты";
};

const touchesSelectedPeriod = (row: Pick<PeriodPlanningDecisionRow,
  "baselineStartDate" | "baselineEndDate" | "candidateStartDate" | "candidateEndDate"
>, request: PeriodPlanningRequest): boolean =>
  dateRangeTouches({
    start: row.baselineStartDate,
    end: row.baselineEndDate,
    rangeStart: request.range.startDate,
    rangeEnd: request.range.endDate,
  }) || dateRangeTouches({
    start: row.candidateStartDate,
    end: row.candidateEndDate,
    rangeStart: request.range.startDate,
    rangeEnd: request.range.endDate,
  });

export const buildPeriodPlanningGanttComparison = ({
  approvalPreview,
  request,
}: {
  approvalPreview: PeriodPlanApprovalPreview | null;
  request: PeriodPlanningRequest;
}): PeriodPlanningGanttComparison | null => {
  if (!approvalPreview) return null;
  return {
    previewHash: approvalPreview.previewHash,
    sourceProjectRevision: approvalPreview.sourceProjectRevision,
    rangeLabel: request.range.label,
    baselineLabel: approvalPreview.baseline.source === "correct_version"
      ? approvalPreview.baseline.versionName || "Утверждённый baseline"
      : "Текущее состояние Gantt",
    candidateLabel: `Preview · ${request.range.label}`,
    formulaVersion: approvalPreview.formulaVersion,
    taskDeltas: approvalPreview.comparison.taskDeltas,
  };
};

export const buildPeriodPlanningDecisionCockpit = ({
  snapshot,
  preview,
  approvalPreview,
  request,
}: {
  snapshot: ProjectSnapshot;
  preview: PeriodPlanningPreview;
  approvalPreview: PeriodPlanApprovalPreview | null;
  request: PeriodPlanningRequest;
}): PeriodPlanningDecisionCockpit => {
  const visual = buildPeriodPlanningVisualPreview({ snapshot, preview, request });
  const visualByTaskId = new Map(visual.rows.map((row) => [row.taskId, row]));
  const deltaByTaskId = new Map(approvalPreview?.comparison.taskDeltas.map((delta) => [delta.taskId, delta]) ?? []);
  const deadlineDriverByTaskId = new Map(
    preview.deadlineExplanation.deadlineHolderTasks.map((driver) => [driver.taskId, driver])
  );
  const taskIds = approvalPreview
    ? approvalPreview.comparison.taskDeltas.map((delta) => delta.taskId)
    : visual.rows.map((row) => row.taskId);

  const rows = taskIds.map((taskId): PeriodPlanningDecisionRow => {
    const delta = deltaByTaskId.get(taskId);
    const visualRow = visualByTaskId.get(taskId);
    const deadlineDriver = deadlineDriverByTaskId.get(taskId);
    const baseRow = {
      taskId,
      taskName: delta?.taskName ?? visualRow?.taskName ?? taskId,
      groupName: visualRow?.groupName ?? "Без группы",
      groupColor: visualRow?.groupColor ?? "#e5e7eb",
      resourceName: visualRow?.resourceName ?? "Без исполнителя",
      reason: getChangeReason(delta, visualRow, deadlineDriver?.reason),
      changeType: delta?.changeType ?? "recalculated" as const,
      baselineStartDate: delta?.baselineStartDate ?? visualRow?.previousStartDate ?? null,
      baselineEndDate: delta?.baselineEndDate ?? visualRow?.previousEndDate ?? null,
      candidateStartDate: delta?.candidateStartDate ?? visualRow?.nextStartDate ?? null,
      candidateEndDate: delta?.candidateEndDate ?? visualRow?.nextEndDate ?? null,
      startDeltaDays: delta?.startDeltaDays ?? null,
      endDeltaDays: delta?.endDeltaDays ?? null,
      workHours: visualRow?.workHours ?? deadlineDriver?.workHours ?? 0,
      isDeadlineDriver: Boolean(deadlineDriver),
    };
    return {
      ...baseRow,
      scope: touchesSelectedPeriod(baseRow, request) ? "inside_period" : "after_period",
    };
  }).sort((left, right) =>
    Number(right.isDeadlineDriver) - Number(left.isDeadlineDriver) ||
    (right.endDeltaDays ?? 0) - (left.endDeltaDays ?? 0) ||
    left.taskName.localeCompare(right.taskName, "ru")
  );

  const groups: PeriodPlanningDecisionGroup[] = [
    {
      id: "inside_period",
      label: "Внутри выбранного периода",
      description: "Задачи, чьи прежние или новые даты пересекают выбранный период.",
      rows: rows.filter((row) => row.scope === "inside_period"),
    },
    {
      id: "after_period",
      label: "Каскад после периода",
      description: "Последующие задачи, которые сдвигаются за пределами выбранного периода.",
      rows: rows.filter((row) => row.scope === "after_period"),
    },
  ];

  return {
    comparisonAvailable: Boolean(approvalPreview),
    notices: buildNotices(preview, approvalPreview),
    groups,
    selectedTaskId: rows[0]?.taskId ?? null,
    ganttComparison: buildPeriodPlanningGanttComparison({ approvalPreview, request }),
  };
};
