import type {
  AdministrativeWorkloadNorm,
  ScenarioLine,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  ScheduleValidationError,
  ScheduleValidationResult,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
} from "@/lib/types";
import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { formatWorkHours } from "@/lib/workHoursFormat";
import { createResourceDailyCapacityResolver } from "@/lib/resources/resourceCalendar";
import { buildScenarioUnitDependencies, getScenarioDependencyBoundary, isScenarioDependencySatisfied, isSupportedScenarioDependencyLag } from "./dependencyPolicy";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import { validateActiveBlockIntervals } from "@/lib/schedule/activeBlockPolicy";
import { buildScenarioUnitOrderPlan, getScenarioUnitKey, normalizeScenarioActiveBlockLimit } from "./scenarioSchedulingOrder";

type ValidationContext = {
  activeBlockLimitPerResource?: number | null;
  projectStartDate: Date;
  projectDeadline?: Date | null;
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
};

const normalizeDate = normalizeToLocalMidnight;

const addDays = (date: Date, days: number): Date => {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
};

/**
 * Validates that all dependencies are respected (predecessor finishes before successor starts)
 * 
 * ВАЖНО: В сценариях с эпиками зависимости проверяются МЕЖДУ СООТВЕТСТВУЮЩИМИ юнитами.
 * Т.е. если Проверка (линия 1) зависит от Монтаж (линия 0), то:
 * - Проверка unit 0 должна начаться после Монтаж unit 0
 * - Проверка unit 1 должна начаться после Монтаж unit 1
 * - и т.д.
 * 
 * Это уже учтено в calculateResourceBasedSchedule, поэтому здесь мы проверяем
 * зависимости ПО ЮНИТАМ, а не по всей линии целиком.
 */
function validateDependencies(
  slots: ScenarioCalculatedSlot[],
  lines: ScenarioLine[],
): ScheduleValidationError[] {
  const errors: ScheduleValidationError[] = [];
  
  // Group slots by line ID and unit index
  const slotsByLineAndUnit = new Map<string, ScenarioCalculatedSlot>();
  for (const slot of slots) {
    const key = `${slot.lineId}-${slot.unitIndex}`;
    slotsByLineAndUnit.set(key, slot);
  }

  const dependencies = buildScenarioUnitDependencies(lines);
  for (const slot of slots) for (const edge of dependencies.get(`${slot.lineId}-${slot.unitIndex}`) ?? []) {
    if (!isSupportedScenarioDependencyLag(edge.lag)) {
      errors.push({ type: "constraint_violation", lineId: slot.lineId, unitIndex: slot.unitIndex,
        message: "Задержка связи должна быть целым числом от −10000 до 10000 рабочих дней.", fixable: false, details: {} });
      continue;
    }
    const predecessorSlot = slotsByLineAndUnit.get(edge.key);
    if (!predecessorSlot || isScenarioDependencySatisfied(edge, predecessorSlot, slot)) continue;
    const boundary = getScenarioDependencyBoundary(edge, predecessorSlot);
    const actualDate = slot[boundary.side];
    const shift = daysBetween(parseDateKey(actualDate), boundary.date);
    errors.push({ type: "dependency_violation", lineId: slot.lineId, resourceId: slot.resourceId,
      unitIndex: slot.unitIndex,
      message: `Связь ${edge.type}: ${actualDate} раньше допустимой даты ${formatDateKey(boundary.date)}.`,
      fixable: true, details: { expectedDate: shiftDateKey(slot.startDate, shift), actualDate,
        predecessorLineId: predecessorSlot.lineId, dependencyType: edge.type, lag: edge.lag } });
  }

  return errors;
}

/**
 * Validates that no resource is overloaded (daily hours <= daily capacity)
 */
