import type { Resource, ResourcePayment } from "@/lib/types";
import {
  hasBlockingColumnIssues,
  normalizeImportLookupKey,
  normalizeImportText,
  parseCsvText,
  parseImportDate,
  parseImportNumericValue,
  resolveImportColumns,
  type ColumnResolution,
  type ColumnResolutionIssue,
  type ImportColumnOption,
  type ImportColumnOverrides,
  type ImportSchemaProfile,
} from "@/lib/import/columnResolver";

export type PaymentImportMode = "append" | "replace";

export type PaymentImportMatchCandidate = {
  id: string;
  label: string;
  kind: "exact" | "similar";
};

export type PaymentImportProjectOption = {
  key: string;
  projectCode: string;
  projectName: string;
  rowsCount: number;
  totalAmount: number;
  periodLabels: string[];
};

export type PaymentImportPerson = {
  id: string;
  sourceName: string;
  roleName: string;
  matchedResourceId: string | null;
  matchCandidates: PaymentImportMatchCandidate[];
  rowCount: number;
  totalAmount: number;
  conflicts: string[];
};

export type PaymentImportEntry = {
  importId: string;
  rowNumber: number;
  personId: string;
  sourceName: string;
  roleName: string;
  projectKey: string;
  projectCode: string;
  projectName: string;
  periodLabel: string;
  paymentDate: Date;
  amount: number;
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
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
  availableColumns: ImportColumnOption[];
  columnResolutions: ColumnResolution[];
  columnIssues: ColumnResolutionIssue[];
  hasBlockingColumnIssues: boolean;
  rowsTotal: number;
  rowsSelected: number;
  totalAmount: number;
  selectedProjectKeys: string[];
  projectOptions: PaymentImportProjectOption[];
  people: PaymentImportPerson[];
  entries: PaymentImportEntry[];
  skipped: PaymentImportSkip[];
  hasBlockingPeople: boolean;
};

export type PaymentImportResult = {
  resourcePaymentsNext: ResourcePayment[];
  importedCount: number;
  replacedCount: number;
};

type BuildPaymentImportPreviewParams = {
  csvText: string;
  fileName: string;
  resources: Resource[];
  columnOverrides?: ImportColumnOverrides;
  selectedProjectKeys?: string[];
  personOverrides?: Record<string, string | null>;
};

type BuildPaymentImportResultParams = {
  preview: PaymentImportPreview;
  existingPayments: ResourcePayment[];
  mode: PaymentImportMode;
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
  selectedProjectKeys: [],
  projectOptions: [],
  people: [],
  entries: [],
  skipped: [],
  hasBlockingPeople: false,
});

const buildPersonId = (sourceName: string) => `payment-person-${normalizeImportLookupKey(sourceName)}`;

const buildProjectKey = (projectCode: string, projectName: string) =>
  `${normalizeImportLookupKey(projectCode)}|${normalizeImportLookupKey(projectName)}`;

