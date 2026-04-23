export type ImportColumnRole =
  | "project"
  | "projectCode"
  | "projectName"
  | "task"
  | "group"
  | "user"
  | "role"
  | "date"
  | "period"
  | "time"
  | "hours"
  | "rate"
  | "amount";

export type ColumnResolutionSource =
  | "override"
  | "header-exact"
  | "header-synonym"
  | "sample-heuristic"
  | "fallback-order"
  | "unresolved";

export type ColumnResolutionConfidence = "high" | "medium" | "low" | "none";

export type ColumnResolutionIssueCode = "missing" | "ambiguous" | "duplicate" | "low-confidence";

export type ImportColumnOverrides = Partial<Record<ImportColumnRole, number | null>>;

export type ResolvedColumnMap = Partial<Record<ImportColumnRole, number>>;

export type ImportDateParseOptions = {
  slashOrder?: "dmy" | "mdy";
};

export type ImportColumnOption = {
  index: number;
  label: string;
  headerLabel: string | null;
  sampleValue: string;
};

export type ColumnResolution = {
  role: ImportColumnRole;
  index: number | null;
  source: ColumnResolutionSource;
  confidence: ColumnResolutionConfidence;
  note: string;
  headerLabel: string | null;
  candidateIndexes: number[];
};

export type ColumnResolutionIssue = {
  role: ImportColumnRole;
  severity: "blocking" | "warning";
  code: ColumnResolutionIssueCode;
  message: string;
  candidateIndexes: number[];
  suggestedIndex: number | null;
};

export type ImportSchemaRoleConfig = {
  role: ImportColumnRole;
  required?: boolean;
  canonicalIndex?: number;
  standardHeaders?: string[];
  synonymHeaders?: string[];
  sampleScore?: (params: {
    columnIndex: number;
    columnValues: string[];
    dataRows: string[][];
  }) => number;
};

export type ImportSchemaProfile = {
  id: string;
  roles: ImportSchemaRoleConfig[];
  headerDetectionMarkers?: string[];
  minHeaderMatches?: number;
};

export type ImportColumnResolutionResult = {
  rows: string[][];
  dataRows: string[][];
  hasHeader: boolean;
  availableColumns: ImportColumnOption[];
  columns: Partial<Record<ImportColumnRole, ColumnResolution>>;
  resolvedColumnMap: ResolvedColumnMap;
  issues: ColumnResolutionIssue[];
};

const roundScore = (value: number) => Math.max(0, Math.min(1, value));

export const normalizeImportText = (value: string) => value.trim().replace(/\s+/g, " ");

export const normalizeImportLookupKey = (value: string) => normalizeImportText(value).toLowerCase();

export const normalizeImportHeaderCell = (value: string) =>
  normalizeImportLookupKey(value).replace(/[^a-zа-я0-9]+/g, " ").trim();

export const parseCsvLine = (line: string, delimiter: string) => {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\"") {
      if (inQuotes && line[index + 1] === "\"") {
        current += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === delimiter && !inQuotes) {
      result.push(current);
      current = "";
      continue;
    }
    current += char;
  }

  result.push(current);
  return result;
};

export const detectCsvDelimiter = (line: string) => {
  const counts = [
    { char: ";", count: (line.match(/;/g) || []).length },
    { char: ",", count: (line.match(/,/g) || []).length },
    { char: "\t", count: (line.match(/\t/g) || []).length },
  ];
  return counts.sort((left, right) => right.count - left.count)[0].char;
};

export const parseCsvText = (text: string) => {
  const cleanedText = text.replace(/\uFEFF/g, "");
  const rawLines = cleanedText.split(/\r?\n/);
  const lines: string[] = [];
  let currentLine = "";
  let inQuotes = false;

  rawLines.forEach((rawLine) => {
    if (currentLine.length > 0) {
      currentLine += "\n";
    }
    currentLine += rawLine;

    for (let index = 0; index < rawLine.length; index += 1) {
      const char = rawLine[index];
      if (char !== "\"") continue;
      if (inQuotes && rawLine[index + 1] === "\"") {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    }

    if (!inQuotes) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine);
      }
      currentLine = "";
    }
  });

  if (currentLine.trim().length > 0) {
    lines.push(currentLine);
  }
  if (lines.length === 0) return [];

  const delimiter = detectCsvDelimiter(lines[0]);
  return lines.map((line) => parseCsvLine(line, delimiter));
};