function validateResourceLoad(
  slots: ScenarioCalculatedSlot[],
  context: ValidationContext
): ScheduleValidationError[] {
  const errors: ScheduleValidationError[] = [];
  const resolveResourceDailyCapacity = createResourceDailyCapacityResolver(context);

  // Aggregate hours per resource per day
  const resourceDailyHours = new Map<string, Map<string, { hours: number; slots: ScenarioCalculatedSlot[] }>>();

  for (const slot of slots) {
    if (!slot.resourceId) continue;

    let resourceMap = resourceDailyHours.get(slot.resourceId);
    if (!resourceMap) {
      resourceMap = new Map();
      resourceDailyHours.set(slot.resourceId, resourceMap);
    }

    for (const [dateKey, hours] of Object.entries(slot.hoursPerDay)) {
      const existing = resourceMap.get(dateKey) || { hours: 0, slots: [] };
      existing.hours += hours;
      existing.slots.push(slot);
      resourceMap.set(dateKey, existing);
    }
  }

  // Check each resource's daily load
  for (const [resourceId, dailyMap] of resourceDailyHours) {
    for (const [dateKey, { hours, slots: daySlots }] of dailyMap) {
      const date = parseDateKey(dateKey);
      const maxDailyHours = resolveResourceDailyCapacity(resourceId, date);

      // Allow small tolerance for floating point errors
      if (hours > maxDailyHours + 0.01) {
        const resource = context.resources.find(r => r.id === resourceId);
        const resourceName = resource
          ? `${resource.firstName} ${resource.lastName}`.trim()
          : resourceId;

        errors.push({
          type: "overload",
          lineId: daySlots[0].lineId,
          resourceId,
          message: `Перегрузка ресурса "${resourceName}" ${dateKey}: ${formatWorkHours(hours)} ч вместо ${formatWorkHours(maxDailyHours)} ч`,
          fixable: true, // Can be fixed by spreading work across days
          details: {
            actualDate: dateKey,
            dailyHours: hours,
            maxDailyHours,
          },
        });
      }
    }
  }

  return errors;
}

/**
 * Validates that all tasks with units > 0 have scheduled slots
 */
function validateUnscheduledTasks(
  slots: ScenarioCalculatedSlot[],
  lines: ScenarioLine[]
): ScheduleValidationError[] {
  const errors: ScheduleValidationError[] = [];
  const scheduledLineIds = new Set(slots.map(s => s.lineId));

  for (const line of lines) {
    if (line.units > 0 && !scheduledLineIds.has(line.id)) {
      errors.push({
        type: "unscheduled_task",
        lineId: line.id,
        resourceId: line.assignments?.[0]?.resourceId ?? null,
        message: `Задача не запланирована (возможно, нет доступного ресурса)`,
        fixable: false, // Cannot auto-fix - needs manual assignment
        details: {},
      });
    }
  }

  return errors;
}

/**
 * Validates that the project finishes before the deadline (if specified)
 */
function validateDeadline(
  schedule: ScenarioCalculatedSchedule,
  context: ValidationContext
): ScheduleValidationError[] {
  const errors: ScheduleValidationError[] = [];

  if (!context.projectDeadline) return errors;

  const finishDate = parseDateKey(schedule.forecastFinish);
  const deadline = normalizeDate(context.projectDeadline);

  if (finishDate > deadline) {
    // Find the last task(s) causing the delay
    const lastSlots = schedule.slots.filter(s => s.endDate === schedule.forecastFinish);
    
    for (const slot of lastSlots) {
      errors.push({
        type: "deadline_exceeded",
        lineId: slot.lineId,
        unitIndex: slot.unitIndex,
        resourceId: slot.resourceId,
        message: `Проект завершается ${schedule.forecastFinish}, что позже дедлайна ${formatDateKey(deadline)}`,
        fixable: false, // Cannot auto-fix - needs scope reduction or more resources
        details: {
          actualDate: schedule.forecastFinish,
          projectDeadline: formatDateKey(deadline),
        },
      });
    }
  }

  return errors;
}

/**
 * Detects cyclic dependencies in the scenario lines
 */
function detectCyclicDependencies(lines: ScenarioLine[]): ScheduleValidationError[] {
  const errors: ScheduleValidationError[] = [];
  const lineIds = new Set(lines.map(l => l.id));
  const visited = new Set<string>();
  const recursionStack = new Set<string>();

  const hasCycle = (lineId: string, path: string[]): string[] | null => {
    if (recursionStack.has(lineId)) {
      return [...path, lineId];
    }
    if (visited.has(lineId)) {
      return null;
    }

    visited.add(lineId);
    recursionStack.add(lineId);

    const line = lines.find(l => l.id === lineId);
    if (line?.dependencies) {
      for (const dep of line.dependencies) {
        if (!lineIds.has(dep.predecessorLineId)) continue;
        const cyclePath = hasCycle(dep.predecessorLineId, [...path, lineId]);
        if (cyclePath) {
          return cyclePath;
        }
      }
    }

    recursionStack.delete(lineId);
    return null;
  };

  for (const line of lines) {
    if (!visited.has(line.id)) {
      const cyclePath = hasCycle(line.id, []);
      if (cyclePath) {
        errors.push({
          type: "cyclic_dependency",
          lineId: line.id,
          message: `Обнаружена циклическая зависимость: ${cyclePath.join(" → ")}`,
          fixable: false, // Cannot auto-fix - needs manual resolution
          details: {},
        });
        break; // Report only the first cycle found
      }
    }
  }

  return errors;
}