const buildStableImportId = (params: {
  sourceName: string;
  projectCode: string;
  projectName: string;
  periodLabel: string;
}) => {
  const raw = [
    normalizeImportLookupKey(params.sourceName),
    normalizeImportLookupKey(params.projectCode),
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

const parsePeriodEndDate = (value: string) => {
  const normalized = normalizeImportText(value);
  if (!normalized) return null;
  const matches = normalized.match(/(\d{1,2}[./]\d{1,2}[./]\d{2,4})/g);
  if (!matches || matches.length === 0) return null;
  return parseImportDate(matches[matches.length - 1]);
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
      required: true,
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
      canonicalIndex: 6,
      standardHeaders: ["сумма оплаты", "payment amount", "paid amount"],
      synonymHeaders: ["оплата", "sum payment"],
      sampleScore: ({ columnValues }) => {
        const nonEmpty = columnValues.filter((value) => value.trim().length > 0);
        if (nonEmpty.length === 0) return 0;
        const numericCount = nonEmpty.filter((value) => parseImportNumericValue(value) !== null).length;
        return numericCount / nonEmpty.length;
      },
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
      return "Заполните сотрудника, код проекта, название проекта, период и сумму оплаты.";
    case "Некорректный период":
      return "Период должен содержать конечную дату, например `ФОТ 04.03-17.03.2026`.";
    case "Некорректная сумма оплаты":
      return "Укажите `Сумма оплаты` числом.";
    default:
      return "Проверьте заполнение строки и формат данных.";
  }
};

export const buildPaymentImportPreview = ({
  csvText,
  fileName,
  resources,
  columnOverrides = {},
  selectedProjectKeys,
  personOverrides = {},
}: BuildPaymentImportPreviewParams): PaymentImportPreview => {
  const rows = parseCsvText(csvText);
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

  if (
    userIndex === undefined ||
    projectCodeIndex === undefined ||
    projectNameIndex === undefined ||
    periodIndex === undefined ||
    amountIndex === undefined
  ) {
    return preview;
  }

  const projectOptionMap = new Map<string, PaymentImportProjectOption>();
  resolution.dataRows.forEach((row) => {
    const projectCode = normalizeImportText(row[projectCodeIndex] || "");
    const projectName = normalizeImportText(row[projectNameIndex] || "");
    const key = buildProjectKey(projectCode, projectName);
    if (!key || key === "|") return;
    const existing =
      projectOptionMap.get(key) ?? {
        key,
        projectCode,
        projectName,
        rowsCount: 0,
        totalAmount: 0,
        periodLabels: [],
      };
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
      left.projectName.localeCompare(right.projectName, "ru") ||
      left.projectCode.localeCompare(right.projectCode, "ru"),
  );
  const effectiveSelectedProjectKeys =
    selectedProjectKeys !== undefined
      ? selectedProjectKeys.filter((key) => projectOptionMap.has(key))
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
  const entries: PaymentImportEntry[] = [];
  const skipped: PaymentImportSkip[] = [];
  let totalAmount = 0;

  resolution.dataRows.forEach((row, index) => {
    const rowNumber = resolution.hasHeader ? index + 2 : index + 1;
    const sourceName = normalizeImportText(row[userIndex] || "");
    const roleName = roleIndex !== undefined ? normalizeImportText(row[roleIndex] || "") : "";
    const projectCode = normalizeImportText(row[projectCodeIndex] || "");
    const projectName = normalizeImportText(row[projectNameIndex] || "");
    const periodLabel = normalizeImportText(row[periodIndex] || "");
    const amountRaw = normalizeImportText(row[amountIndex] || "");
    const projectKey = buildProjectKey(projectCode, projectName);

    if (!selectedProjectKeySet.has(projectKey)) {
      return;
    }

    if (!sourceName || !projectCode || !projectName || !periodLabel || !amountRaw) {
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

    const paymentDate = parsePeriodEndDate(periodLabel);
    if (!paymentDate) {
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

    entries.push({
      importId: buildStableImportId({
        sourceName,
        projectCode,
        projectName,
        periodLabel,
      }),
      rowNumber,
      personId,
      sourceName,
      roleName,
      projectKey,
      projectCode,
      projectName,
      periodLabel,
      paymentDate,
      amount,
    });
    totalAmount = roundMoney(totalAmount + amount);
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
      return {
        id: person.id,
        sourceName: person.sourceName,
        roleName,
        matchedResourceId:
          personOverrides[person.id] !== undefined ? personOverrides[person.id] : defaultMatch,
        matchCandidates,
        rowCount: person.rowCount,
        totalAmount: person.totalAmount,
        conflicts,
      } satisfies PaymentImportPerson;
    })
    .sort((left, right) => left.sourceName.localeCompare(right.sourceName, "ru"));

  preview.rowsSelected = entries.length + skipped.length;
  preview.totalAmount = totalAmount;
  preview.entries = entries;
  preview.people = people;
  preview.skipped = skipped;
  preview.hasBlockingPeople = people.some((person) => !person.matchedResourceId);

  return preview;
};

export const buildPaymentImportResult = ({
  preview,
  existingPayments,
  mode,
}: BuildPaymentImportResultParams): PaymentImportResult => {
  const selectedProjectKeySet = new Set(preview.selectedProjectKeys);
  const selectedPeriods = new Set(preview.entries.map((entry) => entry.periodLabel));
  const basePayments =
    mode === "replace"
      ? existingPayments.filter((payment) => !matchesImportScope(payment, selectedProjectKeySet, selectedPeriods))
      : [...existingPayments];
  const nextById = new Map(basePayments.map((payment) => [payment.id, payment]));
  const personById = new Map(preview.people.map((person) => [person.id, person]));

  preview.entries.forEach((entry) => {
    const person = personById.get(entry.personId);
    if (!person?.matchedResourceId) return;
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
      resourceId: person.matchedResourceId,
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
    importedCount: preview.entries.filter((entry) => personById.get(entry.personId)?.matchedResourceId).length,
    replacedCount: mode === "replace" ? existingPayments.length - basePayments.length : 0,
  };
};
