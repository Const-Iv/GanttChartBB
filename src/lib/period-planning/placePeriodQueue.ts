import { applyAvailabilityDraftsToCalendars } from "./availabilityDrafts";
import { buildPeriodFixedBudgetCosts } from "./periodBudget";
import { createPeriodSchedulingPrimitives } from "./schedulingPrimitives";
import { createPlannedAssignmentAllocator } from "@/lib/schedule/plannedAssignmentAllocation";
import { buildScenarioUnitOrderPlan } from "@/lib/scenarios/scenarioSchedulingOrder";
import { formatDateKey, getTaskWorkingDates, parseDateKey, shiftWorkingDays } from "@/lib/schedule/dates";
import { addProjectCalendarDays } from "@/lib/schedule/projectTimeZone";
import type { PeriodPlanningProjectSlice } from "./projectSliceAdapter";
import type { PeriodPlanningScheduleEvaluationResult } from "./types";
import type { ProjectSnapshot, ScenarioCalculatedSlot, ScenarioLine, Task, TaskAssignment } from "@/lib/types";
import workEstimate from "../../../backend/src/lib/taskWorkEstimate";

import constraintPolicy from "../../../backend/src/lib/taskConstraintPolicy";
import actualStatus from "../../../backend/src/lib/taskActualStatus";
import sharedCosts from "../../../backend/src/lib/periodCosts";
import { calculateBudgetReserve } from "@/lib/budgetReserve";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";

export const PERIOD_PLACEMENT_VERSION = "period-placement-v6";
const { sumWorkHours, sameHours } = workEstimate;
const withinLimit = (value: number, limit: number) => value <= limit || sameHours(value, limit);
const addDays = (date: string, count: number) => {
  const result = addProjectCalendarDays(parseDateKey(date), count);
  if (!result) throw new Error("Invalid period scheduling date");
  return formatDateKey(result);
};
const nextDay = (date: string) => addDays(date, 1);
const shift = (date: string, lag: number) => formatDateKey(shiftWorkingDays(parseDateKey(date), lag));
type Window = { start: string; end: string };

/** Serial schedule generation with fixed assignments and whole-project reservations.
 * This is a bounded search heuristic. Only validatePeriodPlan can certify its result. */