/**
 * Main validation function that runs all checks
 */
export const validateScenarioActiveBlocks = (schedule: ScenarioCalculatedSchedule, lines: ScenarioLine[], limit?: number | null): ScheduleValidationError[] => {
  const metadata = buildScenarioUnitOrderPlan(lines, line => Math.max(0, Math.round(line.units))).metadataByUnitKey;
  const intervals = schedule.slots.flatMap(slot => {
    const blockId = metadata.get(getScenarioUnitKey(slot.lineId, slot.unitIndex))?.blockKey;
    const dates = Object.entries(slot.hoursPerDay).filter(([, hours]) => hours > 0).map(([date]) => date).sort();
    return blockId && slot.resourceId && dates.length
      ? [{ resourceId: slot.resourceId, blockId, start: dates[0], end: dates.at(-1)! }] : [];
  });
  return validateActiveBlockIntervals(intervals, normalizeScenarioActiveBlockLimit(limit)).map(issue => ({
    type: "constraint_violation", lineId: schedule.slots.find(slot => slot.resourceId === issue.resourceId)?.lineId ?? "",
    resourceId: issue.resourceId, message: `WIP ${issue.resourceId}: ${issue.actual} открытых блоков ${issue.date} при лимите ${issue.expected}.`,
    fixable: false, details: { actualDate: issue.date },
  }));
};

export function validateSchedule(
  schedule: ScenarioCalculatedSchedule,
  lines: ScenarioLine[],
  context: ValidationContext
): ScheduleValidationResult {
  const allErrors: ScheduleValidationError[] = [];

  // 1. Check for cyclic dependencies first (prevents infinite loops)
  allErrors.push(...detectCyclicDependencies(lines));

  // If there are cyclic dependencies, skip other validations
  if (allErrors.some(e => e.type === "cyclic_dependency")) {
    return {
      isValid: false,
      errors: allErrors,
      fixableErrors: allErrors.filter(e => e.fixable),
      unfixableErrors: allErrors.filter(e => !e.fixable),
    };
  }

  // 2. Check for unscheduled tasks
  allErrors.push(...validateUnscheduledTasks(schedule.slots, lines));

  // 3. Check dependency violations
  allErrors.push(...validateDependencies(schedule.slots, lines));

  // 4. Check resource overload
  allErrors.push(...validateResourceLoad(schedule.slots, context));

  // 5. Check deadline
  allErrors.push(...validateDeadline(schedule, context));
  allErrors.push(...validateScenarioActiveBlocks(schedule, lines, context.activeBlockLimitPerResource));

  return {
    isValid: allErrors.length === 0,
    errors: allErrors,
    fixableErrors: allErrors.filter(e => e.fixable),
    unfixableErrors: allErrors.filter(e => !e.fixable),
  };
}

/**
 * Automatically fixes fixable errors by adjusting the schedule.
 * 
 * Fixable errors:
 * - dependency_violation: Move task to start after predecessor finishes
 * - overload: Spread task hours across multiple days
 * 
 * Unfixable errors (returned as-is):
 * - cyclic_dependency: Needs manual resolution
 * - deadline_exceeded: Needs scope reduction or more resources
 * - unscheduled_task: Needs manual resource assignment
 */
