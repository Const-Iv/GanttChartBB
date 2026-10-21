/**
 * Математические функции для расчета метрик строк сценария.
 * Все данные берутся из каталога проекта (единый источник истины).
 */

import type { Resource, ResourceRateEntry, ScenarioLine, TaskType, WorkNorm } from "@/lib/types";
import { getEffectiveRateForDate } from "./catalogSync";

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const getNormUnitCount = (norm: WorkNorm | null): number =>
  norm && isPositiveNumber(norm.unitCount) ? norm.unitCount : 1;

export const resolveScenarioLineNorm = (line: ScenarioLine, workNorms: WorkNorm[]): WorkNorm | null =>
  workNorms.find(norm => norm.id === line.workNormId)
  ?? workNorms.find(norm => norm.taskTypeId === line.taskTypeId) ?? null;

/**
 * Часы на одну задачу сценария по нормативу каталога:
 * unitCount × minutesPerUnit / 60.
 */
export const getScenarioNormHoursPerTask = (norm: WorkNorm | null): number => {
  if (!norm || !isPositiveNumber(norm.minutesPerUnit)) return 0;
  return (getNormUnitCount(norm) * norm.minutesPerUnit) / 60;
};

/**
 * Получает количество единиц для строки сценария.
 */
export const getScenarioLineUnits = (line: ScenarioLine): number => {
  if (isPositiveNumber(line.units)) return line.units;
  // Если units не задано, но задано customHoursPerUnit - считаем как 1 единицу
  if (isPositiveNumber(line.customHoursPerUnit)) return 1;
  return 0;
};

/**
 * Получает часы на единицу для строки сценария.
 * Использует customHoursPerUnit если задано, иначе берет из нормы каталога.
 */
export const getScenarioLineHoursPerUnit = (
  line: ScenarioLine,
  norm: WorkNorm | null,
  workNorms?: WorkNorm[]
): number => {
  // Если есть customHoursPerUnit - используем его
  if (isPositiveNumber(line.customHoursPerUnit)) return line.customHoursPerUnit;
  
  // Если передан массив workNorms и есть workNormId - ищем норму по ID
  if (workNorms && line.workNormId) {
    const specificNorm = workNorms.find(n => n.id === line.workNormId);
    if (specificNorm) {
      return getScenarioNormHoursPerTask(specificNorm);
    }
  }
  
  // Иначе используем переданную норму (найденную по taskTypeId)
  if (norm) return getScenarioNormHoursPerTask(norm);
  return 0;
};

/**
 * Получает общее количество часов для строки сценария.
 */
export const getScenarioLineTotalHours = (
  line: ScenarioLine,
  norm: WorkNorm | null,
  workNorms?: WorkNorm[]
): number => {
  const units = getScenarioLineUnits(line);
  const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, workNorms);
  return units > 0 && hoursPerUnit > 0 ? units * hoursPerUnit : 0;
};

/**
 * Получает ставку по умолчанию для строки сценария (ресурс роли, игнорируя назначения).
 * Используется для сравнения с фактической ставкой назначенного ресурса.
 */
export const getScenarioLineDefaultRate = (
  line: ScenarioLine,
  taskType: TaskType | null,
  resources: Resource[]
): number => {
  // Всегда используем ресурс по умолчанию для роли (игнорируем назначения)
  const preferredRoleId = line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
  if (!preferredRoleId) return 0;

  const defaultResource = resources.find(r => r.roleId === preferredRoleId && r.isActive);
  return defaultResource?.hourlyRate ?? 0;
};

/**
 * Получает ставку для строки сценария из каталога.
 * Ставка берется для назначенного ресурса или ресурса по умолчанию для роли.
 */
export const getScenarioLineRate = (
  line: ScenarioLine,
  taskType: TaskType | null,
  resources: Resource[],
  resourceRates?: ResourceRateEntry[],
  date?: Date
): number => {
  // Находим ID ресурса (назначенный или по умолчанию для роли)
  let resourceId = line.assignments?.[0]?.resourceId;
  
  if (!resourceId) {
    // Находим ресурс по умолчанию для роли типа задачи
    const preferredRoleId = line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
    if (preferredRoleId) {
      const defaultResource = resources.find(r => r.roleId === preferredRoleId && r.isActive);
      resourceId = defaultResource?.id;
    }
  }

  if (!resourceId) return 0;

  // Если передана дата и история ставок - получаем эффективную ставку на дату
  if (date && resourceRates) {
    return getEffectiveRateForDate(resourceId, date, resourceRates, resources);
  }

  // Иначе берем текущую ставку из ресурса
  const resource = resources.find(r => r.id === resourceId && r.isActive);
  return resource?.hourlyRate ?? 0;
};

/**
 * Получает общую стоимость строки сценария.
 */
export const getScenarioLineTotalCost = (
  line: ScenarioLine,
  taskType: TaskType | null,
  norm: WorkNorm | null,
  resources: Resource[],
  resourceRates?: ResourceRateEntry[],
  date?: Date,
  workNorms?: WorkNorm[]
): number => {
  const hours = getScenarioLineTotalHours(line, norm, workNorms);
  if (hours <= 0) return 0;
  const rate = getScenarioLineRate(line, taskType, resources, resourceRates, date);
  return rate > 0 ? hours * rate : 0;
};

// Re-export функции из catalogSync для удобства
export { getEffectiveRateForDate, getHoursPerUnitForLine, getWorkNormForLine } from "./catalogSync";
