import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import { getCalendarDaySpanInclusive } from "@/lib/dateUtils";
import { getEffectiveRateForDate } from "@/lib/scenarios/catalogSync";
import { calculateMonthlyServiceBase } from "@/lib/scenarios/comparisonAnalysis";
import type { ProjectSnapshot, ScenarioCalculatedSchedule } from "@/lib/types";

const AVERAGE_MONTH_DAYS = 30.4375;

const hashString = (value: string): string => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36);
};

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const isDateInRange = (dateKey: string, startDate: string, endDate: string): boolean => {
  const time = parseDateKey(dateKey).getTime();
  return time >= parseDateKey(startDate).getTime() && time <= parseDateKey(endDate).getTime();
};

const buildPeriodBudgetDiagnostics = ({
  snapshot,
  request,
  schedule,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  schedule: ScenarioCalculatedSchedule;
}) => {
  const monthlyServiceBase = calculateMonthlyServiceBase(snapshot.serviceExpenses);
  return request.budgetRows.map((row) => {
    const laborCost = schedule.slots.reduce((sum, slot) => {
      if (!slot.resourceId) return sum;
      return sum + Object.entries(slot.hoursPerDay).reduce((slotSum, [dateKey, hours]) => {
        if (!isDateInRange(dateKey, row.startDate, row.endDate)) return slotSum;
        const rate = getEffectiveRateForDate(slot.resourceId ?? "", parseDateKey(dateKey), snapshot.resourceRates, snapshot.resources);
        return slotSum + Number(hours) * rate;
      }, 0);
    }, 0);
    const dayCount = getCalendarDaySpanInclusive(parseDateKey(row.startDate), parseDateKey(row.endDate));
    const serviceCost = (monthlyServiceBase * dayCount) / AVERAGE_MONTH_DAYS;
    const totalCost = laborCost + serviceCost;
    return {
      id: row.id,
      label: row.label,
      startDate: row.startDate,
      endDate: row.endDate,
      budgetLimit: row.budget,
      laborCost,
      serviceCost,
      totalCost,
      remainingBudget: row.budget - totalCost,
    };
  });
};

const getDeadline = (snapshot: ProjectSnapshot): string | null => {
  const dates = snapshot.tasksData
    .filter((task) => !task.isParent)
    .map((task) => {
      const start = new Date(task.startDate);
      return new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.max(1, task.duration || 1) - 1);
    })
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => b.getTime() - a.getTime());
  const date = dates[0];
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export const calculatePeriodPlanPreview = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): PeriodPlanningPreview => {
  const calculation = calculatePeriodPlanScenarioSchedule({ snapshot, request });
  const { slice, result, optimizationMode } = calculation;
  const emptyPreview = (reason: string): PeriodPlanningPreview => ({
    previewHash: hashString(JSON.stringify({ request, reason })),
    oldDeadline: getDeadline(snapshot),
    newDeadline: null,
    budgetDiagnostics: [],
    bottleneck: null,
    recommendations: [],
    warnings: [],
    taskChanges: [],
    applyAllowed: false,
    applyBlockedReason: reason,
    blockingErrors: [],
  });

  if (slice.lines.length === 0) {
    return emptyPreview("Нет будущих задач для пересчета в выбранном периоде.");
  }

  if (!result) {
    return emptyPreview("Scenario engine не вернул расписание для выбранного среза.");
  }

  const dryRun = applyPeriodPlanScheduleToSnapshot({
    snapshot,
    slice,
    schedule: result.schedule,
    freezeBoundary: request.freezeBoundary,
  });
  const unfixableErrors = result.unfixableErrors.length > 0
    ? result.unfixableErrors
    : result.schedule.unfixableErrors ?? [];
  const applyBlockedReason = unfixableErrors.length > 0
    ? `Нельзя применить: ${unfixableErrors[0]?.message ?? "расчет содержит неисправимые ошибки"}.`
    : dryRun.ok
      ? null
      : `Нельзя применить: ${dryRun.reason}`;
  const budgetDiagnostics = buildPeriodBudgetDiagnostics({ snapshot, request, schedule: result.schedule });
  const requestBudgetTotal = request.budgetRows.reduce((sum, row) => sum + row.budget, 0);
  const forecastTotalCost = budgetDiagnostics.reduce((sum, diagnostic) => sum + diagnostic.totalCost, 0);
  const budgetWarnings = budgetDiagnostics
    .filter((diagnostic) => diagnostic.remainingBudget < 0)
    .map((diagnostic) => `Дефицит бюджета в ${diagnostic.label}: ${Math.abs(diagnostic.remainingBudget).toFixed(2)}.`);
  if (requestBudgetTotal > 0 && forecastTotalCost > requestBudgetTotal) {
    budgetWarnings.push(`Дефицит бюджета периода: ${(forecastTotalCost - requestBudgetTotal).toFixed(2)}.`);
  }
  const optimizationWarnings =
    optimizationMode === "single_pass_large_slice"
      ? [`Большой срез: ${slice.lines.length} задач. Preview построен в быстром режиме без дополнительной итерационной оптимизации.`]
      : [];
  const taskChanges = slice.taskMap.map((item) => {
    const task = snapshot.tasksData.find((candidate) => candidate.id === item.taskId);
    const slot = result.schedule.slots.find((candidate) => candidate.lineId === item.lineId);
    return {
      taskId: item.taskId,
      taskName: task?.name ?? item.taskId,
      previousStartDate: task ? task.startDate.toISOString().slice(0, 10) : null,
      previousEndDate: null,
      nextStartDate: slot?.startDate ?? null,
      nextEndDate: slot?.endDate ?? null,
      reason: item.scope === "remainder" ? "Пересчитан остаток" : "Пересчитана задача целиком",
    };
  });

  return {
    previewHash: hashString(JSON.stringify({ request, inputHash: result.schedule.inputHash, slots: result.schedule.slots })),
    oldDeadline: getDeadline(snapshot),
    newDeadline: result.schedule.forecastFinish,
    budgetDiagnostics,
    bottleneck: result.schedule.optimizationDiagnostics?.bottlenecks[0]?.message ?? null,
    recommendations: result.schedule.optimizationDiagnostics?.recommendations.map((item) => item.message) ?? [],
    warnings: [...optimizationWarnings, ...(result.schedule.planningWarnings ?? []), ...budgetWarnings],
    taskChanges,
    applyAllowed: !applyBlockedReason,
    applyBlockedReason,
    blockingErrors: unfixableErrors,
  };
};