export function autoFixScheduleErrors(
  slots: ScenarioCalculatedSlot[],
  errors: ScheduleValidationError[],
  lines: ScenarioLine[],
  context: ValidationContext
): { slots: ScenarioCalculatedSlot[]; remainingErrors: ScheduleValidationError[] } {
  const fixableErrors = errors.filter(e => e.fixable);
  const unfixableErrors = errors.filter(e => !e.fixable);

  if (fixableErrors.length === 0) {
    return { slots, remainingErrors: unfixableErrors };
  }

  const currentSlots = [...slots];

  // Group dependency violations by line
  const dependencyViolations = fixableErrors.filter(e => e.type === "dependency_violation");
  const overloadErrors = fixableErrors.filter(e => e.type === "overload");

  // Fix dependency violations by moving tasks forward
  for (const error of dependencyViolations) {
    const { lineId, details } = error;
    const expectedDate = details.expectedDate;
    if (!expectedDate) continue;

    // A later unit's violation must not delay already valid earlier units.
    const lineSlots = currentSlots.filter(s => s.lineId === lineId
      && (error.unitIndex === undefined || s.unitIndex >= error.unitIndex));
    if (lineSlots.length === 0) continue;

    // Sort by unit index
    lineSlots.sort((a, b) => a.unitIndex - b.unitIndex);

    // Calculate the shift needed
    const currentStartDate = lineSlots[0].startDate;
    if (currentStartDate >= expectedDate) continue;

    const shiftDays = daysBetween(parseDateKey(currentStartDate), parseDateKey(expectedDate));
    if (shiftDays <= 0) continue;

    // Shift all slots for this line
    for (const slot of lineSlots) {
      const slotIndex = currentSlots.findIndex(
        s => s.lineId === slot.lineId && s.unitIndex === slot.unitIndex
      );
      if (slotIndex === -1) continue;

      const newHoursPerDay: Record<string, number> = {};
      let newStartDate = "";
      let newEndDate = "";

      for (const [dateKey, hours] of Object.entries(slot.hoursPerDay)) {
        const newDateKey = shiftDateKey(dateKey, shiftDays);
        newHoursPerDay[newDateKey] = hours;
        if (!newStartDate || newDateKey < newStartDate) newStartDate = newDateKey;
        if (!newEndDate || newDateKey > newEndDate) newEndDate = newDateKey;
      }

      currentSlots[slotIndex] = {
        ...slot,
        startDate: newStartDate || slot.startDate,
        endDate: newEndDate || slot.endDate,
        hoursPerDay: newHoursPerDay,
      };
    }
  }

  // Fix overload errors by spreading hours across days
  for (const error of overloadErrors) {
    const { resourceId, details } = error;
    const overloadDate = details.actualDate;
    const maxDailyHours = details.maxDailyHours || 8;
    if (!overloadDate || !resourceId) continue;

    // Get all slots for this resource on this day
    const affectedSlots = currentSlots.filter(
      s => s.resourceId === resourceId && s.hoursPerDay[overloadDate]
    );

    if (affectedSlots.length === 0) continue;

    // Calculate total hours on this day
    const totalHours = affectedSlots.reduce(
      (sum, s) => sum + (s.hoursPerDay[overloadDate] || 0),
      0
    );

    if (totalHours <= maxDailyHours) continue;

    // Calculate excess hours to move
    const excessHours = totalHours - maxDailyHours;
    let remainingExcess = excessHours;

    // Sort by unit index (prefer moving later units)
    affectedSlots.sort((a, b) => b.unitIndex - a.unitIndex);

    // Get working days for resource
    const calendar = context.resourceCalendars.find(c => c.resourceId === resourceId);
    const workingDays = calendar?.workingDays || [1, 2, 3, 4, 5];

    // Move excess hours to next available day
    for (const slot of affectedSlots) {
      if (remainingExcess <= 0) break;

      const slotHoursOnDay = slot.hoursPerDay[overloadDate] || 0;
      if (slotHoursOnDay <= 0) continue;

      const hoursToMove = Math.min(remainingExcess, slotHoursOnDay);
      remainingExcess -= hoursToMove;

      const slotIndex = currentSlots.findIndex(
        s => s.lineId === slot.lineId && s.unitIndex === slot.unitIndex
      );
      if (slotIndex === -1) continue;

      // Find the next available working day
      let nextDay = parseDateKey(overloadDate);
      nextDay = new Date(nextDay.getTime() + 24 * 60 * 60 * 1000);
      while (!workingDays.includes(nextDay.getDay())) {
        nextDay = new Date(nextDay.getTime() + 24 * 60 * 60 * 1000);
      }
      const nextDayKey = formatDateKey(nextDay);

      // Update hours
      const newHoursPerDay = { ...slot.hoursPerDay };
      newHoursPerDay[overloadDate] = slotHoursOnDay - hoursToMove;
      if (newHoursPerDay[overloadDate] <= 0.001) {
        delete newHoursPerDay[overloadDate];
      }
      newHoursPerDay[nextDayKey] = (newHoursPerDay[nextDayKey] || 0) + hoursToMove;

      // Recalculate start/end dates
      const dateKeys = Object.keys(newHoursPerDay).sort();
      const newStartDate = dateKeys[0] || slot.startDate;
      const newEndDate = dateKeys[dateKeys.length - 1] || slot.endDate;

      currentSlots[slotIndex] = {
        ...slot,
        startDate: newStartDate,
        endDate: newEndDate,
        hoursPerDay: newHoursPerDay,
      };
    }
  }

  return { slots: currentSlots, remainingErrors: unfixableErrors };
}

// Helper functions for date manipulation
function daysBetween(date1: Date, date2: Date): number {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.round((date2.getTime() - date1.getTime()) / oneDay);
}

function shiftDateKey(dateKey: string, days: number): string {
  return formatDateKey(addDays(parseDateKey(dateKey), days));
}

export type { ValidationContext };
