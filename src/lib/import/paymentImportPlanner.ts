import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourcePayment,
  ResourceRateEntry,
  Role,
} from "@/lib/types";
import {
  hasBlockingColumnIssues,
  normalizeImportHeaderCell,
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

export type PaymentImportMode = "append" | "replace";

export type PaymentImportRateAction = "update-rate" | "skip-payment";

export type PaymentImportRoleAction = "update-role" | "ignore-role";

export type PaymentImportMatchCandidate = {
  id: string;
  label: string;
  kind: "exact" | "similar";
};

export type PaymentImportProjectOption = {
  key: string;
  projectCode: string;
  projectCodes: string[];
  projectName: string;
  isCurrentProjectNameMatch: boolean;
  rowsCount: number;
  totalAmount: number;
  periodLabels: string[];
};

export type PaymentImportEmployeeSummary = {
  id: string;
  personId: string;
  sourceName: string;
  roleName: string;
  csvRate: number | null;
  hours: number | null;
  totalAmount: number;
  rowCount: number;
};

export type PaymentImportPerson = {
  id: string;
  sourceName: string;
  firstName: string;
  lastName: string;
  roleName: string;
  roleId: string | null;
  roleDecision: PaymentImportRoleDecision | null;
  matchedResourceId: string | null;
  createResource: boolean;
  matchCandidates: PaymentImportMatchCandidate[];
  rowCount: number;
  totalAmount: number;
  conflicts: string[];
};

export type PaymentImportRoleDecision = {
  resourceId: string;
  currentRoleId: string | null;
  currentRoleName: string;
  csvRoleId: string | null;
  csvRoleName: string;
  action: PaymentImportRoleAction;
};

export type PaymentImportRateDecision = {
  currentRate: number;
  csvRate: number;
  effectiveDate: Date;
  action: PaymentImportRateAction;
};

export type PaymentImportEntry = {
  importId: string;
  rowNumber: number;
  rowNumbers: number[];
  personId: string;
  sourceName: string;
  roleName: string;
  projectKey: string;
  projectCode: string;
  projectCodes: string[];
  projectName: string;
  periodLabel: string;
  periodStartDate: Date;
  paymentDate: Date;
  amount: number;
  hours: number | null;
  csvRate: number | null;
  rateDecision: PaymentImportRateDecision | null;
};

export type PaymentImportSkip = {
  row: number;
  personName: string;
  projectCode: string;
  projectName: string;
  period: string;
  amount: string;
  reason: string;
};

export type PaymentImportPreview = {
  fileName: string;
  sourceHash?: string | null;
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
  availableColumns: ImportColumnOption[];
  columnResolutions: ColumnResolution[];
  columnIssues: ColumnResolutionIssue[];
  hasBlockingColumnIssues: boolean;
  rowsTotal: number;
  rowsSelected: number;
  totalAmount: number;
  totalHours: number | null;
  selectedProjectKeys: string[];
  projectOptions: PaymentImportProjectOption[];
  newRoles: Role[];
  people: PaymentImportPerson[];
  entries: PaymentImportEntry[];
  employeeSummaries: PaymentImportEmployeeSummary[];
  rowsImportable: number;
  roleDecisionCount: number;
  rateDecisionCount: number;
  skippedByRateCount: number;
  skipped: PaymentImportSkip[];
  hasBlockingPeople: boolean;
};

export type PaymentImportResult = {
  resourcePaymentsNext: ResourcePayment[];
  rolesNext: Role[];
  resourcesNext: Resource[];
  resourceRatesNext: ResourceRateEntry[];
  resourceLoadsNext: ResourceLoadEntry[];
  resourceCalendarsNext: ResourceCalendar[];
  importedCount: number;
  replacedCount: number;
  createdRoleCount: number;
  createdResourceCount: number;
  roleUpdateCount: number;
  rateUpdateCount: number;
  skippedRateConflictCount: number;
};

export type PaymentImportEffectSelection = {
  payments: boolean;
  rates: boolean;
  masterData: boolean;
};

export type PaymentImportEffectManifestRow = {
  effect: "PaymentFact" | "RateFact" | "MasterData";
  beforeHash: string;
  afterHash: string;
  changed: boolean;
};

const hashEffectValue = (value: unknown) => {
  const input = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a32:${(hash >>> 0).toString(16).padStart(8, "0")}`;
};

const sortEffectRows = <T,>(rows: T[], getKey: (row: T) => string) =>
  [...rows].sort((left, right) => getKey(left).localeCompare(getKey(right)));

export const buildPaymentImportEffectManifest = ({
  result,
  resourcePayments,
  resourceRates,
  roles,
  resources,
  resourceLoads,
  resourceCalendars,
}: {
  result: PaymentImportResult;
  resourcePayments: ResourcePayment[];
  resourceRates: ResourceRateEntry[];
  roles: Role[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
}): PaymentImportEffectManifestRow[] => {
  const paymentBefore = hashEffectValue(sortEffectRows(resourcePayments, row => row.id));
  const paymentAfter = hashEffectValue(sortEffectRows(result.resourcePaymentsNext, row => row.id));
  const rateBefore = hashEffectValue(sortEffectRows(resourceRates, row => row.id));
  const rateAfter = hashEffectValue(sortEffectRows(result.resourceRatesNext, row => row.id));
  const masterBefore = hashEffectValue({
    roles: sortEffectRows(roles, row => row.id),
    resources: sortEffectRows(resources, row => row.id),
    loads: sortEffectRows(resourceLoads, row => row.id),
    calendars: sortEffectRows(resourceCalendars, row => row.resourceId),
  });
  const masterAfter = hashEffectValue({
    roles: sortEffectRows(result.rolesNext, row => row.id),
    resources: sortEffectRows(result.resourcesNext, row => row.id),
    loads: sortEffectRows(result.resourceLoadsNext, row => row.id),
    calendars: sortEffectRows(result.resourceCalendarsNext, row => row.resourceId),
  });
  return [
    { effect: "PaymentFact", beforeHash: paymentBefore, afterHash: paymentAfter, changed: paymentBefore !== paymentAfter },
    { effect: "RateFact", beforeHash: rateBefore, afterHash: rateAfter, changed: rateBefore !== rateAfter },
    { effect: "MasterData", beforeHash: masterBefore, afterHash: masterAfter, changed: masterBefore !== masterAfter },
  ];
};

export type PaymentImportPersonOverride = {
  matchedResourceId?: string | null;
  createResource?: boolean;
  roleId?: string | null;
};

type BuildPaymentImportPreviewParams = {
  csvText: string;
  fileName: string;
  resources: Resource[];
  roles?: Role[];
  resourceRates?: ResourceRateEntry[];
  currentProjectName?: string;
  columnOverrides?: ImportColumnOverrides;
  selectedProjectKeys?: string[];
  personOverrides?: Record<string, PaymentImportPersonOverride | string | null>;
  roleActionOverrides?: Record<string, PaymentImportRoleAction>;
  rateActionOverrides?: Record<string, PaymentImportRateAction>;
};

type BuildPaymentImportResultParams = {
  preview: PaymentImportPreview;
  existingPayments: ResourcePayment[];
  mode: PaymentImportMode;
  resources?: Resource[];
  roles?: Role[];
  resourceRates?: ResourceRateEntry[];
  resourceLoads?: ResourceLoadEntry[];
  resourceCalendars?: ResourceCalendar[];
  hoursPerDay?: number;
  effects?: PaymentImportEffectSelection;
};

type PaymentImportNoteMeta = {
  v: 1;
  kind: "payment_csv_import";
  personKey: string;
  projectCode: string;
  projectName: string;
  periodLabel: string;
  fileName: string;
};

const IMPORT_NOTE_PREFIX = "payment_csv_import::";

const roundMoney = (value: number, precision = 2) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const isWholeNumberCell = (value: string) => /^\d+$/.test(normalizeImportText(value));

const isDurationCell = (value: string) => /^\d{1,4}:\d{1,2}(?::\d{1,2})?$/.test(normalizeImportText(value));

const findHeaderIndex = (header: string[], predicate: (value: string) => boolean) =>
  header.findIndex((value) => predicate(value));

const repairPaymentDecimalRateRows = (rows: string[][]) => {
  if (rows.length < 2) return rows;

  const header = rows[0]!.map(normalizeImportHeaderCell);
  const rateIndex = findHeaderIndex(
    header,
    (value) => value === "ставка в час" || (value.includes("ставка") && value.includes("час")),
  );
  const timeIndex = findHeaderIndex(header, (value) => value === "время");
  const amountIndex = findHeaderIndex(
    header,
    (value) =>
      value === "сумма в дол" ||
      value === "сумма оплаты" ||
      (value.includes("сумма") && (value.includes("дол") || value.includes("оплат"))),
  );

  if (rateIndex < 0 || timeIndex < 0 || amountIndex < 0 || timeIndex <= rateIndex || amountIndex <= rateIndex) {
    return rows;
  }

  return rows.map((row, index) => {
    if (index === 0 || row.length !== header.length + 1) return row;

    const rateWhole = normalizeImportText(row[rateIndex] || "");
    const rateFraction = normalizeImportText(row[rateIndex + 1] || "");
    const shiftedTime = row[timeIndex + 1] || "";
    const shiftedAmount = row[amountIndex + 1] || "";

    if (
      !isWholeNumberCell(rateWhole) ||
      !isWholeNumberCell(rateFraction) ||
      !isDurationCell(shiftedTime) ||
      parseImportNumericValue(shiftedAmount) === null
    ) {
      return row;
    }

    const repaired = [...row];
    repaired[rateIndex] = `${rateWhole},${rateFraction}`;
    repaired.splice(rateIndex + 1, 1);
    return repaired;
  });
};

const createEmptyPreview = ({
  fileName,
  rawCsvText,
  columnOverrides,
}: {
  fileName: string;
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
}): PaymentImportPreview => ({
  fileName,
  rawCsvText,
  columnOverrides,
  availableColumns: [],
  columnResolutions: [],
  columnIssues: [],
  hasBlockingColumnIssues: false,
  rowsTotal: 0,
  rowsSelected: 0,
  totalAmount: 0,
  totalHours: null,
  selectedProjectKeys: [],
  projectOptions: [],
  newRoles: [],
  people: [],
  entries: [],
  employeeSummaries: [],
  rowsImportable: 0,
  roleDecisionCount: 0,
  rateDecisionCount: 0,
  skippedByRateCount: 0,
  skipped: [],
  hasBlockingPeople: false,
});

const buildPersonId = (sourceName: string) => `payment-person-${normalizeImportLookupKey(sourceName)}`;

const buildProjectKey = (_projectCode: string, projectName: string) => normalizeImportLookupKey(projectName);

const buildStableImportId = (params: {
  sourceName: string;
  projectCode: string;
  projectName: string;
  periodLabel: string;
}) => {
  const raw = [
    normalizeImportLookupKey(params.sourceName),
    normalizeImportLookupKey(params.projectName),
    normalizeImportLookupKey(params.periodLabel),
  ].join("|");
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index += 1) {
    hash ^= raw.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `payment-import-${(hash >>> 0).toString(36)}`;
};

const parsePeriodDateRange = (value: string) => {
  const normalized = normalizeImportText(value);
  if (!normalized) return null;
  const rangeMatch = normalized.match(
    /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\s*[-–—]\s*(\d{1,2})[./](\d{1,2})[./](\d{2,4})/,
  );
  if (rangeMatch) {
    const [, startDay, startMonth, rawStartYear, endDay, endMonth, rawEndYear] = rangeMatch;
    const endYear = Number(rawEndYear.length === 2 ? `20${rawEndYear}` : rawEndYear);
    const startYearRaw = rawStartYear || rawEndYear;
    const startYear = Number(startYearRaw.length === 2 ? `20${startYearRaw}` : startYearRaw);
    const startDate = parseImportDate(`${startDay}.${startMonth}.${startYear}`);
    const endDate = parseImportDate(`${endDay}.${endMonth}.${endYear}`);
    if (startDate && endDate) return { startDate, endDate };
  }
  const matches = normalized.match(/(\d{1,2}[./]\d{1,2}[./]\d{2,4})/g);
  if (!matches || matches.length === 0) return null;
  const endDate = parseImportDate(matches[matches.length - 1]);
  return endDate ? { startDate: new Date(endDate), endDate } : null;
};

const splitPersonName = (sourceName: string) => {
  const parts = normalizeImportText(sourceName).split(" ").filter(Boolean);
  return {
    firstName: parts[0] || sourceName,
    lastName: parts.slice(1).join(" "),
  };
};

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const getEffectiveRateForDate = (
  resourceId: string,
  date: Date,
  resources: Resource[],
  resourceRates: ResourceRateEntry[],
) => {
  const targetTime = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const rateEntry = resourceRates
    .filter((entry) => entry.resourceId === resourceId)
    .filter((entry) => new Date(entry.effectiveDate).getTime() <= targetTime)
    .sort((left, right) => new Date(right.effectiveDate).getTime() - new Date(left.effectiveDate).getTime())[0];
  if (rateEntry) return rateEntry.hourlyRate;
  return resources.find((resource) => resource.id === resourceId)?.hourlyRate ?? 0;
};

const normalizePersonOverride = (
  value: PaymentImportPersonOverride | string | null | undefined,
): PaymentImportPersonOverride => {
  if (value === undefined) return {};
  if (typeof value === "string" || value === null) return { matchedResourceId: value };
  return value;
};

const buildPaymentImportProfile = (): ImportSchemaProfile => ({
  id: "payment-csv",
  minHeaderMatches: 4,
  roles: [
    {
      role: "user",
      required: true,
      canonicalIndex: 0,
      standardHeaders: ["фио сотрудника", "сотрудник", "фио", "employee", "user"],
    },
    {
      role: "role",
      canonicalIndex: 1,
      standardHeaders: ["должность", "роль", "role"],
    },
    {
      role: "projectCode",
      canonicalIndex: 2,
      standardHeaders: ["код проекта", "project code", "projectcode"],
      synonymHeaders: ["код", "project"],
    },
    {
      role: "period",
      required: true,
      canonicalIndex: 3,
      standardHeaders: ["период", "period"],
    },
    {
      role: "projectName",
      required: true,
      canonicalIndex: 4,
      standardHeaders: ["название проекта", "проект", "project name"],
    },
    {
      role: "amount",
      required: true,
      canonicalIndex: 7,
      standardHeaders: ["сумма оплаты", "сумма в дол", "payment amount", "paid amount"],
      synonymHeaders: ["оплата", "sum payment", "сумма"],
      sampleScore: ({ columnValues }) => {
        const nonEmpty = columnValues.filter((value) => value.trim().length > 0);
        if (nonEmpty.length === 0) return 0;
        const numericCount = nonEmpty.filter((value) => parseImportNumericValue(value) !== null).length;
        return numericCount / nonEmpty.length;
      },
    },
    {
      role: "rate",
      canonicalIndex: 5,
      standardHeaders: ["ставка в час", "ставка", "hourly rate", "rate"],
    },
    {
      role: "time",
      canonicalIndex: 6,
      standardHeaders: ["время", "time", "duration"],
    },
  ],
});

const getResourceTokens = (resource: Resource) =>
  normalizeImportLookupKey(`${resource.firstName} ${resource.lastName}`)
    .split(" ")
    .filter(Boolean);

const buildMatchCandidates = (sourceName: string, resources: Resource[]): PaymentImportMatchCandidate[] => {
  const normalizedSource = normalizeImportLookupKey(sourceName);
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
    const score = sourceTokens.filter((token) => getResourceTokens(resource).includes(token)).length;
    if (score > 0) {
      similarMatches.push({ resource, score });
    }
  });

  similarMatches.sort(
    (left, right) =>
      right.score - left.score ||
      `${left.resource.firstName} ${left.resource.lastName}`.localeCompare(
        `${right.resource.firstName} ${right.resource.lastName}`,
        "ru",
      ),
  );

  const result: PaymentImportMatchCandidate[] = [];
  const seen = new Set<string>();

  exactMatches.forEach((resource) => {
    if (seen.has(resource.id)) return;
    seen.add(resource.id);
    result.push({
      id: resource.id,
      label: `${resource.firstName} ${resource.lastName}`.trim(),
      kind: "exact",
    });
  });

  similarMatches.slice(0, 5).forEach(({ resource }) => {
    if (seen.has(resource.id)) return;
    seen.add(resource.id);
    result.push({
      id: resource.id,
      label: `${resource.firstName} ${resource.lastName}`.trim(),
      kind: "similar",
    });
  });

  return result;
};

const buildImportNote = (meta: PaymentImportNoteMeta) => `${IMPORT_NOTE_PREFIX}${JSON.stringify(meta)}`;

export const parsePaymentImportNote = (note?: string | null): PaymentImportNoteMeta | null => {
  if (!note || !note.startsWith(IMPORT_NOTE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(note.slice(IMPORT_NOTE_PREFIX.length)) as PaymentImportNoteMeta;
    if (parsed?.kind !== "payment_csv_import" || parsed.v !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
};

const matchesImportScope = (
  payment: ResourcePayment,
  selectedProjectKeys: Set<string>,
  selectedPeriods: Set<string>,
) => {
  const meta = parsePaymentImportNote(payment.note);
  if (!meta) return false;
  const projectKey = buildProjectKey(meta.projectCode, meta.projectName);
  return selectedProjectKeys.has(projectKey) && selectedPeriods.has(meta.periodLabel);
};

export const getPaymentImportSkipSuggestion = (reason: string) => {
  switch (reason) {
    case "Неполная строка CSV":
      return "Заполните сотрудника, название проекта, период и сумму оплаты.";
    case "Некорректный период":
      return "Период должен содержать конечную дату, например `ФОТ 04.03-17.03.2026`.";
    case "Некорректная сумма оплаты":
      return "Укажите `Сумма в дол` числом.";
    default:
      return "Проверьте заполнение строки и формат данных.";
  }
};

export const buildPaymentImportPreview = ({
  csvText,
  fileName,
  resources,
  roles = [],
  resourceRates = [],
  currentProjectName = "",
  columnOverrides = {},
  selectedProjectKeys,
  personOverrides = {},
  roleActionOverrides = {},
  rateActionOverrides = {},
}: BuildPaymentImportPreviewParams): PaymentImportPreview => {
  const rows = repairPaymentDecimalRateRows(parseCsvText(csvText));
  if (rows.length === 0) {
    return createEmptyPreview({
      fileName,
      rawCsvText: csvText,
      columnOverrides,
    });
  }

  const profile = buildPaymentImportProfile();
  const resolution = resolveImportColumns({
    rows,
    profile,
    overrides: columnOverrides,
  });
  const preview = createEmptyPreview({
    fileName,
    rawCsvText: csvText,
    columnOverrides,
  });
  preview.availableColumns = resolution.availableColumns;
  preview.columnResolutions = profile.roles
    .map((config) => resolution.columns[config.role])
    .filter((item): item is ColumnResolution => Boolean(item));
  preview.columnIssues = resolution.issues;
  preview.hasBlockingColumnIssues = hasBlockingColumnIssues(resolution.issues);
  preview.rowsTotal = resolution.dataRows.length;

  const userIndex = resolution.resolvedColumnMap.user;
  const roleIndex = resolution.resolvedColumnMap.role;
  const projectCodeIndex = resolution.resolvedColumnMap.projectCode;
  const projectNameIndex = resolution.resolvedColumnMap.projectName;
  const periodIndex = resolution.resolvedColumnMap.period;
  const amountIndex = resolution.resolvedColumnMap.amount;
  const rateIndex = resolution.resolvedColumnMap.rate;
  const timeIndex = resolution.resolvedColumnMap.time;

  if (
    userIndex === undefined ||
    projectNameIndex === undefined ||
    periodIndex === undefined ||
    amountIndex === undefined
  ) {
    return preview;
  }

  const currentProjectNameKey = normalizeImportLookupKey(currentProjectName);
  const projectOptionMap = new Map<string, PaymentImportProjectOption>();
  resolution.dataRows.forEach((row) => {
    const projectCode = projectCodeIndex !== undefined ? normalizeImportText(row[projectCodeIndex] || "") : "";
    const projectName = normalizeImportText(row[projectNameIndex] || "");
    const key = buildProjectKey(projectCode, projectName);
    if (!key) return;
    const existing =
      projectOptionMap.get(key) ?? {
        key,
        projectCode,
        projectCodes: [],
        projectName,
        isCurrentProjectNameMatch: Boolean(
          currentProjectNameKey && normalizeImportLookupKey(projectName) === currentProjectNameKey,
        ),
        rowsCount: 0,
        totalAmount: 0,
        periodLabels: [],
      };
    if (projectCode && !existing.projectCodes.includes(projectCode)) {
      existing.projectCodes.push(projectCode);
      existing.projectCodes.sort((left, right) => left.localeCompare(right, "ru"));
      existing.projectCode = existing.projectCodes.join(", ");
    }
    existing.rowsCount += 1;
    const amount = parseImportNumericValue(row[amountIndex] || "");
    if (amount !== null) {
      existing.totalAmount = roundMoney(existing.totalAmount + amount);
    }
    const periodLabel = normalizeImportText(row[periodIndex] || "");
    if (periodLabel && !existing.periodLabels.includes(periodLabel)) {
      existing.periodLabels.push(periodLabel);
      existing.periodLabels.sort((left, right) => left.localeCompare(right, "ru"));
    }
    projectOptionMap.set(key, existing);
  });

  const projectOptions = Array.from(projectOptionMap.values()).sort(
    (left, right) =>
      Number(right.isCurrentProjectNameMatch) - Number(left.isCurrentProjectNameMatch) ||
      left.projectName.localeCompare(right.projectName, "ru") ||
      left.projectCode.localeCompare(right.projectCode, "ru"),
  );
  const effectiveSelectedProjectKeys =
    selectedProjectKeys !== undefined
      ? selectedProjectKeys.filter((key) => projectOptionMap.has(key))
      : currentProjectNameKey
        ? projectOptions.filter((option) => option.isCurrentProjectNameMatch).map((option) => option.key)
        : projectOptions.map((option) => option.key);

  preview.projectOptions = projectOptions;
  preview.selectedProjectKeys = effectiveSelectedProjectKeys;
  const selectedProjectKeySet = new Set(effectiveSelectedProjectKeys);

  const personAggregates = new Map<
    string,
    {
      id: string;
      sourceName: string;
      roleNames: Set<string>;
      rowCount: number;
      totalAmount: number;
    }
  >();
  const entryById = new Map<string, PaymentImportEntry>();
  const skipped: PaymentImportSkip[] = [];
  const roleByName = new Map(roles.map((role) => [normalizeImportLookupKey(role.name), role]));
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const newRoleByName = new Map<string, Role>();
  let newRoleIndex = 0;
  const getOrCreateImportRole = (roleName: string): Role => {
    const roleKey = normalizeImportLookupKey(roleName);
    const existingRole = roleByName.get(roleKey) ?? newRoleByName.get(roleKey);
    if (existingRole) return existingRole;
    const newRole: Role = {
      id: `role-payment-${newRoleIndex}-${roleKey || "role"}`,
      name: roleName,
      color: "#E5E7EB",
    };
    newRoleIndex += 1;
    newRoleByName.set(roleKey, newRole);
    return newRole;
  };

  resolution.dataRows.forEach((row, index) => {
    const rowNumber = resolution.hasHeader ? index + 2 : index + 1;
    const sourceName = normalizeImportText(row[userIndex] || "");
    const roleName = roleIndex !== undefined ? normalizeImportText(row[roleIndex] || "") : "";
    const projectCode = projectCodeIndex !== undefined ? normalizeImportText(row[projectCodeIndex] || "") : "";
    const projectName = normalizeImportText(row[projectNameIndex] || "");
    const periodLabel = normalizeImportText(row[periodIndex] || "");
    const amountRaw = normalizeImportText(row[amountIndex] || "");
    const rateRaw = rateIndex !== undefined ? normalizeImportText(row[rateIndex] || "") : "";
    const timeRaw = timeIndex !== undefined ? normalizeImportText(row[timeIndex] || "") : "";
    const projectKey = buildProjectKey(projectCode, projectName);

    if (!selectedProjectKeySet.has(projectKey)) {
      return;
    }

    if (!sourceName || !projectName || !periodLabel || !amountRaw) {
      skipped.push({
        row: rowNumber,
        personName: sourceName || "—",
        projectCode: projectCode || "—",
        projectName: projectName || "—",
        period: periodLabel || "—",
        amount: amountRaw || "—",
        reason: "Неполная строка CSV",
      });
      return;
    }

    const periodDateRange = parsePeriodDateRange(periodLabel);
    if (!periodDateRange) {
      skipped.push({
        row: rowNumber,
        personName: sourceName,
        projectCode,
        projectName,
        period: periodLabel,
        amount: amountRaw,
        reason: "Некорректный период",
      });
      return;
    }

    const amount = parseImportNumericValue(amountRaw);
    if (amount === null) {
      skipped.push({
        row: rowNumber,
        personName: sourceName,
        projectCode,
        projectName,
        period: periodLabel,
        amount: amountRaw,
        reason: "Некорректная сумма оплаты",
      });
      return;
    }

    const csvRate = rateRaw ? parseImportNumericValue(rateRaw) : null;
    const hours = timeRaw ? parseImportDuration(timeRaw) : null;
    const personId = buildPersonId(sourceName);
    const aggregate =
      personAggregates.get(personId) ?? {
        id: personId,
        sourceName,
        roleNames: new Set<string>(),
        rowCount: 0,
        totalAmount: 0,
      };
    if (roleName) aggregate.roleNames.add(roleName);
    aggregate.rowCount += 1;
    aggregate.totalAmount = roundMoney(aggregate.totalAmount + amount);
    personAggregates.set(personId, aggregate);

    const importId = buildStableImportId({
      sourceName,
      projectCode,
      projectName,
      periodLabel,
    });
    const existingEntry = entryById.get(importId);
    if (existingEntry) {
      existingEntry.rowNumbers.push(rowNumber);
      existingEntry.amount = roundMoney(existingEntry.amount + amount);
      if (hours !== null) {
        existingEntry.hours = roundMoney((existingEntry.hours ?? 0) + hours, 4);
      }
      if (projectCode && !existingEntry.projectCodes.includes(projectCode)) {
        existingEntry.projectCodes.push(projectCode);
        existingEntry.projectCodes.sort((left, right) => left.localeCompare(right, "ru"));
        existingEntry.projectCode = existingEntry.projectCodes.join(", ");
      }
      return;
    }

    entryById.set(importId, {
      importId,
      rowNumber,
      rowNumbers: [rowNumber],
      personId,
      sourceName,
      roleName,
      projectKey,
      projectCode,
      projectCodes: projectCode ? [projectCode] : [],
      projectName,
      periodLabel,
      periodStartDate: periodDateRange.startDate,
      paymentDate: periodDateRange.endDate,
      amount,
      hours,
      csvRate,
      rateDecision: null,
    });
  });

  const people = Array.from(personAggregates.values())
    .map((person) => {
      const conflicts: string[] = [];
      const roleNames = Array.from(person.roleNames);
      const roleName = roleNames[0] ?? "";
      if (roleNames.length > 1) conflicts.push("Несколько должностей");
      const matchCandidates = buildMatchCandidates(person.sourceName, resources);
      const defaultMatch =
        matchCandidates.find((candidate) => candidate.kind === "exact")?.id ??
        (matchCandidates.length === 1 ? matchCandidates[0].id : null);
      const override = normalizePersonOverride(personOverrides[person.id]);
      const { firstName, lastName } = splitPersonName(person.sourceName);
      const matchedResourceId =
        override.matchedResourceId !== undefined ? override.matchedResourceId : defaultMatch;
      const createResource =
        override.createResource !== undefined ? override.createResource : !matchedResourceId;
      const matchedResource = matchedResourceId ? resources.find((resource) => resource.id === matchedResourceId) ?? null : null;
      const currentRoleId = matchedResource?.roleId ?? null;
      const currentRoleName = currentRoleId ? roleById.get(currentRoleId)?.name ?? "" : "";
      let roleId = override.roleId !== undefined ? override.roleId : currentRoleId;
      let roleDecision: PaymentImportRoleDecision | null = null;

      if (roleName) {
        const csvRoleKey = normalizeImportLookupKey(roleName);
        const currentRoleKey = normalizeImportLookupKey(currentRoleName);
        const hasRoleMismatch = Boolean(matchedResourceId && csvRoleKey && csvRoleKey !== currentRoleKey);

        if (hasRoleMismatch && matchedResourceId) {
          const action = roleActionOverrides[person.id] ?? "update-role";
          const existingCsvRole = roleByName.get(csvRoleKey) ?? newRoleByName.get(csvRoleKey) ?? null;
          const csvRole = action === "update-role" ? existingCsvRole ?? getOrCreateImportRole(roleName) : existingCsvRole;
          roleId = action === "update-role" ? csvRole?.id ?? currentRoleId : currentRoleId;
          roleDecision = {
            resourceId: matchedResourceId,
            currentRoleId,
            currentRoleName: currentRoleName || "Без должности",
            csvRoleId: csvRole?.id ?? null,
            csvRoleName: roleName,
            action,
          };
        } else if (!matchedResourceId || createResource) {
          roleId = override.roleId !== undefined ? override.roleId : getOrCreateImportRole(roleName).id;
        }
      }

      return {
        id: person.id,
        sourceName: person.sourceName,
        firstName,
        lastName,
        roleName,
        roleId,
        roleDecision,
        matchedResourceId,
        createResource,
        matchCandidates,
        rowCount: person.rowCount,
        totalAmount: person.totalAmount,
        conflicts,
      } satisfies PaymentImportPerson;
    })
    .sort((left, right) => left.sourceName.localeCompare(right.sourceName, "ru"));
  const newRoles = Array.from(newRoleByName.values());

  const personById = new Map(people.map((person) => [person.id, person]));
  const entries = Array.from(entryById.values()).map((entry) => {
    const person = personById.get(entry.personId);
    if (!person?.matchedResourceId || entry.csvRate === null) return entry;
    const currentRate = getEffectiveRateForDate(person.matchedResourceId, entry.periodStartDate, resources, resourceRates);
    if (roundMoney(currentRate, 4) === roundMoney(entry.csvRate, 4)) return entry;
    return {
      ...entry,
      rateDecision: {
        currentRate: roundMoney(currentRate, 4),
        csvRate: roundMoney(entry.csvRate, 4),
        effectiveDate: new Date(entry.periodStartDate),
        action: rateActionOverrides[entry.importId] ?? "update-rate",
      },
    };
  });

  const isImportableEntry = (entry: PaymentImportEntry) => {
    const person = personById.get(entry.personId);
    return Boolean(person && (person.matchedResourceId || person.createResource) && entry.rateDecision?.action !== "skip-payment");
  };

  preview.rowsSelected = entries.length + skipped.length;
  const importableEntries = entries.filter(isImportableEntry);
  const importableEntriesWithHours = importableEntries.filter((entry) => entry.hours !== null);
  preview.totalAmount = roundMoney(importableEntries.reduce((sum, entry) => sum + entry.amount, 0));
  preview.totalHours =
    importableEntriesWithHours.length > 0
      ? roundMoney(importableEntriesWithHours.reduce((sum, entry) => sum + (entry.hours ?? 0), 0), 4)
      : null;
  preview.newRoles = newRoles;
  preview.entries = entries;
  preview.rowsImportable = importableEntries.length;
  preview.roleDecisionCount = people.filter((person) => person.roleDecision).length;
  preview.rateDecisionCount = entries.filter((entry) => entry.rateDecision).length;
  preview.skippedByRateCount = entries.filter((entry) => entry.rateDecision?.action === "skip-payment").length;
  preview.people = people;
  const employeeSummaryMap = new Map<string, PaymentImportEmployeeSummary>();
  importableEntries.forEach((entry) => {
    const rateKey = entry.csvRate === null ? "no-rate" : String(entry.csvRate);
    const summaryKey = `${entry.personId}|${normalizeImportLookupKey(entry.roleName)}|${rateKey}`;
    const existing =
      employeeSummaryMap.get(summaryKey) ?? {
        id: `payment-summary-${entry.personId}-${normalizeImportLookupKey(entry.roleName) || "no-role"}-${rateKey}`,
        personId: entry.personId,
        sourceName: entry.sourceName,
        roleName: entry.roleName,
        csvRate: entry.csvRate,
        hours: null,
        totalAmount: 0,
        rowCount: 0,
      };
    existing.totalAmount = roundMoney(existing.totalAmount + entry.amount);
    existing.rowCount += entry.rowNumbers.length;
    if (entry.hours !== null) {
      existing.hours = roundMoney((existing.hours ?? 0) + entry.hours, 4);
    }
    employeeSummaryMap.set(summaryKey, existing);
  });
  preview.employeeSummaries = Array.from(employeeSummaryMap.values()).sort(
    (left, right) =>
      left.sourceName.localeCompare(right.sourceName, "ru") ||
      left.roleName.localeCompare(right.roleName, "ru") ||
      (left.csvRate ?? -1) - (right.csvRate ?? -1),
  );
  preview.skipped = skipped;
  preview.hasBlockingPeople = people.some((person) => !person.matchedResourceId && !person.createResource);

  return preview;
};

export const rebuildPaymentImportPreviewAfterMasterData = ({
  preview,
  result,
  currentProjectName = "",
}: {
  preview: PaymentImportPreview;
  result: PaymentImportResult;
  currentProjectName?: string;
}): PaymentImportPreview => {
  const personOverrides = Object.fromEntries(
    preview.people
      .filter((person) => person.matchedResourceId)
      .map((person) => [
        person.id,
        {
          matchedResourceId: person.matchedResourceId,
          createResource: false,
        } satisfies PaymentImportPersonOverride,
      ]),
  );
  const roleActionOverrides = Object.fromEntries(
    preview.people
      .filter((person) => person.roleDecision)
      .map((person) => [person.id, person.roleDecision!.action]),
  );
  const rateActionOverrides = Object.fromEntries(
    preview.entries
      .filter((entry) => entry.rateDecision)
      .map((entry) => [entry.importId, entry.rateDecision!.action]),
  );
  const rebuilt = buildPaymentImportPreview({
    csvText: preview.rawCsvText,
    fileName: preview.fileName,
    resources: result.resourcesNext,
    roles: result.rolesNext,
    resourceRates: result.resourceRatesNext,
    currentProjectName,
    columnOverrides: preview.columnOverrides,
    selectedProjectKeys: preview.selectedProjectKeys,
    personOverrides,
    roleActionOverrides,
    rateActionOverrides,
  });
  return {
    ...rebuilt,
    sourceHash: preview.sourceHash,
  };
};

export const buildPaymentImportResult = ({
  preview,
  existingPayments,
  mode,
  resources = [],
  roles = [],
  resourceRates = [],
  resourceLoads = [],
  resourceCalendars = [],
  hoursPerDay = 8,
  effects = { payments: true, rates: true, masterData: true },
}: BuildPaymentImportResultParams): PaymentImportResult => {
  const selectedProjectKeySet = new Set(preview.selectedProjectKeys);
  const selectedPeriods = new Set(preview.entries.map((entry) => entry.periodLabel));
  const basePayments =
    effects.payments && mode === "replace"
      ? existingPayments.filter((payment) => !matchesImportScope(payment, selectedProjectKeySet, selectedPeriods))
      : [...existingPayments];
  const nextById = new Map(basePayments.map((payment) => [payment.id, payment]));
  const personById = new Map(preview.people.map((person) => [person.id, person]));
  const createdAt = Date.now();
  const rolesNext = [...roles];
  const existingRoleIds = new Set(rolesNext.map((role) => role.id));
  if (effects.masterData) preview.newRoles.forEach((role) => {
    if (existingRoleIds.has(role.id)) return;
    existingRoleIds.add(role.id);
    rolesNext.push(role);
  });

  const resourcesNext = [...resources];
  const resourceRatesNext = [...resourceRates];
  const resourceLoadsNext = [...resourceLoads];
  const resourceCalendarsNext = [...resourceCalendars];
  const resourceIdByPersonId = new Map<string, string>();
  const personEntriesByPersonId = new Map<string, PaymentImportEntry[]>();
  let roleUpdateCount = 0;

  preview.entries.forEach((entry) => {
    if (entry.rateDecision?.action === "skip-payment") return;
    const personEntries = personEntriesByPersonId.get(entry.personId) ?? [];
    personEntries.push(entry);
    personEntriesByPersonId.set(entry.personId, personEntries);
  });

  preview.people.forEach((person, index) => {
    if (person.matchedResourceId) {
      resourceIdByPersonId.set(person.id, person.matchedResourceId);
      if (effects.masterData && person.roleDecision?.action === "update-role" && person.roleDecision.csvRoleId) {
        const resourceIndex = resourcesNext.findIndex((resource) => resource.id === person.matchedResourceId);
        if (resourceIndex >= 0 && resourcesNext[resourceIndex]!.roleId !== person.roleDecision.csvRoleId) {
          resourcesNext[resourceIndex] = {
            ...resourcesNext[resourceIndex]!,
            roleId: person.roleDecision.csvRoleId,
          };
          roleUpdateCount += 1;
        }
      }
      return;
    }
    if (!effects.masterData || !person.createResource) return;
    const personEntries = (personEntriesByPersonId.get(person.id) ?? []).sort(
      (left, right) => left.periodStartDate.getTime() - right.periodStartDate.getTime(),
    );
    if (personEntries.length === 0) return;
    const firstRateEntry = personEntries.find((entry) => entry.csvRate !== null);
    const newResource: Resource = {
      id: `res-payment-${createdAt}-${index}`,
      firstName: person.firstName,
      lastName: person.lastName,
      nickname: person.sourceName,
      roleId: person.roleId,
      color: rolesNext.find((role) => role.id === person.roleId)?.color ?? "#E5E7EB",
      maxUnits: hoursPerDay * 5,
      hourlyRate: firstRateEntry?.csvRate ?? 0,
      isActive: true,
    };
    resourcesNext.push(newResource);
    resourceLoadsNext.push({
      id: `load-payment-${createdAt}-${index}`,
      resourceId: newResource.id,
      effectiveDate: firstRateEntry ? new Date(firstRateEntry.periodStartDate) : new Date(),
      maxUnits: newResource.maxUnits,
    });
    resourceCalendarsNext.push({
      resourceId: newResource.id,
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay: hoursPerDay,
      exceptions: [],
    });
    resourceIdByPersonId.set(person.id, newResource.id);
  });

  const upsertRate = (resourceId: string, effectiveDate: Date, hourlyRate: number) => {
    const effectiveKey = dateKey(effectiveDate);
    const existingIndex = resourceRatesNext.findIndex(
      (entry) => entry.resourceId === resourceId && dateKey(new Date(entry.effectiveDate)) === effectiveKey,
    );
    const nextEntry: ResourceRateEntry = {
      id: existingIndex >= 0 ? resourceRatesNext[existingIndex].id : `rate-payment-${createdAt}-${resourceRatesNext.length}`,
      resourceId,
      effectiveDate: new Date(effectiveDate),
      hourlyRate,
    };
    if (existingIndex >= 0) {
      resourceRatesNext[existingIndex] = nextEntry;
    } else {
      resourceRatesNext.push(nextEntry);
    }
  };

  preview.entries.forEach((entry) => {
    const person = personById.get(entry.personId);
    const resourceId = person ? resourceIdByPersonId.get(person.id) ?? null : null;
    if (!resourceId || entry.rateDecision?.action === "skip-payment") return;
    if (effects.rates && entry.rateDecision?.action === "update-rate") {
      upsertRate(resourceId, entry.rateDecision.effectiveDate, entry.rateDecision.csvRate);
    } else if (effects.rates && person?.createResource && entry.csvRate !== null) {
      upsertRate(resourceId, entry.periodStartDate, entry.csvRate);
    }
    if (!effects.payments) return;
    const note = buildImportNote({
      v: 1,
      kind: "payment_csv_import",
      personKey: normalizeImportLookupKey(entry.sourceName),
      projectCode: entry.projectCode,
      projectName: entry.projectName,
      periodLabel: entry.periodLabel,
      fileName: preview.fileName,
    });
    nextById.set(entry.importId, {
      id: entry.importId,
      resourceId,
      date: new Date(entry.paymentDate),
      amount: roundMoney(entry.amount),
      note,
    });
  });

  const resourcePaymentsNext = Array.from(nextById.values()).sort(
    (left, right) => left.date.getTime() - right.date.getTime() || left.id.localeCompare(right.id),
  );

  return {
    resourcePaymentsNext,
    rolesNext,
    resourcesNext,
    resourceRatesNext: resourceRatesNext.sort(
      (left, right) =>
        left.resourceId.localeCompare(right.resourceId) ||
        new Date(left.effectiveDate).getTime() - new Date(right.effectiveDate).getTime(),
    ),
    resourceLoadsNext,
    resourceCalendarsNext,
    importedCount: effects.payments ? preview.entries.filter((entry) => {
      const person = personById.get(entry.personId);
      return Boolean(person && resourceIdByPersonId.has(person.id) && entry.rateDecision?.action !== "skip-payment");
    }).length : 0,
    replacedCount: effects.payments && mode === "replace" ? existingPayments.length - basePayments.length : 0,
    createdRoleCount: effects.masterData ? preview.newRoles.length : 0,
    createdResourceCount: effects.masterData
      ? preview.people.filter((person) => person.createResource && !person.matchedResourceId).length
      : 0,
    roleUpdateCount,
    rateUpdateCount: effects.rates
      ? preview.entries.filter((entry) => entry.rateDecision?.action === "update-rate").length
      : 0,
    skippedRateConflictCount: effects.payments
      ? preview.entries.filter((entry) => entry.rateDecision?.action === "skip-payment").length
      : 0,
  };
};
