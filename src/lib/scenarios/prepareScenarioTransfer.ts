import workHours from "../../../backend/src/lib/taskWorkEstimate";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import type { ScenarioCalculatedSchedule, ScenarioCatalog, ScenarioLine } from "@/lib/types";
import { calculateScenarioCosts } from "./costs";
import { getScenarioLineHoursPerUnit, getScenarioLineUnits, resolveScenarioLineNorm } from "./lineMath";
import { getScenarioPlanningInputHash, normalizeScenarioPlanningConstraint, type ScenarioPlanningContext } from "./planningConstraints";
import { summarizeScenarioSchedule } from "./scheduleSummary";
import { validateSchedule } from "./validateSchedule";
import { isScenarioScheduleWithinFixedConstraints } from "./scenarioIterationOptimizer";
import { isSupportedScenarioDependencyLag } from "./dependencyPolicy";

type TransferResult = { ok: true; schedule: ScenarioCalculatedSchedule } | { ok: false; reason: string };
const invalid = (): TransferResult => ({ ok: false,
  reason: "Расчёт сценария неполный или содержит ошибки. Выполните расчёт заново перед переносом." });
const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && formatDateKey(parseDateKey(value)) === value;

/** Validate the selected result without repairing or rescheduling any slot. */
export const prepareScenarioTransfer = ({ schedule, lines, startDate, catalog, planningContext }: {
  schedule: ScenarioCalculatedSchedule | null | undefined; lines: ScenarioLine[]; startDate: Date;
  catalog: ScenarioCatalog; planningContext: ScenarioPlanningContext;
}): TransferResult => {
  const activeLines = lines.filter(line => line.units > 0 || line.customHoursPerUnit);
  if (!schedule || schedule.inputHash !== getScenarioPlanningInputHash(activeLines, startDate, catalog, planningContext)) {
    return { ok: false, reason: "Расчёт сценария устарел. Выполните расчёт заново перед переносом: изменились исходные данные или правила расчёта." };
  }
  if (!activeLines.length || schedule.unfixableErrors?.length || schedule.optimizationDiagnostics?.feasible === false) return invalid();
  if (!Array.isArray(schedule.slots) || schedule.slots.some(slot => !slot || !slot.hoursPerDay
    || typeof slot.hoursPerDay !== "object" || Array.isArray(slot.hoursPerDay))) return invalid();
  const constraint = normalizeScenarioPlanningConstraint(planningContext.planningConstraint);
  const targetDeadline = constraint.mode === "deadline" || constraint.mode === "budget_deadline" ? constraint.targetDeadline : null;
  if (targetDeadline && (!isDateKey(targetDeadline) || schedule.forecastFinish > targetDeadline)) return invalid();
  const resources = new Map(catalog.resources.map(resource => [resource.id, resource]));
  const activeIds = new Set(activeLines.map(line => line.id));
  if (activeIds.size !== activeLines.length) return invalid();
  const expected = new Map<string, { hours: number; line: ScenarioLine }>();
  for (const line of activeLines) {
    if (line.dependencies?.some(edge => !activeIds.has(edge.predecessorLineId)
      || !["FS", "SS", "FF", "SF"].includes(edge.type) || !isSupportedScenarioDependencyLag(edge.lag))) return invalid();
    const hours = line.isMilestone ? 0 : getScenarioLineHoursPerUnit(line, resolveScenarioLineNorm(line, catalog.workNorms), catalog.workNorms);
    if ((!line.isMilestone && hours <= 0) || !Number.isFinite(hours)) return invalid();
    for (let index = 0; index < Math.round(getScenarioLineUnits(line)); index += 1) {
      const key = `${line.id}-${index}`;
      if (expected.has(key)) return invalid();
      expected.set(key, { hours, line });
    }
  }
  for (const slot of schedule.slots) {
    const key = `${slot.lineId}-${slot.unitIndex}`;
    const unit = expected.get(key);
    if (!unit || !Number.isInteger(slot.unitIndex) || !isDateKey(slot.startDate) || !isDateKey(slot.endDate) || slot.startDate > slot.endDate
      || slot.startDate < formatDateKey(startDate)
      || !workHours.sameHours(slot.totalHours, unit.hours)) return invalid();
    if (unit.line.earliestStartDate && slot.startDate < unit.line.earliestStartDate) return invalid();
    const resource = resources.get(slot.resourceId ?? "");
    if (!unit.line.isMilestone && (!resource || resource.isActive === false)) return invalid();
    const assignedId = unit.line.assignments?.[0]?.resourceId;
    const preferredRole = resources.get(assignedId ?? "")?.roleId ?? unit.line.roleId
      ?? catalog.taskTypes.find(type => type.id === unit.line.taskTypeId)?.preferredRoleIds?.[0];
    if (!unit.line.isMilestone && (assignedId && slot.resourceId !== assignedId
      ? !preferredRole || !constraint.interchangeableRoleIds?.includes(preferredRole) || resource?.roleId !== preferredRole
      : !assignedId && preferredRole && resource?.roleId !== preferredRole)) return invalid();
    const daily = Object.entries(slot.hoursPerDay);
    if (daily.some(([date, hours]) => !isDateKey(date) || date < slot.startDate || date > slot.endDate
      || !Number.isFinite(hours) || hours < 0)
      || !workHours.sameHours(workHours.sumWorkHours(daily.map(([, hours]) => hours)), unit.hours)) return invalid();
    const positiveDates = daily.filter(([, hours]) => hours > 0).map(([date]) => date).sort();
    if (!unit.line.isMilestone && (positiveDates[0] !== slot.startDate || positiveDates.at(-1) !== slot.endDate)) return invalid();
    expected.delete(key);
  }
  if (expected.size || !schedule.slots.length) return invalid();
  const summary = summarizeScenarioSchedule({ startDate, slots: schedule.slots });
  if (Object.entries(summary).some(([key, value]) => schedule[key as keyof typeof summary] !== value)) return invalid();
  const validation = validateSchedule(schedule, activeLines, {
    activeBlockLimitPerResource: constraint.activeBlockLimitPerResource,
    projectStartDate: startDate, resources: catalog.resources, resourceLoads: catalog.resourceLoads,
    projectDeadline: targetDeadline ? parseDateKey(targetDeadline) : null,
    resourceCalendars: catalog.resourceCalendars, administrativeWorkloadNorms: catalog.administrativeWorkloadNorms,
  });
  if (!validation.isValid || !isScenarioScheduleWithinFixedConstraints({ schedule, lines: activeLines, startDate, catalog, planningContext })
    || calculateScenarioCosts({ schedule, catalog, serviceExpenses: planningContext.serviceExpenses }).totalCost === null) return invalid();
  return { ok: true, schedule };
};