export const placePeriodQueue = ({ snapshot, slice, lines, activeBlockLimitPerResource }: {
  snapshot: ProjectSnapshot;
  slice: PeriodPlanningProjectSlice;
  lines: ScenarioLine[];
  activeBlockLimitPerResource: number;
}): PeriodPlanningScheduleEvaluationResult => {
  const { request } = slice;
  const unsupported = snapshot.tasksData.find(task => task.dependencies.some(dep =>
    !["FS", "SS", "FF", "SF"].includes(dep.type) || !Number.isInteger(dep.lag ?? 0) || Math.abs(dep.lag ?? 0) > 10000));
  if (unsupported) return { activeBlockLimitPerResource, unfixableErrors: [{ type: "constraint_violation",
    lineId: unsupported.id, message: "Неподдерживаемый тип связи или лаг: расчёт остановлен до размещения.", fixable: false, details: {} }],
    schedule: { calculatedAt: new Date().toISOString(), inputHash: PERIOD_PLACEMENT_VERSION, slots: [], totalDurationDays: 0,
      totalCalendarDays: 0, forecastStart: request.range.startDate, forecastFinish: request.range.startDate } };
  const sourceWithCalendars = { ...snapshot, resourceCalendars: applyAvailabilityDraftsToCalendars({
    resources: snapshot.resources, resourceCalendars: snapshot.resourceCalendars, availabilityDrafts: request.availabilityDrafts,
  }) };
  const { capacity, rate } = createPeriodSchedulingPrimitives(sourceWithCalendars);
  const allocate = createPlannedAssignmentAllocator(sourceWithCalendars);
  const tasks = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const items = new Map(slice.taskMap.map(item => [item.taskId, item]));
  const lineById = new Map(slice.lines.map(line => [line.id, line]));
  const lineTask = new Map(slice.taskMap.map(item => [item.lineId, item.taskId]));
  const assignments = new Map<string, TaskAssignment[]>();
  snapshot.assignments.forEach(assignment => {
    const rows = assignments.get(assignment.taskId) ?? [];
    rows.push(assignment);
    assignments.set(assignment.taskId, rows);
  });
  const windows = new Map<string, Window>();
  snapshot.tasksData.forEach(task => {
    const dates = getTaskWorkingDates(task).map(formatDateKey);
    windows.set(task.id, { start: dates[0] ?? formatDateKey(task.startDate), end: dates.at(-1) ?? formatDateKey(task.startDate) });
  });
  const load = new Map<string, number>();
  const loadKey = (resourceId: string, date: string) => `${resourceId}\0${date}`;
  const blocks = new Map<string, Window>();
  const blockKey = (resourceId: string, task: Task) => task.parentId && tasks.get(task.parentId)?.isParent
    ? `${resourceId}\0${task.parentId}` : null;
  const pendingBlockTasks = new Map<string, number>();
  for (const id of items.keys()) for (const row of assignments.get(id) ?? []) {
    const key = blockKey(row.resourceId, tasks.get(id)!);
    if (key && row.units > 0) pendingBlockTasks.set(key, (pendingBlockTasks.get(key) ?? 0) + 1);
  }
  const latestBlockEnd = new Map<string, string>();
  const blockCount = new Map<string, number>();
  const addBlockDate = (resourceId: string, task: Task, date: string) => {
    const key = blockKey(resourceId, task);
    if (!key) return;
    const old = blocks.get(key);
    const range = { start: old && old.start < date ? old.start : date, end: old && old.end > date ? old.end : date };
    for (let day = range.start; day <= range.end; day = nextDay(day)) {
      if (old && day >= old.start && day <= old.end) continue;
      const countKey = loadKey(resourceId, day);
      blockCount.set(countKey, (blockCount.get(countKey) ?? 0) + 1);
    }
    blocks.set(key, range);
    if (range.end > (latestBlockEnd.get(resourceId) ?? "")) latestBlockEnd.set(resourceId, range.end);
  };
  const inheritedBlocks = new Set<string>();
  for (const entry of slice.workLedger.entries) {
    const task = tasks.get(entry.taskId)!;
    const historicalDates = Object.entries(entry.derivedDailyHours)
      .filter(([date, hours]) => date < request.range.startDate && hours > 0);
    const actualStart = constraintPolicy.actualStartDate(task);
    if (!(actualStart && actualStart < request.range.startDate)
      && !(historicalDates.length && (task.status === "done" || request.freezeMode === "boundary"))) continue;
    for (const row of assignments.get(task.id) ?? []) {
      const key = blockKey(row.resourceId, task);
      if (key && row.units > 0 && (pendingBlockTasks.get(key) ?? 0) > 0) {
        inheritedBlocks.add(key);
        addBlockDate(row.resourceId, task, request.range.startDate);
      }
    }
  }
  for (const entry of slice.workLedger.entries) {
    const task = tasks.get(entry.taskId)!;
    if (task.isParent || actualStatus.isTaskCompletedBefore(task, request.range.startDate)) continue;
    const daily = entry.protectedDailyHours;
    const rows = assignments.get(task.id) ?? [];
    for (const [date, hours] of Object.entries(daily)) {
      if (date < request.range.startDate || hours <= 0) continue;
      allocate(hours, rows, date).forEach((amount, index) => {
        if (amount <= 0) return;
        const resource = rows[index].resourceId;
        const key = loadKey(resource, date);
        load.set(key, (load.get(key) ?? 0) + amount);
        addBlockDate(resource, task, date);
      });
    }
  }
  const fixedCosts = buildPeriodFixedBudgetCosts({ snapshot: sourceWithCalendars, request, ledger: slice.workLedger });
  const reservePercent = normalizeProjectPlanningPolicy(snapshot.planningPolicy).budgetReservePercent ?? 0;
  const budgetLabor = fixedCosts.map(() => 0);
  const budgetCost = (index: number, labor: number) => {
    const fixed = fixedCosts[index];
    if (reservePercent === 0) return (fixed.totalCost ?? Infinity) + labor;
    const base = fixed.reserveBaseCost ?? 0;
    const initial = calculateBudgetReserve(base, reservePercent);
    const next = calculateBudgetReserve(sharedCosts.roundMoney(base + labor), reservePercent);
    return initial && next ? (fixed.totalCost ?? Infinity) - initial.total + next.total : Infinity;
  };
  const budgetDates = new Map<string, number[]>();
  const budgetsAt = (date: string): number[] => {
    if (!budgetDates.has(date)) budgetDates.set(date, request.budgetRows.flatMap((row, index) =>
      date >= row.startDate && date <= row.endDate ? [index] : []));
    return budgetDates.get(date)!;
  };
  const metadata = buildScenarioUnitOrderPlan(lines, () => 1).metadataByUnitKey;
  const protectedDatesByTask = new Map(slice.workLedger.entries.map(entry => [entry.taskId, new Set(Object.keys(entry.protectedDailyHours))]));
  const orderedLines = [...lines].sort((a, b) => {
    const left = metadata.get(`${a.id}-0`)!;
    const right = metadata.get(`${b.id}-0`)!;
    return (left.blockOrder ?? Infinity) - (right.blockOrder ?? Infinity)
      || (left.sequenceOrder ?? Infinity) - (right.sequenceOrder ?? Infinity) || left.lineOrder - right.lineOrder;
  });
  const rank = new Map(orderedLines.map((line, index) => [lineTask.get(line.id)!, index]));
  const pending = new Set(items.keys());
  const slots: ScenarioCalculatedSlot[] = [];
  const errors: PeriodPlanningScheduleEvaluationResult["unfixableErrors"] = [];
  const horizon = addDays(request.range.startDate, 10000);
  const fixedSuccessors = new Map<string, Array<{ task: Task; type: string; lag: number }>>();
  snapshot.tasksData.filter(task => !items.has(task.id)).forEach(task => task.dependencies.forEach(dep => {
    if (!items.has(dep.predecessorId)) return;
    const rows = fixedSuccessors.get(dep.predecessorId) ?? [];
    rows.push({ task, type: dep.type, lag: dep.lag ?? 0 });
    fixedSuccessors.set(dep.predecessorId, rows);
  }));
  while (pending.size > 0) {
    const continuesInherited = (id: string) => (assignments.get(id) ?? []).some(row => {
      const key = blockKey(row.resourceId, tasks.get(id)!);
      return key && inheritedBlocks.has(key);
    });
    const ready = [...pending].filter(id => tasks.get(id)!.dependencies.every(dep => !pending.has(dep.predecessorId)))
      .sort((a, b) => Number(continuesInherited(b)) - Number(continuesInherited(a))
        || rank.get(a)! - rank.get(b)! || a.localeCompare(b));
    if (ready.length === 0) {
      errors.push({ type: "cyclic_dependency", lineId: items.get([...pending][0])!.lineId,
        message: "Цикл зависимостей не позволяет построить очередь.", fixable: false, details: {} });
      break;
    }
    const id = ready[0];
    const task = tasks.get(id)!;
    const item = items.get(id)!;
    const rows = (assignments.get(id) ?? []).filter(row => row.units > 0);
    let earliest = item.scope === "remainder" && request.freezeBoundary > request.range.startDate
      ? request.freezeBoundary : request.range.startDate;
    let minimumFinish = earliest;
    let maximumFinish = horizon;
    let maximumStart = horizon;
    const constraintType = constraintPolicy.periodConstraintType(task);
    const bound = task.constraintDate ? formatDateKey(task.constraintDate) : null;
    if (bound) {
      if (["SNET", "MSO"].includes(constraintType) && bound > earliest) earliest = bound;
      if (["SNLT", "MSO"].includes(constraintType)) maximumStart = bound;
      if (["FNET", "MFO"].includes(constraintType) && bound > minimumFinish) minimumFinish = bound;
      if (["FNLT", "MFO"].includes(constraintType)) maximumFinish = bound;
    }
    for (const dep of task.dependencies) {
      const predecessor = tasks.get(dep.predecessorId);
      const window = windows.get(dep.predecessorId);
      if (!predecessor || !window || !["FS", "SS", "FF", "SF"].includes(dep.type)) continue;
      const reference = dep.type[0] === "F"
        ? predecessor.status === "done" && predecessor.actualFinish ? formatDateKey(predecessor.actualFinish) : window.end
        : constraintPolicy.actualStartDate(predecessor) ?? window.start;
      const required = shift(reference, dep.lag ?? 0);
      if (dep.type[1] === "S" && !constraintPolicy.actualStartDate(task) && required > earliest) earliest = required;
      if (dep.type[1] === "F" && required > minimumFinish) minimumFinish = required;
    }
    for (const successor of fixedSuccessors.get(id) ?? []) {
      const window = windows.get(successor.task.id)!;
      if (actualStatus.isTaskCompletedBefore(successor.task, request.range.startDate) || window.end < request.range.startDate) continue;
      if (successor.type[1] === "S" && constraintPolicy.actualStartDate(successor.task)) continue;
      const required = shift(successor.type[1] === "S" ? window.start : window.end, -successor.lag);
      if (successor.type[0] === "F" && required < maximumFinish) maximumFinish = required;
      if (successor.type[0] === "S" && !constraintPolicy.actualStartDate(task) && required < maximumStart) maximumStart = required;
    }
    let remaining = item.remainingHours;
    const daily: Record<string, number> = {};
    const taskBudget = budgetLabor.map(() => 0);
    const manual = new Set(task.manualWorkingDates ?? []);
    let first: string | null = null;
    let last: string | null = null;
    let reason = "В пределах проверенного горизонта не найдено размещение при сохранённых ограничениях.";
    if (!rows.length || rows.some(row => !snapshot.resources.some(resource => resource.id === row.resourceId && resource.isActive !== false))) {
      maximumFinish = "";
      reason = "Для работы нет полного набора активных назначений.";
    }
    for (let date = earliest; remaining > 0 && date <= maximumFinish; date = nextDay(date)) {
      if (protectedDatesByTask.get(id)?.has(date)) continue;
      if (!first && date > maximumStart) break;
      const weights = rows.map(row => row.units * capacity(row.resourceId, date, false, true));
      const totalWeight = sumWorkHours(weights);
      if (totalWeight <= 0) continue;
      const available = rows.map(row => Math.max(0, capacity(row.resourceId, date, manual.has(date))
        - (load.get(loadKey(row.resourceId, date)) ?? 0)));
      let amount = remaining;
      weights.forEach((weight, index) => { if (weight > 0) amount = Math.min(amount, available[index] * totalWeight / weight); });
      if (amount <= 0) continue;
      const prices = rows.map(row => rate(row.resourceId, date));
      if (budgetsAt(date).length > 0 && prices.some((price, index) => price === null && weights[index] > 0)) {
        reason = "Неизвестная ставка не позволяет подтвердить стоимость размещения.";
        break;
      }
      const costPerHour = prices.reduce<number>((sum, price, index) => sum + (price ?? 0) * weights[index] / totalWeight, 0);
      const periodIndices = budgetsAt(date);
      if (costPerHour > 0) periodIndices.forEach(index => {
        const availableBudget = request.budgetRows[index].budget - budgetCost(index, budgetLabor[index] + taskBudget[index]);
        amount = Math.min(amount, Math.max(0, availableBudget / (costPerHour * (1 + reservePercent / 100))));
      });
      if (amount <= 0) continue;
      if (amount === remaining && date < minimumFinish) {
        if (!first && minimumFinish > maximumStart && remaining / 2 > 0) {
          amount = remaining / 2;
        } else {
          date = addDays(minimumFinish, -1);
          continue;
        }
      }
      const fits = (value: number): boolean => {
        const shares = allocate(value, rows, date);
        const cost = shares.reduce((sum, share, index) => sum + share * (prices[index] ?? 0), 0);
        return shares.every((share, index) => withinLimit(share, available[index]))
          && periodIndices.every(index => withinLimit(budgetCost(index, budgetLabor[index] + taskBudget[index] + cost), request.budgetRows[index].budget));
      };
      if (!fits(amount)) {
        let low = 0;
        let high = amount;
        // Find the largest share using the same rounded reserve as validation.
        for (let iteration = 0; iteration < 48; iteration += 1) {
          const middle = (low + high) / 2;
          if (fits(middle)) low = middle;
          else high = middle;
        }
        amount = low;
      }
      if (amount <= 0) continue;
      const shares = allocate(amount, rows, date);
      const wipFits = shares.every((share, index) => {
        if (share <= 0) return true;
        const key = blockKey(rows[index].resourceId, task);
        if (!key) return true;
        const existing = blocks.get(key);
        const start = existing && existing.start < (first ?? date) ? existing.start : first ?? date;
        let end = existing && existing.end > date ? existing.end : date;
        // Admit the whole block: later tasks must not be trapped behind an
        // already committed interval that saturates WIP after this first task.
        if (!existing && (pendingBlockTasks.get(key) ?? 0) > 1) {
          const reservedEnd = latestBlockEnd.get(rows[index].resourceId);
          if (reservedEnd && reservedEnd > end) end = reservedEnd;
        }
        for (let day = start; day <= end; day = nextDay(day)) {
          const own = existing && day >= existing.start && day <= existing.end ? 1 : 0;
          if ((blockCount.get(loadKey(rows[index].resourceId, day)) ?? 0) - own + 1 > activeBlockLimitPerResource) return false;
        }
        return true;
      });
      if (!wipFits) {
        if (first) {
          if (rows.some(row => {
            const key = blockKey(row.resourceId, task);
            return key && blocks.has(key);
          })) {
            reason = "Выбранная очередь пересекает уже зафиксированный интервал блока при текущем WIP.";
            break;
          }
          // Nothing was committed: retry the whole new block after the obstructing interval.
          Object.keys(daily).forEach(key => { delete daily[key]; });
          taskBudget.fill(0);
          remaining = item.remainingHours;
          first = null;
          last = null;
          date = addDays(date, -1);
        }
        continue;
      }
      daily[date] = amount;
      first ??= date;
      last = date;
      remaining -= amount;
      const cost = shares.reduce((sum, share, index) => sum + share * (prices[index] ?? 0), 0);
      periodIndices.forEach(index => { taskBudget[index] += cost; });
    }
    if (remaining > 0 || !first || !last) {
      if (task.constraintMetadata?.kind === "external") {
        reason = `Задача «${task.name}» (${task.id}): обязательная дата ${bound}, ${constraintType}. Причина: ${task.constraintMetadata.reason}. ${reason} Перепланирование начинается ${request.range.startDate}; обязательство сохранено.`;
      }
      errors.push({ type: "constraint_violation", lineId: item.lineId, message: reason, fixable: false,
        details: { dailyHours: remaining,
          ...(task.constraintMetadata?.kind === "external" && bound ? { expectedDate: bound } : {}) } });
      break;
    }
    for (const [date, hours] of Object.entries(daily)) allocate(hours, rows, date).forEach((amount, index) => {
      if (amount <= 0) return;
      const key = loadKey(rows[index].resourceId, date);
      load.set(key, (load.get(key) ?? 0) + amount);
      addBlockDate(rows[index].resourceId, task, date);
    });
    taskBudget.forEach((cost, index) => { budgetLabor[index] += cost; });
    const previous = windows.get(id)!;
    windows.set(id, { start: item.scope === "remainder" && previous.start < request.freezeBoundary ? previous.start : first, end: last });
    slots.push({ lineId: item.lineId, unitIndex: 0, resourceId: lineById.get(item.lineId)?.assignments?.[0]?.resourceId ?? null,
      startDate: first, endDate: last, hoursPerDay: daily, totalHours: item.remainingHours });
    pending.delete(id);
    for (const row of rows) {
      const key = blockKey(row.resourceId, task);
      if (key) pendingBlockTasks.set(key, (pendingBlockTasks.get(key) ?? 1) - 1);
    }
  }
  const dates = slots.flatMap(slot => Object.keys(slot.hoursPerDay)).sort();
  const start = dates[0] ?? request.range.startDate;
  const end = dates.at(-1) ?? start;
  return { activeBlockLimitPerResource, unfixableErrors: errors, schedule: {
    calculatedAt: new Date().toISOString(), inputHash: PERIOD_PLACEMENT_VERSION, slots,
    totalDurationDays: new Set(dates).size,
    totalCalendarDays: Math.round((parseDateKey(end).getTime() - parseDateKey(start).getTime()) / 86400000) + 1,
    forecastStart: start, forecastFinish: end,
  } };
};
