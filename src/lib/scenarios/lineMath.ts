import type { Resource, ScenarioLine, TaskType, WorkNorm } from "@/lib/types";

const isPositiveNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

export const getScenarioLineUnits = (line: ScenarioLine): number => {
  if (isPositiveNumber(line.units)) return line.units;
  // Compatibility: allow saving lines with override hours but empty units.
  if (isPositiveNumber(line.hoursOverride)) return 1;
  return 0;
};

export const getScenarioLineHoursPerUnit = (line: ScenarioLine, norm: WorkNorm | null): number => {
  // hoursOverride semantics (per user decision): hours per 1 unit.
  if (isPositiveNumber(line.hoursOverride)) return line.hoursOverride;
  if (norm && isPositiveNumber(norm.minutesPerUnit)) return norm.minutesPerUnit / 60;
  return 0;
};

export const getScenarioLineTotalHours = (line: ScenarioLine, norm: WorkNorm | null): number => {
  const units = getScenarioLineUnits(line);
  const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm);
  return units > 0 && hoursPerUnit > 0 ? units * hoursPerUnit : 0;
};

export const getScenarioLineDefaultRate = (
  line: ScenarioLine,
  taskType: TaskType | null,
  resources: Resource[]
): number => {
  const assignmentResourceId = line.assignments?.[0]?.resourceId;
  if (assignmentResourceId) {
    const resource = resources.find(r => r.id === assignmentResourceId && r.isActive);
    return resource?.hourlyRate ?? 0;
  }

  const preferredRoleId = taskType?.preferredRoleIds?.[0] ?? null;
  if (!preferredRoleId) return 0;

  const roleResources = resources.filter(r => r.roleId === preferredRoleId && r.isActive);
  if (roleResources.length === 0) return 0;
  return roleResources.reduce((sum, r) => sum + (r.hourlyRate || 0), 0) / roleResources.length;
};

export const getScenarioLineRate = (line: ScenarioLine, taskType: TaskType | null, resources: Resource[]): number => {
  if (isPositiveNumber(line.rateOverride)) return line.rateOverride;
  return getScenarioLineDefaultRate(line, taskType, resources);
};

export const getScenarioLineTotalCost = (line: ScenarioLine, taskType: TaskType | null, norm: WorkNorm | null, resources: Resource[]): number => {
  const hours = getScenarioLineTotalHours(line, norm);
  if (hours <= 0) return 0;
  const rate = getScenarioLineRate(line, taskType, resources);
  return rate > 0 ? hours * rate : 0;
};