export const parseImportDuration = (value: string): number | null => {
  const raw = normalizeImportText(value);
  const parts = raw.split(":").map(Number);
  if (parts.length < 2 || parts.some((part) => Number.isNaN(part))) return null;
  const [hours, minutes, seconds = 0] = parts;
  if (hours < 0 || minutes < 0 || seconds < 0) return null;
  const total = hours + minutes / 60 + seconds / 3600;
  return total > 0 ? total : null;
};

export const parseImportNumericValue = (value: string): number | null => {
  const raw = normalizeImportText(value);
  if (!raw) return null;
  const normalized = raw.replace(/[^\d,.-]/g, "").replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

export const parseImportDate = (value: string, options?: ImportDateParseOptions): Date | null => {
  const raw = normalizeImportText(value);
  if (!raw) return null;
  const separatorMatch = raw.match(/[./-]/);
  const separator = separatorMatch?.[0] ?? null;
  const parts = raw.split(/[./-]/).filter(Boolean);
  if (parts.length !== 3) return null;

  const [firstPart, secondPart, thirdPart] = parts;
  const first = Number(firstPart);
  const second = Number(secondPart);
  const third = Number(thirdPart);
  if ([first, second, third].some((part) => Number.isNaN(part) || part <= 0)) return null;

  let year: number;
  let month: number;
  let day: number;
  const isYearFirst = firstPart.length === 4 || first > 31;

  if (isYearFirst) {
    year = first;
    month = second;
    day = third;
  } else {
    year = third < 100 ? 2000 + third : third;
    if (first > 12 && second <= 12) {
      day = first;
      month = second;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else if (separator === "/" && (options?.slashOrder ?? "dmy") === "mdy") {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }
  }

  const date = new Date(year, month - 1, day);
  const isValid =
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
  return isValid ? date : null;
};

const getHeaderCandidates = (headerCell: string, config: ImportSchemaRoleConfig) => {
  const normalizedCell = normalizeImportHeaderCell(headerCell);
  if (!normalizedCell) return null;

  const standardHeaders = (config.standardHeaders || []).map(normalizeImportHeaderCell);
  const synonymHeaders = (config.synonymHeaders || []).map(normalizeImportHeaderCell);

  for (const marker of standardHeaders) {
    if (normalizedCell === marker) {
      return {
        score: 1,
        source: "header-exact" as const,
        confidence: "high" as const,
        note: `Точное совпадение заголовка: ${headerCell}`,
      };
    }
  }

  for (const marker of standardHeaders) {
    if (marker && normalizedCell.includes(marker)) {
      return {
        score: 0.92,
        source: "header-exact" as const,
        confidence: "high" as const,
        note: `Стандартный заголовок найден по вхождению: ${headerCell}`,
      };
    }
  }

  for (const marker of synonymHeaders) {
    if (normalizedCell === marker) {
      return {
        score: 0.82,
        source: "header-synonym" as const,
        confidence: "medium" as const,
        note: `Совпадение по синониму заголовка: ${headerCell}`,
      };
    }
  }

  for (const marker of synonymHeaders) {
    if (marker && normalizedCell.includes(marker)) {
      return {
        score: 0.72,
        source: "header-synonym" as const,
        confidence: "medium" as const,
        note: `Синоним заголовка найден по вхождению: ${headerCell}`,
      };
    }
  }

  return null;
};

const buildHeaderDetectionMarkers = (profile: ImportSchemaProfile) => {
  if (profile.headerDetectionMarkers && profile.headerDetectionMarkers.length > 0) {
    return profile.headerDetectionMarkers.map(normalizeImportHeaderCell);
  }
  return profile.roles.flatMap((role) => [
    ...(role.standardHeaders || []).map(normalizeImportHeaderCell),
    ...(role.synonymHeaders || []).map(normalizeImportHeaderCell),
  ]);
};

const detectHasHeader = (rows: string[][], profile: ImportSchemaProfile) => {
  if (rows.length === 0) return false;
  const header = rows[0].map(normalizeImportHeaderCell);
  const markers = buildHeaderDetectionMarkers(profile);
  const markerHits = markers.filter((marker) => header.some((cell) => cell.includes(marker))).length;
  const minHeaderMatches = profile.minHeaderMatches ?? Math.min(3, Math.max(1, Math.ceil(markers.length / 6)));
  return markerHits >= minHeaderMatches;
};

const buildAvailableColumns = (rows: string[][], dataRows: string[][], hasHeader: boolean): ImportColumnOption[] => {
  const maxColumns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return Array.from({ length: maxColumns }, (_, index) => {
    const headerLabel = hasHeader ? normalizeImportText(rows[0]?.[index] || "") || null : null;
    const sampleValue =
      dataRows
        .map((row) => normalizeImportText(row[index] || ""))
        .find((value) => value.length > 0) || "";
    const label = headerLabel ? `Колонка ${index + 1}: ${headerLabel}` : `Колонка ${index + 1}`;
    return {
      index,
      label,
      headerLabel,
      sampleValue,
    };
  });
};

const findHeaderResolution = (
  availableColumns: ImportColumnOption[],
  config: ImportSchemaRoleConfig,
) => {
  const candidates = availableColumns
    .map((column) => {
      const match = getHeaderCandidates(column.headerLabel || "", config);
      if (!match) return null;
      return {
        index: column.index,
        ...match,
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
    .sort((left, right) => right.score - left.score || left.index - right.index);

  if (candidates.length === 0) return null;

  const [best] = candidates;
  const bestIndexes = candidates.filter((candidate) => Math.abs(candidate.score - best.score) < 0.0001);
  return {
    best,
    bestIndexes: bestIndexes.map((candidate) => candidate.index),
  };
};

const findHeuristicResolution = (
  availableColumns: ImportColumnOption[],
  dataRows: string[][],
  config: ImportSchemaRoleConfig,
) => {
  const sampleScore = config.sampleScore;
  if (!sampleScore || dataRows.length === 0) return null;

  const candidates = availableColumns
    .map((column) => {
      const columnValues = dataRows.map((row) => normalizeImportText(row[column.index] || ""));
      const score = roundScore(sampleScore({
        columnIndex: column.index,
        columnValues,
        dataRows,
      }));
      if (score <= 0) return null;
      return {
        index: column.index,
        score,
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
    .sort((left, right) => right.score - left.score || left.index - right.index);

  if (candidates.length === 0) return null;

  const [best] = candidates;
  const closeCandidates = candidates.filter((candidate) => Math.abs(candidate.score - best.score) < 0.08);
  const confidence: ColumnResolutionConfidence =
    best.score >= 0.85 ? "high" : best.score >= 0.65 ? "medium" : "low";
  return {
    best: {
      index: best.index,
      score: best.score,
      source: "sample-heuristic" as const,
      confidence,
      note: `Эвристика по содержимому (${Math.round(best.score * 100)}%)`,
    },
    bestIndexes: closeCandidates.map((candidate) => candidate.index),
  };
};

const buildResolution = (
  role: ImportColumnRole,
  availableColumns: ImportColumnOption[],
  match:
    | {
        index: number;
        source: ColumnResolutionSource;
        confidence: ColumnResolutionConfidence;
        note: string;
      }
    | null,
  candidateIndexes: number[],
) => {
  const column = match ? availableColumns[match.index] || null : null;
  return {
    role,
    index: match?.index ?? null,
    source: match?.source ?? "unresolved",
    confidence: match?.confidence ?? "none",
    note: match?.note ?? "Колонка не определена",
    headerLabel: column?.headerLabel ?? null,
    candidateIndexes,
  } satisfies ColumnResolution;
};

export const resolveImportColumns = ({
  rows,
  profile,
  overrides = {},
}: {
  rows: string[][];
  profile: ImportSchemaProfile;
  overrides?: ImportColumnOverrides;
}): ImportColumnResolutionResult => {
  const hasHeader = detectHasHeader(rows, profile);
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const availableColumns = buildAvailableColumns(rows, dataRows, hasHeader);
  const columns: Partial<Record<ImportColumnRole, ColumnResolution>> = {};
  const issues: ColumnResolutionIssue[] = [];

  profile.roles.forEach((config) => {
    const overrideIndex = overrides[config.role];
    const validOverride =
      typeof overrideIndex === "number" &&
      overrideIndex >= 0 &&
      overrideIndex < availableColumns.length;

    if (validOverride) {
      columns[config.role] = buildResolution(
        config.role,
        availableColumns,
        {
          index: overrideIndex,
          source: "override",
          confidence: "high",
          note: "Явно подтверждено пользователем",
        },
        [overrideIndex],
      );
      return;
    }

    const headerMatch = hasHeader ? findHeaderResolution(availableColumns, config) : null;
    if (headerMatch) {
      columns[config.role] = buildResolution(
        config.role,
        availableColumns,
        headerMatch.best,
        headerMatch.bestIndexes,
      );
      if (headerMatch.bestIndexes.length > 1) {
        issues.push({
          role: config.role,
          severity: config.required ? "blocking" : "warning",
          code: "ambiguous",
          message: `Для роли «${config.role}» найдено несколько похожих колонок. Выберите нужную явно.`,
          candidateIndexes: headerMatch.bestIndexes,
          suggestedIndex: headerMatch.best.index,
        });
      }
      return;
    }

    const heuristicMatch = findHeuristicResolution(availableColumns, dataRows, config);
    if (heuristicMatch) {
      columns[config.role] = buildResolution(
        config.role,
        availableColumns,
        heuristicMatch.best,
        heuristicMatch.bestIndexes,
      );
      if (heuristicMatch.best.confidence === "low" || heuristicMatch.bestIndexes.length > 1) {
        issues.push({
          role: config.role,
          severity: config.required ? "blocking" : "warning",
          code: heuristicMatch.bestIndexes.length > 1 ? "ambiguous" : "low-confidence",
          message:
            heuristicMatch.bestIndexes.length > 1
              ? `Для роли «${config.role}» эвристика дала несколько близких колонок. Подтвердите выбор явно.`
              : `Для роли «${config.role}» колонка определена с низкой уверенностью. Подтвердите выбор явно.`,
          candidateIndexes: heuristicMatch.bestIndexes,
          suggestedIndex: heuristicMatch.best.index,
        });
      }
      return;
    }

    if (typeof config.canonicalIndex === "number" && config.canonicalIndex < availableColumns.length) {
      columns[config.role] = buildResolution(
        config.role,
        availableColumns,
        {
          index: config.canonicalIndex,
          source: "fallback-order",
          confidence: "low",
          note: "Использован канонический порядок колонок",
        },
        [config.canonicalIndex],
      );
      issues.push({
        role: config.role,
        severity: config.required ? "blocking" : "warning",
        code: "low-confidence",
        message: `Для роли «${config.role}» использован fallback по стандартному порядку колонок. Подтвердите выбор явно.`,
        candidateIndexes: [config.canonicalIndex],
        suggestedIndex: config.canonicalIndex,
      });
      return;
    }

    columns[config.role] = buildResolution(config.role, availableColumns, null, []);
    if (config.required) {
      issues.push({
        role: config.role,
        severity: "blocking",
        code: "missing",
        message: `Не удалось определить обязательную колонку для роли «${config.role}».`,
        candidateIndexes: [],
        suggestedIndex: null,
      });
    }
  });

  const duplicateRolesByIndex = new Map<number, ImportColumnRole[]>();
  Object.values(columns).forEach((resolution) => {
    if (!resolution || resolution.index === null) return;
    const roles = duplicateRolesByIndex.get(resolution.index) || [];
    roles.push(resolution.role);
    duplicateRolesByIndex.set(resolution.index, roles);
  });

  duplicateRolesByIndex.forEach((rolesForIndex, index) => {
    if (rolesForIndex.length < 2) return;
    rolesForIndex.forEach((role) => {
      const roleConfig = profile.roles.find((item) => item.role === role);
      issues.push({
        role,
        severity: roleConfig?.required ? "blocking" : "warning",
        code: "duplicate",
        message: `Колонка ${index + 1} назначена сразу нескольким ролям (${rolesForIndex.join(", ")}). Разведите их явно.`,
        candidateIndexes: [index],
        suggestedIndex: index,
      });
    });
  });

  const resolvedColumnMap = Object.values(columns).reduce<ResolvedColumnMap>((accumulator, resolution) => {
    if (!resolution || resolution.index === null) return accumulator;
    accumulator[resolution.role] = resolution.index;
    return accumulator;
  }, {});

  return {
    rows,
    dataRows,
    hasHeader,
    availableColumns,
    columns,
    resolvedColumnMap,
    issues,
  };
};

export const hasBlockingColumnIssues = (issues: ColumnResolutionIssue[]) =>
  issues.some((issue) => issue.severity === "blocking");
