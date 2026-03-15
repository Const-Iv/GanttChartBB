import type {
  Group,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourcePayment,
  ResourceRateEntry,
  Role,
  ServiceExpense,
  Task,
  TaskAssignment,
} from "@/lib/types";
import {
  hasBlockingColumnIssues,
  normalizeImportLookupKey,
  normalizeImportText,
  parseCsvText,
  parseImportDate,
  parseImportDuration,
  parseImportNumericValue,
  resolveImportColumns,
  type ColumnResolution,
  type ColumnResolutionIssue,
  type ImportColumnOption,
  type ImportColumnOverrides,
  type ImportSchemaProfile,
} from "@/lib/import/columnResolver";

export type BudgetImportMatchCandidate = {
  id: string;
  label: string;
  kind: "exact" | "similar";
};

export type BudgetImportPerson = {
  id: string;
  sourceName: string;
  firstName: string;
  lastName: string;
  roleName: string;
  roleId: string | null;
  hourlyRate: number;
  matchedResourceId: string | null;
  matchCandidates: BudgetImportMatchCandidate[];
  conflicts: string[];
};

export type BudgetImportEntry = {
  key: string;
  taskName: string;
  personId: string;
  dateHours: Record<string, number>;
  totalHours: number;
};

export type BudgetImportServiceEntry = {
  id: string;
  name: string;
  date: Date;
  amount: number;
};

export type BudgetImportSkip = {
  row: number;
  taskName: string;
  personName: string;
  date: string;
  hours: string;
  reason: string;
};

export type BudgetImportPreview = {
  fileName: string;
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
  availableColumns: ImportColumnOption[];
  columnResolutions: ColumnResolution[];
  columnIssues: ColumnResolutionIssue[];
  hasBlockingColumnIssues: boolean;
  startDate: Date | null;
  endDate: Date | null;
  selectedStartDate: Date | null;
  dateKeys: string[];
  rowsCount: number;
  totalHours: number;
  people: BudgetImportPerson[];
  entries: BudgetImportEntry[];
  serviceEntries: BudgetImportServiceEntry[];
  skipped: BudgetImportSkip[];
  newRoles: Role[];
};

export type BudgetImportResult = {
  groupsNext: Group[];
  tasksNext: Task[];
  assignmentsNext: TaskAssignment[];
  resourcesNext: Resource[];
  resourceRatesNext: ResourceRateEntry[];
  resourceLoadsNext: ResourceLoadEntry[];
  resourcePaymentsNext: ResourcePayment[];
  serviceExpensesNext: ServiceExpense[];
  resourceCalendarsNext: ResourceCalendar[];
  rolesNext: Role[];
};

type BuildBudgetImportPreviewParams = {
  csvText: string;
  fileName: string;
  resources: Resource[];
  roles: Role[];
  serviceRoleKeys: string[];
  columnOverrides?: ImportColumnOverrides;
};

type BuildBudgetImportResultParams = {
  preview: BudgetImportPreview;
  resources: Resource[];
  roles: Role[];
  techWorksCsv?: string | null;
  getMappedGroupName: (taskName: string) => string | null;
  hoursPerDay: number;
  budgetImportGroupName: string;
  buildTaskScheduleFromDates: (
    dateKeys: string[],
    options: { respectWorkingDays: boolean },
  ) => {
    startDate: Date;
    duration: number;
    breakDates: string[];
    actualStart?: Date | null;
    actualFinish?: Date | null;
  };
  mergeManualWorkingDatesFromDateKeys: (
    existing: string[] | undefined,
    dateKeys: string[],
  ) => string[] | undefined;
};

