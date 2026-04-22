import { getCalendarDaySpanInclusive } from "@/lib/dateUtils";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import {
  applyScenarioPlanningConstraints,
  type ScenarioPlanningContext,
} from "@/lib/scenarios/planningConstraints";
import { autoFixScheduleErrors, validateSchedule } from "@/lib/scenarios/validateSchedule";
import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioCatalog,
  ScenarioCalculatedSchedule,
  ScenarioDependency,
  ScenarioLine,
  ScheduleValidationError,
} from "@/lib/types";

type LegacyScenarioLineRecord = ScenarioLine & {
  hoursOverride?: unknown;
};

const getLegacyHoursOverride = (line: ScenarioLine): number | undefined => {
  const candidate = (line as LegacyScenarioLineRecord).hoursOverride;
  return typeof candidate === "number" && Number.isFinite(candidate) ? candidate : undefined;
};

export const normalizeScenarioLines = (lines: ScenarioLine[]): ScenarioLine[] =>
  lines.map((line, index) => {
    const previousLine = index > 0 ? lines[index - 1] : null;
    const dependenciesRaw: ScenarioDependency[] = Array.isArray(line.dependencies)
      ? line.dependencies
      : previousLine
      ? [{ predecessorLineId: previousLine.id, type: "FS", lag: 0 }]
      : [];

    return {
      ...line,
      units: Number.isFinite(line.units) ? Math.max(0, Math.round(line.units)) : 0,
      dependencies: dependenciesRaw.map((dependency) => ({
        ...dependency,
        lag: 0,
      })),
    };
  });

export const migrateLegacyScenarioLines = (lines: ScenarioLine[]): ScenarioLine[] =>
  lines.map((line) => {
    const legacyHoursOverride = getLegacyHoursOverride(line);
    const customHoursPerUnit =
      legacyHoursOverride !== undefined && line.customHoursPerUnit === undefined
        ? legacyHoursOverride
        : line.customHoursPerUnit;

    return {
      ...line,
      customHoursPerUnit,
      assignments: line.assignments?.map((assignment) => ({
        resourceId: assignment.resourceId,
      })),
    };
  });

type ScenarioScheduleValidationContext = {
  projectStartDate: Date;
  projectDeadline?: Date | null;
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
};

const formatScenarioDateKey = (date: Date): string => {
  const normalized = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return `${normalized.getFullYear()}-${String(normalized.getMonth() + 1).padStart(2, "0")}-${String(normalized.getDate()).padStart(2, "0")}`;
};

export const calculateScenarioScheduleWithValidation = (
  lines: ScenarioLine[],
  startDate: Date,
  projectCatalog: ScenarioCatalog,
  projectDeadline: Date | null = null,
  planningContext?: ScenarioPlanningContext,
): { schedule: ScenarioCalculatedSchedule; unfixableErrors: ScheduleValidationError[] } | null => {
  const filteredLines = lines.filter((line) => line.units > 0 || line.customHoursPerUnit);
  if (filteredLines.length === 0) return null;

  const scheduleContext = {
    projectStartDate: startDate,
    taskTypes: projectCatalog.taskTypes,
    workNorms: projectCatalog.workNorms,
    resources: projectCatalog.resources,
    resourceLoads: projectCatalog.resourceLoads,
    resourceCalendars: projectCatalog.resourceCalendars,
  };
  const validationContext: ScenarioScheduleValidationContext = {
    projectStartDate: startDate,
    projectDeadline,
    resources: projectCatalog.resources,
    resourceLoads: projectCatalog.resourceLoads,
    resourceCalendars: projectCatalog.resourceCalendars,
  };

  const initialSchedule = calculateResourceBasedSchedule(filteredLines, scheduleContext);
  const maxFixIterations = 50;
  let iteration = 0;
  let currentSlots = initialSchedule.slots;
  let unfixableErrors: ScheduleValidationError[] = [];
  let lastValidationErrorsJson = "";
  let lastSlotsJson = "";

  while (iteration < maxFixIterations) {
    iteration += 1;

    const tempSchedule = {
      ...initialSchedule,
      slots: currentSlots,
    };
    const validationResult = validateSchedule(tempSchedule, filteredLines, validationContext);

    if (validationResult.isValid) {
      unfixableErrors = [];
      break;
    }

    const currentErrorsJson = JSON.stringify(validationResult.errors);
    const currentSlotsJson = JSON.stringify(currentSlots);
    if (currentErrorsJson === lastValidationErrorsJson && currentSlotsJson === lastSlotsJson) {
      unfixableErrors = validationResult.errors;
      break;
    }
    lastValidationErrorsJson = currentErrorsJson;
    lastSlotsJson = currentSlotsJson;

    if (validationResult.fixableErrors.length > 0) {
      const fixResult = autoFixScheduleErrors(
        currentSlots,
        validationResult.errors,
        filteredLines,
        validationContext,
      );
      currentSlots = fixResult.slots;
      unfixableErrors = fixResult.remainingErrors;
      if (
        validationResult.fixableErrors.length === 0 ||
        fixResult.remainingErrors.length === validationResult.errors.length
      ) {
        break;
      }
    } else {
      unfixableErrors = validationResult.unfixableErrors;
      break;
    }
  }

  if (iteration >= maxFixIterations) {
    const tempSchedule = {
      ...initialSchedule,
      slots: currentSlots,
    };
    const validationResult = validateSchedule(tempSchedule, filteredLines, validationContext);
    if (!validationResult.isValid) {
      unfixableErrors = validationResult.errors;
    }
  }

  const start = new Date(startDate);
  let finishDate = start;
  const workingDaysSet = new Set<string>();

  for (const slot of currentSlots) {
    const slotEnd = new Date(slot.endDate);
    if (slotEnd.getTime() > finishDate.getTime()) {
      finishDate = slotEnd;
    }
    for (const dateKey of Object.keys(slot.hoursPerDay)) {
      workingDaysSet.add(dateKey);
    }
  }

  const schedule: ScenarioCalculatedSchedule = {
      ...initialSchedule,
      slots: currentSlots,
      totalDurationDays: Math.max(1, workingDaysSet.size),
      totalCalendarDays: getCalendarDaySpanInclusive(start, finishDate),
      forecastFinish: formatScenarioDateKey(finishDate),
      unfixableErrors: unfixableErrors.length > 0 ? unfixableErrors : undefined,
  };

  return {
    schedule: planningContext
      ? applyScenarioPlanningConstraints({
          lines: filteredLines,
          startDate,
          catalog: projectCatalog,
          baseSchedule: schedule,
          planningConstraint: planningContext.planningConstraint,
          reportingPeriods: planningContext.reportingPeriods,
          serviceExpenses: planningContext.serviceExpenses,
        })
      : schedule,
    unfixableErrors,
  };
};
