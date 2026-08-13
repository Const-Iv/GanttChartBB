import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import {
  applyScenarioPlanningConstraints,
  type ScenarioPlanningContext,
} from "@/lib/scenarios/planningConstraints";
import {
  getScheduleEstimatedCost,
  optimizeScenarioScheduleWithinFixedConstraints,
} from "@/lib/scenarios/scenarioIterationOptimizer";
import { summarizeScenarioSchedule } from "@/lib/scenarios/scheduleSummary";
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
      roleId: line.roleId ?? null,
      units: Number.isFinite(line.units) ? Math.max(0, Math.round(line.units)) : 0,
      dependencies: dependenciesRaw.map((dependency) => ({
        ...dependency,
        lag: Number.isFinite(dependency.lag) ? dependency.lag : 0,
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
      roleId: line.roleId ?? null,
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
    schedulingPolicy: planningContext?.planningConstraint ?? null,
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

  const scheduleSummary = summarizeScenarioSchedule({
    startDate,
    slots: currentSlots,
  });

  const schedule: ScenarioCalculatedSchedule = {
      ...initialSchedule,
      slots: currentSlots,
      totalDurationDays: scheduleSummary.totalDurationDays,
      totalCalendarDays: scheduleSummary.totalCalendarDays,
      forecastStart: scheduleSummary.forecastStart,
      forecastFinish: scheduleSummary.forecastFinish,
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

export const calculateScenarioScheduleIteratively = (
  lines: ScenarioLine[],
  startDate: Date,
  projectCatalog: ScenarioCatalog,
  projectDeadline: Date | null = null,
  planningContext?: ScenarioPlanningContext,
): { schedule: ScenarioCalculatedSchedule; unfixableErrors: ScheduleValidationError[] } | null => {
  const singlePass = calculateScenarioScheduleWithValidation(
    lines,
    startDate,
    projectCatalog,
    projectDeadline,
    planningContext
  );
  if (!singlePass) return null;

  if (!planningContext) {
    return {
      ...singlePass,
      schedule: {
        ...singlePass.schedule,
        iterationDiagnostics: {
          iterations: [
            {
              iteration: 1,
              activeBlockLimitPerResource: null,
              forecastFinish: singlePass.schedule.forecastFinish,
              totalDurationDays: singlePass.schedule.totalDurationDays,
              totalCalendarDays: singlePass.schedule.totalCalendarDays,
              estimatedCost: getScheduleEstimatedCost(singlePass.schedule, projectCatalog),
              feasible: singlePass.schedule.optimizationDiagnostics?.feasible ?? true,
              budgetFeasible: singlePass.schedule.optimizationDiagnostics?.budgetFeasible ?? true,
              deadlineFeasible: singlePass.schedule.optimizationDiagnostics?.deadlineFeasible ?? true,
              unfixableErrorCount: singlePass.unfixableErrors.length,
              movedSlotCount: 0,
              iterationReductionDays: 0,
              totalReductionDays: 0,
              changes: [],
            },
          ],
          selectedIteration: 1,
          stopReason: "single_pass",
        },
      },
    };
  }

  const optimized = optimizeScenarioScheduleWithinFixedConstraints({
    schedule: singlePass.schedule,
    lines,
    startDate,
    catalog: projectCatalog,
    planningContext,
    unfixableErrorCount: singlePass.unfixableErrors.length,
  });
  const selectedIteration = optimized.iterations[optimized.iterations.length - 1]?.iteration ?? 1;

  return {
    schedule: {
      ...optimized.schedule,
      iterationDiagnostics: {
        iterations: optimized.iterations,
        selectedIteration,
        stopReason: "fixed_constraints_optimized",
      },
    },
    unfixableErrors: singlePass.unfixableErrors,
  };
};
