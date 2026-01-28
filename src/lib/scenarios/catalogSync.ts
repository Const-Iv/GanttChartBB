/**
 * Модуль синхронизации каталога проекта.
 * Предоставляет функции для обновления данных каталога из сценариев,
 * обеспечивая единый источник истины (Single Source of Truth).
 */

import type {
  Resource,
  ResourceLoadEntry,
  ResourceRateEntry,
  WorkNorm,
} from "@/lib/types";

/**
 * Генерация уникального ID для новых записей
 */
const generateId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
};

/**
 * Нормализация даты до начала дня (00:00:00) в локальном времени
 */
const normalizeDate = (date: Date): Date => {
  const normalized = new Date(date);
  normalized.setHours(0, 0, 0, 0);
  return normalized;
};

/**
 * Сравнение дат по дню (без времени)
 */
const isSameDay = (a: Date, b: Date): boolean => {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

// ============ Resource Rates ============

export interface UpdateResourceRateParams {
  resourceId: string;
  newRate: number;
  effectiveDate: Date;
  resourceRates: ResourceRateEntry[];
  resources: Resource[];
}

export interface UpdateResourceRateResult {
  resourceRates: ResourceRateEntry[];
  resources: Resource[];
}

/**
 * Обновляет ставку ресурса в каталоге.
 * - Если на указанную дату уже есть запись - обновляет её
 * - Если нет - создает новую запись
 * - Также обновляет базовую ставку в Resource, если это самая ранняя запись
 */
export const updateResourceRate = ({
  resourceId,
  newRate,
  effectiveDate,
  resourceRates,
  resources,
}: UpdateResourceRateParams): UpdateResourceRateResult => {
  const normalizedDate = normalizeDate(effectiveDate);
  
  // Находим существующую запись на эту дату
  const existingIndex = resourceRates.findIndex(
    (entry) =>
      entry.resourceId === resourceId &&
      isSameDay(new Date(entry.effectiveDate), normalizedDate)
  );

  let newResourceRates: ResourceRateEntry[];

  if (existingIndex >= 0) {
    // Обновляем существующую запись
    newResourceRates = resourceRates.map((entry, index) =>
      index === existingIndex ? { ...entry, hourlyRate: newRate } : entry
    );
  } else {
    // Создаем новую запись
    const newEntry: ResourceRateEntry = {
      id: generateId(),
      resourceId,
      effectiveDate: normalizedDate,
      hourlyRate: newRate,
    };
    newResourceRates = [...resourceRates, newEntry];
  }

  // Обновляем базовую ставку в Resource, если новая дата - самая ранняя
  const resourceEntries = newResourceRates
    .filter((e) => e.resourceId === resourceId)
    .sort((a, b) => new Date(a.effectiveDate).getTime() - new Date(b.effectiveDate).getTime());

  const earliestEntry = resourceEntries[0];
  const newResources = resources.map((resource) => {
    if (resource.id === resourceId && earliestEntry) {
      return { ...resource, hourlyRate: earliestEntry.hourlyRate };
    }
    return resource;
  });

  return {
    resourceRates: newResourceRates,
    resources: newResources,
  };
};

/**
 * Получает эффективную ставку ресурса на указанную дату.
 * Возвращает ставку из последней записи, которая вступила в силу до указанной даты.
 */
export const getEffectiveRateForDate = (
  resourceId: string,
  date: Date,
  resourceRates: ResourceRateEntry[],
  resources: Resource[]
): number => {
  const normalizedDate = normalizeDate(date);
  
  // Находим все записи для ресурса, отсортированные по дате
  const resourceEntries = resourceRates
    .filter((e) => e.resourceId === resourceId)
    .sort((a, b) => new Date(a.effectiveDate).getTime() - new Date(b.effectiveDate).getTime());

  // Находим последнюю запись, которая вступила в силу до указанной даты
  let effectiveEntry: ResourceRateEntry | null = null;
  for (const entry of resourceEntries) {
    if (new Date(entry.effectiveDate) <= normalizedDate) {
      effectiveEntry = entry;
    } else {
      break;
    }
  }

  if (effectiveEntry) {
    return effectiveEntry.hourlyRate;
  }

  // Если нет записей - берем базовую ставку из Resource
  const resource = resources.find((r) => r.id === resourceId);
  return resource?.hourlyRate ?? 0;
};

// ============ Resource Loads ============

export interface UpdateResourceLoadParams {
  resourceId: string;
  newMaxUnits: number;
  effectiveDate: Date;
  resourceLoads: ResourceLoadEntry[];
  resources: Resource[];
}

export interface UpdateResourceLoadResult {
  resourceLoads: ResourceLoadEntry[];
  resources: Resource[];
}

/**
 * Обновляет загрузку ресурса в каталоге.
 * - Если на указанную дату уже есть запись - обновляет её
 * - Если нет - создает новую запись
 * - Также обновляет базовую загрузку в Resource, если это самая ранняя запись
 */
export const updateResourceLoad = ({
  resourceId,
  newMaxUnits,
  effectiveDate,
  resourceLoads,
  resources,
}: UpdateResourceLoadParams): UpdateResourceLoadResult => {
  const normalizedDate = normalizeDate(effectiveDate);

  // Находим существующую запись на эту дату
  const existingIndex = resourceLoads.findIndex(
    (entry) =>
      entry.resourceId === resourceId &&
      isSameDay(new Date(entry.effectiveDate), normalizedDate)
  );

  let newResourceLoads: ResourceLoadEntry[];

  if (existingIndex >= 0) {
    // Обновляем существующую запись
    newResourceLoads = resourceLoads.map((entry, index) =>
      index === existingIndex ? { ...entry, maxUnits: newMaxUnits } : entry
    );
  } else {
    // Создаем новую запись
    const newEntry: ResourceLoadEntry = {
      id: generateId(),
      resourceId,
      effectiveDate: normalizedDate,
      maxUnits: newMaxUnits,
    };
    newResourceLoads = [...resourceLoads, newEntry];
  }

  // Обновляем базовую загрузку в Resource, если новая дата - самая ранняя
  const resourceEntries = newResourceLoads
    .filter((e) => e.resourceId === resourceId)
    .sort((a, b) => new Date(a.effectiveDate).getTime() - new Date(b.effectiveDate).getTime());

  const earliestEntry = resourceEntries[0];
  const newResources = resources.map((resource) => {
    if (resource.id === resourceId && earliestEntry) {
      return { ...resource, maxUnits: earliestEntry.maxUnits };
    }
    return resource;
  });

  return {
    resourceLoads: newResourceLoads,
    resources: newResources,
  };
};

/**
 * Получает эффективную загрузку ресурса на указанную дату.
 * Возвращает загрузку из последней записи, которая вступила в силу до указанной даты.
 */
export const getEffectiveLoadForDate = (
  resourceId: string,
  date: Date,
  resourceLoads: ResourceLoadEntry[],
  resources: Resource[]
): number => {
  const normalizedDate = normalizeDate(date);

  // Находим все записи для ресурса, отсортированные по дате
  const resourceEntries = resourceLoads
    .filter((e) => e.resourceId === resourceId)
    .sort((a, b) => new Date(a.effectiveDate).getTime() - new Date(b.effectiveDate).getTime());

  // Находим последнюю запись, которая вступила в силу до указанной даты
  let effectiveEntry: ResourceLoadEntry | null = null;
  for (const entry of resourceEntries) {
    if (new Date(entry.effectiveDate) <= normalizedDate) {
      effectiveEntry = entry;
    } else {
      break;
    }
  }

  if (effectiveEntry) {
    return effectiveEntry.maxUnits;
  }

  // Если нет записей - берем базовую загрузку из Resource
  const resource = resources.find((r) => r.id === resourceId);
  return resource?.maxUnits ?? 40; // 40 часов в неделю по умолчанию
};

// ============ Work Norms ============

export interface UpsertWorkNormParams {
  taskTypeId: string;
  minutesPerUnit: number;
  workNorms: WorkNorm[];
  unitLabel?: string;
  unitName?: string;
  unitCount?: number;
}

export interface UpsertWorkNormResult {
  workNorms: WorkNorm[];
  workNormId: string;
}

/**
 * Создает или обновляет норму для типа задачи.
 * - Если норма для taskTypeId уже существует - обновляет её
 * - Если нет - создает новую
 */
export const upsertWorkNorm = ({
  taskTypeId,
  minutesPerUnit,
  workNorms,
  unitLabel,
  unitName,
  unitCount,
}: UpsertWorkNormParams): UpsertWorkNormResult => {
  // Находим существующую норму для типа задачи
  const existingIndex = workNorms.findIndex(
    (norm) => norm.taskTypeId === taskTypeId
  );

  let newWorkNorms: WorkNorm[];
  let workNormId: string;

  if (existingIndex >= 0) {
    // Обновляем существующую норму
    workNormId = workNorms[existingIndex].id;
    newWorkNorms = workNorms.map((norm, index) =>
      index === existingIndex
        ? {
            ...norm,
            minutesPerUnit,
            ...(unitLabel !== undefined && { unitLabel }),
            ...(unitName !== undefined && { unitName }),
            ...(unitCount !== undefined && { unitCount }),
          }
        : norm
    );
  } else {
    // Создаем новую норму
    workNormId = generateId();
    const newNorm: WorkNorm = {
      id: workNormId,
      taskTypeId,
      minutesPerUnit,
      unitLabel,
      unitName,
      unitCount,
    };
    newWorkNorms = [...workNorms, newNorm];
  }

  return {
    workNorms: newWorkNorms,
    workNormId,
  };
};

/**
 * Получает норму для строки сценария.
 * Сначала ищет по workNormId, затем по taskTypeId.
 */
export const getWorkNormForLine = (
  taskTypeId: string,
  workNormId: string | undefined,
  workNorms: WorkNorm[]
): WorkNorm | null => {
  // Если указан конкретный workNormId - используем его
  if (workNormId) {
    const norm = workNorms.find((n) => n.id === workNormId);
    if (norm) return norm;
  }

  // Иначе ищем по taskTypeId
  return workNorms.find((n) => n.taskTypeId === taskTypeId) ?? null;
};

/**
 * Получает часы на единицу для строки сценария.
 * Использует customHoursPerUnit если задано, иначе берет из нормы.
 */
export const getHoursPerUnitForLine = (
  taskTypeId: string,
  workNormId: string | undefined,
  customHoursPerUnit: number | undefined,
  workNorms: WorkNorm[]
): number => {
  // Если задано кастомное значение - используем его
  if (customHoursPerUnit !== undefined && customHoursPerUnit > 0) {
    return customHoursPerUnit;
  }

  // Иначе берем из нормы
  const norm = getWorkNormForLine(taskTypeId, workNormId, workNorms);
  if (norm && norm.minutesPerUnit > 0) {
    return norm.minutesPerUnit / 60;
  }

  return 0;
};