const formatDateKey = (value: Date) => {
  const year = String(value.getFullYear()).padStart(4, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const roundHoursValue = (value: number, precision = 4) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const isLikelyPersonName = (value: string) => {
  const normalized = normalizeImportText(value);
  if (!normalized) return false;
  const tokens = normalized.split(" ").filter(Boolean);
  if (tokens.length < 2 || tokens.length > 4) return false;
  return /^[\p{L}\s.'-]+$/u.test(normalized);
};

const createBudgetImportProfile = ({
  resources,
  roles,
  serviceRoleKeys,
}: {
  resources: Resource[];
  roles: Role[];
  serviceRoleKeys: string[];
}): ImportSchemaProfile => {
  const knownPersonKeys = new Set<string>();
  resources.forEach((resource) => {
    knownPersonKeys.add(normalizeImportLookupKey(`${resource.firstName} ${resource.lastName}`));
    if (resource.nickname) {
      knownPersonKeys.add(normalizeImportLookupKey(resource.nickname));
    }
  });
  const knownRoleKeys = new Set<string>([
    ...roles.map((role) => normalizeImportLookupKey(role.name)),
    ...serviceRoleKeys.map((key) => normalizeImportLookupKey(key)),
  ]);

  const numericScore = (columnValues: string[]) => {
    const nonEmpty = columnValues.filter((value) => value.length > 0);
    if (nonEmpty.length === 0) return 0;
    const numericCount = nonEmpty.filter((value) => parseImportNumericValue(value) !== null).length;
    return numericCount / nonEmpty.length;
  };

  const textScore = (columnValues: string[]) => {
    const nonEmpty = columnValues.filter((value) => value.length > 0);
    if (nonEmpty.length === 0) return 0;
    const textOnlyCount = nonEmpty.filter(
      (value) =>
        parseImportDate(value) === null &&
        parseImportDuration(value) === null &&
        parseImportNumericValue(value) === null,
    ).length;
    return textOnlyCount / nonEmpty.length;
  };

  return {
    id: "budget-csv",
    minHeaderMatches: 3,
    roles: [
      {
        role: "date",
        required: true,
        canonicalIndex: 0,
        standardHeaders: ["последний день отчетной недели", "дата", "date"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const dateCount = nonEmpty.filter((value) => parseImportDate(value) !== null).length;
          return dateCount / nonEmpty.length;
        },
      },
      {
        role: "task",
        required: true,
        canonicalIndex: 1,
        standardHeaders: ["задача", "task"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const uniqueRatio = new Set(nonEmpty.map(normalizeImportLookupKey)).size / nonEmpty.length;
          const personLikeRatio = nonEmpty.filter((value) => isLikelyPersonName(value)).length / nonEmpty.length;
          const roleLikeRatio =
            nonEmpty.filter((value) => knownRoleKeys.has(normalizeImportLookupKey(value))).length / nonEmpty.length;
          return Math.max(0, textScore(nonEmpty) * 0.6 + uniqueRatio * 0.45 - personLikeRatio * 0.2 - roleLikeRatio * 0.2);
        },
      },
      {
        role: "user",
        required: true,
        canonicalIndex: 2,
        standardHeaders: ["имя", "сотрудник", "пользователь", "user"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const nameLikeRatio = nonEmpty.filter((value) => isLikelyPersonName(value)).length / nonEmpty.length;
          const knownRatio =
            nonEmpty.filter((value) => knownPersonKeys.has(normalizeImportLookupKey(value))).length / nonEmpty.length;
          return Math.min(1, nameLikeRatio * 0.6 + knownRatio * 0.6);
        },
      },
      {
        role: "role",
        canonicalIndex: 3,
        standardHeaders: ["роль", "role"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const knownRatio =
            nonEmpty.filter((value) => knownRoleKeys.has(normalizeImportLookupKey(value))).length / nonEmpty.length;
          const uniqueRatio = new Set(nonEmpty.map(normalizeImportLookupKey)).size / nonEmpty.length;
          return Math.max(0, textScore(nonEmpty) * 0.4 + knownRatio * 0.6 + (1 - uniqueRatio) * 0.15);
        },
      },
      {
        role: "hours",
        required: true,
        canonicalIndex: 4,
        standardHeaders: ["часы", "время", "time", "hours"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const durationRatio =
            nonEmpty.filter((value) => parseImportDuration(value) !== null).length / nonEmpty.length;
          return durationRatio;
        },
      },
      {
        role: "rate",
        required: true,
        canonicalIndex: 5,
        standardHeaders: ["ставка", "rate"],
        sampleScore: ({ columnValues }) => numericScore(columnValues),
      },
      {
        role: "amount",
        canonicalIndex: 6,
        standardHeaders: ["сумма", "amount"],
        synonymHeaders: ["стоимость", "cost"],
        sampleScore: ({ columnValues }) => numericScore(columnValues),
      },
    ],
  };
};

const createEmptyPreview = ({
  fileName,
  rawCsvText,
  columnOverrides,
}: {
  fileName: string;
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
}): BudgetImportPreview => ({
  fileName,
  rawCsvText,
  columnOverrides,
  availableColumns: [],
  columnResolutions: [],
  columnIssues: [],
  hasBlockingColumnIssues: false,
  startDate: null,
  endDate: null,
  selectedStartDate: null,
  dateKeys: [],
  rowsCount: 0,
  totalHours: 0,
  people: [],
  entries: [],
  serviceEntries: [],
  skipped: [],
  newRoles: [],
});

export const getBudgetSkipSuggestion = (reason: string) => {
  switch (reason) {
    case "Неполная строка CSV":
      return "Заполните дату, задачу, сотрудника, часы и ставку. Роль можно оставить пустой.";
    case "Некорректная дата":
      return "Используйте формат ДД.ММ.ГГГГ или YYYY-MM-DD.";
    case "Некорректное время":
      return "Используйте формат Ч:ММ или Ч:ММ:СС, значение должно быть больше нуля.";
    case "Некорректная ставка":
      return "Укажите ставку числом, например 15 или 15.5.";
    case "Некорректная сумма":
      return "Укажите сумму числом, например 150 или 150.5.";
    default:
      return "Проверьте заполнение строки и формат данных.";
  }
};

export const buildBudgetImportPreview = ({
  csvText,
  fileName,
  resources,
  roles,
  serviceRoleKeys,
  columnOverrides = {},
}: BuildBudgetImportPreviewParams): BudgetImportPreview => {
  const rows = parseCsvText(csvText);
  if (rows.length === 0) {
    return createEmptyPreview({
      fileName,
      rawCsvText: csvText,
      columnOverrides,
    });
  }

  const profile = createBudgetImportProfile({
    resources,
    roles,
    serviceRoleKeys,
  });
  const resolution = resolveImportColumns({
    rows,
    profile,
    overrides: columnOverrides,
  });
  const columnResolutions = profile.roles
    .map((config) => resolution.columns[config.role])
    .filter((item): item is ColumnResolution => Boolean(item));

  const preview = createEmptyPreview({
    fileName,
    rawCsvText: csvText,
    columnOverrides,
  });
  preview.availableColumns = resolution.availableColumns;
  preview.columnResolutions = columnResolutions;
  preview.columnIssues = resolution.issues;
  preview.hasBlockingColumnIssues = hasBlockingColumnIssues(resolution.issues);

  const dateIndex = resolution.resolvedColumnMap.date;
  const taskIndex = resolution.resolvedColumnMap.task;
  const userIndex = resolution.resolvedColumnMap.user;
  const roleIndex = resolution.resolvedColumnMap.role;
  const hoursIndex = resolution.resolvedColumnMap.hours;
  const rateIndex = resolution.resolvedColumnMap.rate;
  const amountIndex = resolution.resolvedColumnMap.amount;

  if (
    dateIndex === undefined ||
    taskIndex === undefined ||
    userIndex === undefined ||
    hoursIndex === undefined ||
    rateIndex === undefined
  ) {
    return preview;
  }

  const skipped: BudgetImportSkip[] = [];
  const entriesMap = new Map<string, BudgetImportEntry>();
  const serviceEntries: BudgetImportServiceEntry[] = [];
  const peopleMap = new Map<
    string,
    {
      id: string;
      sourceName: string;
      firstName: string;
      lastName: string;
      roleNames: Set<string>;
      rateValues: Set<number>;
    }
  >();
  const roleNames = new Set<string>();
  const dateKeys = new Set<string>();
  let minDate: Date | null = null;
  let maxDate: Date | null = null;
  let totalHours = 0;
  let rowsCount = 0;

  const serviceRoleKeySet = new Set(serviceRoleKeys.map((key) => normalizeImportLookupKey(key)));
  const serviceNameKeys = new Set<string>();
  resolution.dataRows.forEach((row) => {
    const roleName = roleIndex !== undefined ? normalizeImportText(row[roleIndex] || "") : "";
    const roleKey = normalizeImportLookupKey(roleName);
    if (roleKey && serviceRoleKeySet.has(roleKey)) {
      const personName = normalizeImportText(row[userIndex] || "");
      const personKey = normalizeImportLookupKey(personName);
      if (personKey) serviceNameKeys.add(personKey);
    }
  });

  const createdAt = Date.now();
  resolution.dataRows.forEach((row, index) => {
    const rowNumber = resolution.hasHeader ? index + 2 : index + 1;
    const dateRaw = normalizeImportText(row[dateIndex] || "");
    const taskName = normalizeImportText(row[taskIndex] || "");
    const personName = normalizeImportText(row[userIndex] || "");
    const roleName = roleIndex !== undefined ? normalizeImportText(row[roleIndex] || "") : "";
    const hoursRaw = normalizeImportText(row[hoursIndex] || "");
    const rateRaw = normalizeImportText(row[rateIndex] || "");
    const amountRaw = amountIndex !== undefined ? normalizeImportText(row[amountIndex] || "") : "";
    const serviceAmountRaw = amountRaw || rateRaw;
    const roleKey = normalizeImportLookupKey(roleName);
    const personKeyCandidate = normalizeImportLookupKey(personName);
    const isServiceRowByRole = roleKey ? serviceRoleKeySet.has(roleKey) : false;
    const roleEmpty = !roleName;
    const hoursEmpty = !hoursRaw;
    const serviceAmountPresent = Boolean(serviceAmountRaw);
    const isServiceNameCandidate = personKeyCandidate ? serviceNameKeys.has(personKeyCandidate) : false;
    const isServiceRowByName = roleEmpty && hoursEmpty && serviceAmountPresent && isServiceNameCandidate;
    const isServiceRow = isServiceRowByRole || isServiceRowByName;

    if (isServiceRow) {
      if (!dateRaw || !personName || !serviceAmountRaw) {
        skipped.push({
          row: rowNumber,
          taskName: taskName || "—",
          personName: personName || "—",
          date: dateRaw || "—",
          hours: hoursRaw || "—",
          reason: "Неполная строка CSV",
        });
        return;
      }

      const date = parseImportDate(dateRaw);
      if (!date) {
        skipped.push({
          row: rowNumber,
          taskName,
          personName,
          date: dateRaw,
          hours: hoursRaw || "—",
          reason: "Некорректная дата",
        });
        return;
      }

      const amount = parseImportNumericValue(serviceAmountRaw);
      if (amount === null) {
        skipped.push({
          row: rowNumber,
          taskName,
          personName,
          date: dateRaw,
          hours: hoursRaw || "—",
          reason: "Некорректная сумма",
        });
        return;
      }

      const dateKey = formatDateKey(date);
      dateKeys.add(dateKey);
      if (!minDate || date < minDate) minDate = new Date(date);
      if (!maxDate || date > maxDate) maxDate = new Date(date);
      serviceEntries.push({
        id: `service-import-${normalizeImportLookupKey(personName)}-${createdAt}-${rowNumber}`,
        name: personName,
        date,
        amount,
      });
      return;
    }

    if (!dateRaw || !taskName || !personName || !hoursRaw || !rateRaw) {
      skipped.push({
        row: rowNumber,
        taskName: taskName || "—",
        personName: personName || "—",
        date: dateRaw || "—",
        hours: hoursRaw || "—",
        reason: "Неполная строка CSV",
      });
      return;
    }

    const date = parseImportDate(dateRaw);
    if (!date) {
      skipped.push({
        row: rowNumber,
        taskName,
        personName,
        date: dateRaw,
        hours: hoursRaw,
        reason: "Некорректная дата",
      });
      return;
    }

    const hours = parseImportDuration(hoursRaw);
    if (!hours) {
      skipped.push({
        row: rowNumber,
        taskName,
        personName,
        date: dateRaw,
        hours: hoursRaw,
        reason: "Некорректное время",
      });
      return;
    }

    const rate = parseImportNumericValue(rateRaw);
    if (rate === null) {
      skipped.push({
        row: rowNumber,
        taskName,
        personName,
        date: dateRaw,
        hours: hoursRaw,
        reason: "Некорректная ставка",
      });
      return;
    }

    rowsCount += 1;
    totalHours += hours;
    const dateKey = formatDateKey(date);
    dateKeys.add(dateKey);
    if (!minDate || date < minDate) minDate = new Date(date);
    if (!maxDate || date > maxDate) maxDate = new Date(date);

    const personKey = normalizeImportLookupKey(personName);
    let person = peopleMap.get(personKey);
    if (!person) {
      const parts = normalizeImportText(personName).split(" ").filter(Boolean);
      person = {
        id: `budget-person-${personKey}`,
        sourceName: personName,
        firstName: parts[0] || personName,
        lastName: parts.slice(1).join(" "),
        roleNames: new Set<string>(),
        rateValues: new Set<number>(),
      };
      peopleMap.set(personKey, person);
    }
    if (roleName) {
      person.roleNames.add(roleName);
      roleNames.add(roleName);
    }
    person.rateValues.add(rate);

    const entryKey = `${normalizeImportLookupKey(taskName)}|${person.id}`;
    const entry = entriesMap.get(entryKey) || {
      key: entryKey,
      taskName,
      personId: person.id,
      dateHours: {},
      totalHours: 0,
    };
    const nextHours = roundHoursValue((entry.dateHours[dateKey] || 0) + hours, 4);
    entry.dateHours[dateKey] = nextHours;
    entry.totalHours = roundHoursValue(entry.totalHours + hours, 4);
    entriesMap.set(entryKey, entry);
  });

  const roleByName = new Map<string, Role>();
  roles.forEach((role) => {
    roleByName.set(normalizeImportLookupKey(role.name), role);
  });
  const newRoles: Role[] = [];
  let newRoleIndex = 0;
  roleNames.forEach((roleName) => {
    const key = normalizeImportLookupKey(roleName);
    if (!key || roleByName.has(key)) return;
    const newRole: Role = {
      id: `role-budget-${createdAt}-${newRoleIndex}`,
      name: roleName,
      color: "#E5E7EB",
    };
    newRoleIndex += 1;
    roleByName.set(key, newRole);
    newRoles.push(newRole);
  });

  const people: BudgetImportPerson[] = [];
  const resourceNameTokensCache = new Map<string, string[]>();
  const getResourceTokens = (resource: Resource) => {
    const cached = resourceNameTokensCache.get(resource.id);
    if (cached) return cached;
    const tokens = normalizeImportLookupKey(`${resource.firstName} ${resource.lastName}`)
      .split(" ")
      .filter(Boolean);
    resourceNameTokensCache.set(resource.id, tokens);
    return tokens;
  };

  peopleMap.forEach((person) => {
    const roleNameList = Array.from(person.roleNames).filter(Boolean);
    const rateValues = Array.from(person.rateValues);
    const conflicts: string[] = [];
    const roleName = roleNameList[0] || "";
    if (roleNameList.length > 1) conflicts.push("Несколько ролей");
    const hourlyRate = rateValues[0] ?? 0;
    if (rateValues.length > 1) conflicts.push("Несколько ставок");
    const roleId = roleName ? roleByName.get(normalizeImportLookupKey(roleName))?.id ?? null : null;

    const normalizedSource = normalizeImportLookupKey(person.sourceName);
    const sourceTokens = normalizedSource.split(" ").filter(Boolean);
    const exactMatches: Resource[] = [];
    const similarMatches: { resource: Resource; score: number }[] = [];
    resources.forEach((resource) => {
      const fullNameKey = normalizeImportLookupKey(`${resource.firstName} ${resource.lastName}`);
      const nicknameKey = resource.nickname ? normalizeImportLookupKey(resource.nickname) : "";
      if (normalizedSource && (normalizedSource === fullNameKey || (nicknameKey && normalizedSource === nicknameKey))) {
        exactMatches.push(resource);
        return;
      }
      const tokens = getResourceTokens(resource);
      const score = sourceTokens.filter((token) => tokens.includes(token)).length;
      if (score > 0) {
        similarMatches.push({ resource, score });
      }
    });
    similarMatches.sort((left, right) => right.score - left.score || left.resource.firstName.localeCompare(right.resource.firstName, "ru"));

    const matchCandidates: BudgetImportMatchCandidate[] = [];
    const seen = new Set<string>();
    exactMatches.forEach((resource) => {
      if (seen.has(resource.id)) return;
      seen.add(resource.id);
      matchCandidates.push({
        id: resource.id,
        label: `${resource.firstName} ${resource.lastName}`.trim(),
        kind: "exact",
      });
    });
    similarMatches.slice(0, 5).forEach(({ resource }) => {
      if (seen.has(resource.id)) return;
      seen.add(resource.id);
      matchCandidates.push({
        id: resource.id,
        label: `${resource.firstName} ${resource.lastName}`.trim(),
        kind: "similar",
      });
    });

    people.push({
      id: person.id,
      sourceName: person.sourceName,
      firstName: person.firstName,
      lastName: person.lastName,
      roleName,
      roleId,
      hourlyRate,
      matchedResourceId: exactMatches[0]?.id ?? (similarMatches.length === 1 ? similarMatches[0].resource.id : null),
      matchCandidates,
      conflicts,
    });
  });

  people.sort((left, right) => left.sourceName.localeCompare(right.sourceName, "ru"));

  return {
    ...preview,
    startDate: minDate ? new Date(minDate) : null,
    endDate: maxDate ? new Date(maxDate) : null,
    selectedStartDate: minDate ? new Date(minDate) : null,
    dateKeys: Array.from(dateKeys).sort(),
    rowsCount,
    totalHours: roundHoursValue(totalHours, 4),
    people,
    entries: Array.from(entriesMap.values()),
    serviceEntries,
    skipped,
    newRoles,
  };
};

const buildTechTaskGroupNameMap = (csvText: string) => {
  const rows = parseCsvText(csvText);
  if (rows.length === 0) return null;

  const profile: ImportSchemaProfile = {
    id: "budget-tech-group-map",
    minHeaderMatches: 1,
    roles: [
      {
        role: "task",
        required: true,
        canonicalIndex: 0,
        standardHeaders: ["задача", "task"],
      },
      {
        role: "group",
        required: true,
        canonicalIndex: 1,
        standardHeaders: ["группа", "group"],
      },
    ],
  };
  const resolution = resolveImportColumns({ rows, profile });
  const taskIndex = resolution.resolvedColumnMap.task;
  const groupIndex = resolution.resolvedColumnMap.group;
  if (taskIndex === undefined || groupIndex === undefined) return null;

  const map = new Map<string, string>();
  resolution.dataRows.forEach((row) => {
    const taskName = normalizeImportText(row[taskIndex] || "");
    const groupName = normalizeImportText(row[groupIndex] || "");
    const key = normalizeImportLookupKey(taskName);
    if (!key || !groupName) return;
    map.set(key, groupName);
  });
  return map;
};

const parseGroupNumberParts = (value: string) => {
  const match = value.match(/^(\d+(?:[.,]\d+)*)/);
  if (!match) return null;
  const parts = match[1]
    .replace(/,/g, ".")
    .split(".")
    .map((part) => Number(part))
    .filter((part) => !Number.isNaN(part));
  return parts.length > 0 ? parts : null;
};

const compareNumberParts = (left: number[] | null, right: number[] | null) => {
  if (left && right) {
    const maxLength = Math.max(left.length, right.length);
    for (let index = 0; index < maxLength; index += 1) {
      const leftPart = left[index] ?? -1;
      const rightPart = right[index] ?? -1;
      if (leftPart !== rightPart) return leftPart - rightPart;
    }
    return 0;
  }
  if (left) return -1;
  if (right) return 1;
  return 0;
};

const getGroupSortMeta = (group: Group) => {
  const normalizedName = normalizeImportText(group.name);
  const lowerName = normalizedName.toLowerCase();
  if (lowerName.startsWith("курс ")) {
    return {
      kind: 0,
      numberParts: parseGroupNumberParts(normalizedName.slice("курс ".length).trim()),
      name: normalizedName,
    };
  }
  if (lowerName.startsWith("та курс ")) {
    return {
      kind: 1,
      numberParts: parseGroupNumberParts(normalizedName.slice("та курс ".length).trim()),
      name: normalizedName,
    };
  }
  return {
    kind: 2,
    numberParts: null,
    name: normalizedName,
  };
};

export const buildBudgetImportResult = ({
  preview,
  resources,
  roles,
  techWorksCsv,
  getMappedGroupName,
  hoursPerDay,
  budgetImportGroupName,
  buildTaskScheduleFromDates,
  mergeManualWorkingDatesFromDateKeys,
}: BuildBudgetImportResultParams): BudgetImportResult => {
  const techTaskGroupNameByTaskKey = techWorksCsv ? buildTechTaskGroupNameMap(techWorksCsv) : null;
  const createdAt = Date.now();
  const groupsNext: Group[] = [];
  const groupByKey = new Map<string, Group>();
  let nextGroupOrder = 0;
  let createdGroupIndex = 0;

  const ensureGroupByName = (name: string) => {
    const key = normalizeImportLookupKey(name);
    const existing = groupByKey.get(key);
    if (existing) return existing;
    const created: Group = {
      id: `group-budget-${createdAt}-${createdGroupIndex}`,
      name,
      color: "#111827",
      isCollapsed: true,
      order: nextGroupOrder,
    };
    createdGroupIndex += 1;
    nextGroupOrder += 1;
    groupByKey.set(key, created);
    groupsNext.push(created);
    return created;
  };

  const rolesNext = [...roles, ...preview.newRoles];
  const roleById = new Map(rolesNext.map((role) => [role.id, role]));
  const resourceByIdLocal = new Map(resources.map((resource) => [resource.id, resource]));
  const resourceIdByPerson = new Map<string, string>();
  const resourcesNextMap = new Map<string, Resource>();

  preview.people.forEach((person, index) => {
    const matched = person.matchedResourceId ? resourceByIdLocal.get(person.matchedResourceId) || null : null;
    const role = person.roleId ? roleById.get(person.roleId) || null : null;
    const resourceId = matched ? matched.id : `res-budget-${createdAt}-${index}`;
    if (!resourcesNextMap.has(resourceId)) {
      resourcesNextMap.set(resourceId, {
        id: resourceId,
        firstName: matched?.firstName ?? person.firstName,
        lastName: matched?.lastName ?? person.lastName,
        nickname: matched?.nickname ?? person.sourceName,
        roleId: person.roleId,
        color: matched?.color ?? role?.color ?? "#E5E7EB",
        maxUnits: matched?.maxUnits ?? hoursPerDay * 5,
        hourlyRate: person.hourlyRate,
        isActive: true,
      });
    }
    resourceIdByPerson.set(person.id, resourceId);
  });

  const resourcesNext = Array.from(resourcesNextMap.values());
  const effectiveDate = preview.selectedStartDate ?? preview.startDate ?? new Date();
  const resourceRatesNext: ResourceRateEntry[] = resourcesNext.map((resource, index) => ({
    id: `rate-budget-${createdAt}-${index}`,
    resourceId: resource.id,
    effectiveDate: new Date(effectiveDate),
    hourlyRate: resource.hourlyRate ?? 0,
  }));
  const resourceLoadsNext: ResourceLoadEntry[] = resourcesNext.map((resource, index) => ({
    id: `load-budget-${createdAt}-${index}`,
    resourceId: resource.id,
    effectiveDate: new Date(effectiveDate),
    maxUnits: resource.maxUnits ?? hoursPerDay * 5,
  }));
  const resourcePaymentsNext: ResourcePayment[] = [];
  const resourceCalendarsNext: ResourceCalendar[] = resourcesNext.map((resource) => ({
    resourceId: resource.id,
    workingDays: [1, 2, 3, 4, 5],
    workingHoursPerDay: hoursPerDay,
    exceptions: [],
  }));
  const serviceExpensesNext: ServiceExpense[] = preview.serviceEntries.map((entry, index) => ({
    id: `service-budget-${createdAt}-${index}`,
    name: entry.name,
    date: new Date(entry.date),
    amount: entry.amount,
    kind: "actual",
    note: "",
  }));

  const tasksNext: Task[] = [];
  const assignmentsNext: TaskAssignment[] = [];
  const orderByGroupId = new Map<string, number>();
  const getNextGroupOrder = (groupId: string) => {
    const current = orderByGroupId.get(groupId) ?? 0;
    orderByGroupId.set(groupId, current + 1);
    return current;
  };

  preview.entries
    .slice()
    .sort((left, right) => left.taskName.localeCompare(right.taskName, "ru"))
    .forEach((entry, index) => {
      const resourceId = resourceIdByPerson.get(entry.personId);
      if (!resourceId) return;
      const dateKeyList = Object.keys(entry.dateHours).sort();
      if (dateKeyList.length === 0) return;

      const schedule = buildTaskScheduleFromDates(dateKeyList, { respectWorkingDays: false });
      const manualWorkingDates = mergeManualWorkingDatesFromDateKeys(undefined, dateKeyList);
      const mappedGroupName =
        techTaskGroupNameByTaskKey?.get(normalizeImportLookupKey(entry.taskName)) ??
        getMappedGroupName(entry.taskName);
      const targetGroup = ensureGroupByName(mappedGroupName ?? budgetImportGroupName);
      const taskId = `task-budget-${createdAt}-${index}`;

      tasksNext.push({
        id: taskId,
        name: entry.taskName,
        startDate: schedule.startDate,
        duration: schedule.duration,
        dependencies: [],
        status: "todo",
        groupId: targetGroup.id,
        parentId: null,
        isParent: false,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: getNextGroupOrder(targetGroup.id),
        taskTypeId: null,
        workUnits: undefined,
        work: entry.totalHours > 0 ? roundHoursValue(entry.totalHours, 4) : undefined,
        assignedResources: [resourceId],
        constraintType: "ASAP",
        constraintDate: new Date(schedule.startDate),
        progress: 0,
        actualStart: schedule.actualStart,
        actualFinish: schedule.actualFinish,
        breakDates: schedule.breakDates,
        manualWorkingDates,
      });

      const actualDaily = { ...entry.dateHours };
      assignmentsNext.push({
        taskId,
        resourceId,
        units: 100,
        actualHours: roundHoursValue(
          Object.values(actualDaily).reduce((sum, value) => sum + value, 0),
          4,
        ),
        actualDaily,
      });
    });

  const groupsFinal = [...groupsNext]
    .sort((left, right) => {
      const leftMeta = getGroupSortMeta(left);
      const rightMeta = getGroupSortMeta(right);
      if (leftMeta.kind !== rightMeta.kind) return leftMeta.kind - rightMeta.kind;
      if (leftMeta.kind < 2) {
        const numberCompare = compareNumberParts(leftMeta.numberParts, rightMeta.numberParts);
        if (numberCompare !== 0) return numberCompare;
      }
      return leftMeta.name.localeCompare(rightMeta.name, "ru");
    })
    .map((group, index) => ({ ...group, order: index }));

  return {
    groupsNext: groupsFinal,
    tasksNext,
    assignmentsNext,
    resourcesNext,
    resourceRatesNext,
    resourceLoadsNext,
    resourcePaymentsNext,
    serviceExpensesNext,
    resourceCalendarsNext,
    rolesNext,
  };
};
