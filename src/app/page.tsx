"use client";

import {
  Plus,
  Minus,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Trash2,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Folders,
  GripVertical,
  Filter,
} from "lucide-react";
import { useState, useMemo, useRef, useEffect, useCallback, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Image from "next/image";
import React from "react";
import { createPortal } from "react-dom";
import type {
  CalendarException,
  ConstraintType,
  Dependency,
  DependencyType,
  EpicTemplate,
  EpicTemplateTask,
  Group,
  ProjectSnapshot,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourcePayment,
  ResourceRateEntry,
  ReportingPeriod,
  Role,
  ServiceExpense,
  ServiceExpenseKind,
  Task,
  TaskAssignment,
  TaskSegment,
  TaskSegmentStatus,
  TaskType,
  TaskViolation,
  WorkNorm,
  Scenario,
  ScenarioCatalog,
  ScenarioDependency,
  ScenarioLine,
  ScenarioEpic,
  ScheduleValidationError,
} from "@/lib/types";
import {
  DEFAULT_EPIC_TEMPLATES,
  DEFAULT_TASK_TYPES,
  DEFAULT_WORK_NORMS,
  createInitialSnapshot,
  createReportingPeriods,
} from "@/lib/initialState";
import {
  createSavedState,
  createPlanBaseline,
  deserializeSnapshot,
  loadPastPeriodDataset,
  listSavedStates,
  listPlanBaselines,
  loadProjectState,
  loadPlanBaseline,
  loadSavedState,
  deletePlanBaseline,
  saveProjectChanges,
  serializeSnapshot,
  listScenarios,
  getScenario,
  createScenario,
  updateScenario,
  deleteScenario,
  cloneScenario,
  listProjects,
} from "@/lib/api";
import type {
  AssignmentKey,
  PlanBaselineSummary,
  PastPeriodDataset,
  ProjectChangesInput,
  ProjectSummary,
  SavedStateSummary,
  ScenarioSummary,
} from "@/lib/api";
import { HIGH_CONFIDENCE_MATCH_SCORE, SIMILAR_MATCH_SCORE, matchPersonNames } from "@/lib/nameMatch";
import taskGroupMap from "@/lib/taskGroupMap.json";
import { withBasePath } from "@/lib/assetPath";
import { buildPlanFactByPeriods, reconcilePlanVsFact, type PlanFactDimension } from "@/lib/reconciliation";
import { buildAnalysisPlanDailyMap, comparePastPeriod } from "@/lib/pastPeriod/comparePastPeriod";
import {
  buildAutoPlanBaselinePrefix,
  buildPeriodPlanFactReport,
  buildPeriodPlanReport,
  buildPeriodReportMarkdown,
  createAutoPlanBaselineName,
  resolveReportRange,
  type PeriodPlanFactReport,
  type PeriodPlanReport,
  type PeriodReportKind,
  type PeriodReportRange,
} from "@/lib/reports/periodReports";
import {
  buildBottleneckAnalysis,
  type BottleneckMode,
  type BottleneckPastPeriodKind,
} from "@/lib/analytics/bottleneck";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import { getFsRequiredStart } from "@/lib/schedule/dependencyRules";
import { calculatePlannedResourceAllocation } from "@/lib/schedule/resourceAllocation";
import { calculateScenarioMetrics, type ScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { calculateResourceBasedSchedule, isScheduleOutdated } from "@/lib/scenarios/calculateResourceBasedSchedule";
import {
  isTaskCanonicalScheduleConsistent,
  syncTaskToCanonicalSchedule,
} from "@/lib/schedule/taskCanonical";
import { hasTaskPlannedDailyProfile } from "@/lib/schedule/segmentProfiles";
import { validateSchedule, autoFixScheduleErrors } from "@/lib/scenarios/validateSchedule";
import ProjectsList from "@/app/_components/ProjectsList";
import ScenarioComparisonCharts from "@/app/_components/ScenarioComparisonCharts";
import {
  buildScenarioComparisonRows,
  selectTopScenarioRows,
  type ScenarioComparisonRow,
  type TopMetric,
} from "@/lib/scenarios/comparisonAnalysis";
import {
  optimizeScenarioTeam,
  type OptimizationAction,
  type ScenarioOptimizationMode,
  type ScenarioOptimizationResult,
} from "@/lib/scenarios/optimizer";
import {
  getScenarioLineDefaultRate,
  getScenarioLineHoursPerUnit,
  getScenarioNormHoursPerTask,
  getScenarioLineRate,
  getScenarioLineTotalHours,
  getScenarioLineUnits,
} from "@/lib/scenarios/lineMath";
import {
  buildScenarioTransferDailyLoad,
  resolveScenarioTransferAssignmentUnits,
} from "@/lib/scenarios/transferUnits";
import {
  addCalendarDays,
  alignToTaskWorkingDayBackward,
  alignToTaskWorkingDayForward,
  alignToWorkingDayBackward,
  alignToWorkingDayForward,
  countTaskWorkingDaysBetween,
  formatDateKey,
  getTaskBreakDateSet,
  getTaskFinishDateByDuration,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
  isTaskWorkingDate,
  isWorkingDay,
  parseDateKey,
  shiftTaskWorkingDaysWithBreaks,
  shiftWorkingDays,
} from "@/lib/schedule/dates";
import {
  MAX_LEVELING_ALLOCATION_DAYS,
  MAX_LEVELING_ITERATIONS,
  clampTaskDurationForLeveling,
  createLevelingProgressState,
  evaluateLevelingProgress,
} from "@/lib/schedule/levelingGuard";
import {
  findEffectiveEntry,
  getCalendarDaySpanInclusive,
  normalizeToLocalMidnight,
} from "@/lib/dateUtils";
import {
  buildSegmentsAfterMove as buildSegmentsAfterMoveModel,
  buildSegmentsAfterSplitShift as buildSegmentsAfterSplitShiftModel,
  buildSegmentsFromWorkingDates as buildSegmentsFromWorkingDatesModel,
  buildTaskScheduleFromSegments as buildTaskScheduleFromSegmentsModel,
  calculateTaskProgressFromSegments,
  collectSegmentWorkingDates as collectSegmentWorkingDatesModel,
  deriveTaskStatusFromProgress,
  distributeSegmentStatusesByProgress,
  mergeOverlappingSegmentsFromIndex as mergeOverlappingSegmentsFromIndexModel,
  nextSegmentStatus,
  normalizeSegmentMetricValue,
  normalizeSegmentDuration as normalizeSegmentDurationModel,
  normalizeSegmentStatus,
  normalizeTaskSegments as normalizeTaskSegmentsModel,
  shiftSegmentsByDays as shiftSegmentsByDaysModel,
  getSegmentEndDate as getSegmentEndDateModel,
} from "@/lib/gantt/segments";
import { selectDropPreview } from "@/lib/gantt/dragPreview";
import { filterTasksForGantt } from "@/lib/gantt/filters";
import {
  MAX_HISTORY_ENTRIES_PER_SCOPE,
  applyHistoryEntryWithConflictSkip,
  buildSectionChanges,
  createEmptyModuleHistoryByScope,
  isEditableUndoTarget,
  resolveHistoryDirectionFromHotkey,
  resolveHistoryHotkeyPlatform,
  resolveHistoryScopeByTab,
  type HistoryDirection,
  type HistoryScope,
  type HistoryTab,
  type ModuleHistoryEntry,
} from "@/lib/history/moduleHistory";

const GANTT_EMPTY_GROUP_FILTER_ID = "__gantt_empty_group_filter__";
const GANTT_EMPTY_RESOURCE_FILTER_ID = "__gantt_empty_resource_filter__";

const hashStringFNV1a32 = (input: string): string => {
  // Deterministic, fast, good enough for cache invalidation.
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // hash *= 16777619 (FNV prime) with 32-bit overflow
    hash = (hash + (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

const safeDateToMs = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return new Date(value).getTime();
  if (typeof value === "string") return new Date(value).getTime();
  return Number.NaN;
};

const createScenarioCalcContextFingerprint = (context: {
  projectStartDate: Date;
  groups: { id: string }[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
}): string => {
  const canonical = {
    v: 2,
    projectStartMs: context.projectStartDate.getTime(),
    // Keep order: code uses groups[0] as a default group id.
    groups: context.groups.map(g => g.id),
    taskTypes: [...context.taskTypes]
      .map(tt => ({
        id: tt.id,
        name: tt.name,
        preferredRoleIds: [...tt.preferredRoleIds].sort(),
        defaultUnits: tt.defaultUnits ?? null,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    workNorms: [...context.workNorms]
      .map(wn => ({
        id: wn.id,
        taskTypeId: wn.taskTypeId,
        unitCount: wn.unitCount,
        unitName: wn.unitName,
        minutesPerUnit: wn.minutesPerUnit,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    resources: [...context.resources]
      .map(r => ({
        id: r.id,
        roleId: r.roleId ?? null,
        hourlyRate: r.hourlyRate,
        maxUnits: r.maxUnits,
        isActive: r.isActive,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    resourceLoads: [...context.resourceLoads]
      .map(entry => ({
        id: entry.id,
        resourceId: entry.resourceId,
        effectiveDateMs: safeDateToMs(entry.effectiveDate),
        maxUnits: entry.maxUnits,
      }))
      .sort((a, b) => {
        const byResource = a.resourceId.localeCompare(b.resourceId);
        if (byResource) return byResource;
        const at = Number.isFinite(a.effectiveDateMs) ? a.effectiveDateMs : 0;
        const bt = Number.isFinite(b.effectiveDateMs) ? b.effectiveDateMs : 0;
        if (at !== bt) return at - bt;
        return a.id.localeCompare(b.id);
      }),
    resourceCalendars: [...context.resourceCalendars]
      .map(cal => ({
        resourceId: cal.resourceId,
        workingDays: [...cal.workingDays].sort((a, b) => a - b),
        workingHoursPerDay: cal.workingHoursPerDay,
        exceptions: [...cal.exceptions]
          .map(ex => ({
            id: ex.id,
            startMs: safeDateToMs(ex.startDate),
            endMs: safeDateToMs(ex.endDate),
            type: ex.type,
            description: ex.description ?? null,
          }))
          .sort((a, b) => {
            const byId = a.id.localeCompare(b.id);
            if (byId) return byId;
            const at = Number.isFinite(a.startMs) ? a.startMs : 0;
            const bt = Number.isFinite(b.startMs) ? b.startMs : 0;
            return at - bt;
          }),
      }))
      .sort((a, b) => a.resourceId.localeCompare(b.resourceId)),
  };

  return `scenario-context|${hashStringFNV1a32(JSON.stringify(canonical))}`;
};

type TimeDoctorImportItem = {
  key: string;
  taskName: string;
  resourceId: string;
  resourceName: string;
  dateKeys: string[];
  totalHours: number;
  action: "create" | "update";
  groupName: string;
};

type TimeDoctorImportSkip = {
  taskName: string;
  resourceName: string;
  date: string;
  hours: string;
  reason: string;
};

type TimeDoctorImportNewResource = {
  id: string;
  sourceName: string;
  firstName: string;
  lastName: string;
  nickname: string;
  hourlyRate: number;
  maxUnits: number;
  roleId: string | null;
  color: string;
  matchedResourceId: string | null;
  matchCandidates: BudgetImportMatchCandidate[];
  nicknameAction: "update" | "keep";
};

type TimeDoctorCompletedResolution = "reopen" | "create-followup" | "keep-done";

type TimeDoctorCompletedConflict = {
  key: string;
  taskId: string;
  taskName: string;
  resourceId: string;
  resourceName: string;
  groupName: string;
  dateKeys: string[];
  totalHours: number;
  addedDaily: Record<string, number>;
  mergedDaily: Record<string, number>;
  resolution: TimeDoctorCompletedResolution;
};

type TimeDoctorImportPreview = {
  fileName: string;
  added: TimeDoctorImportItem[];
  skipped: TimeDoctorImportSkip[];
  nextTasksData: Task[];
  nextAssignments: TaskAssignment[];
  nextGroups: Group[];
  newResources: TimeDoctorImportNewResource[];
  completedConflicts: TimeDoctorCompletedConflict[];
};

type TimeDoctorImportStep = "tasks" | "staff" | "resolve";

type BudgetImportMatchCandidate = {
  id: string;
  label: string;
  kind: "exact" | "similar";
};

type BudgetImportPerson = {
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

type BudgetImportEntry = {
  key: string;
  taskName: string;
  personId: string;
  dateHours: Record<string, number>;
  totalHours: number;
};

type BudgetImportServiceEntry = {
  id: string;
  name: string;
  date: Date;
  amount: number;
};

type BudgetImportSkip = {
  row: number;
  taskName: string;
  personName: string;
  date: string;
  hours: string;
  reason: string;
};

type BudgetImportPreview = {
  fileName: string;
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

type CrewHistoryKind = "load" | "rate" | "payment";

type AppTab = HistoryTab;

type DictTab = "roles" | "team" | "taskTypes" | "epicTypes" | "services";

type CrewHistoryConfirm = {
  kind: CrewHistoryKind;
  mode: "update" | "delete" | "create";
  resourceId: string;
  entryId?: string;
  updates?: Partial<ResourceRateEntry | ResourceLoadEntry | ResourcePayment>;
  isBackdated: boolean;
};

type GroupDeleteAction = "delete" | "ungroup" | "move";

type TableSortDirection = "asc" | "desc";

type TableSortState = {
  key: string;
  direction: TableSortDirection;
} | null;

type TableFiltersState = Record<string, string>;

type TableColumn<T> = {
  key: string;
  label: string;
  align?: "left" | "center" | "right";
  getSortValue?: (row: T) => string | number | Date | null;
  getFilterValue?: (row: T) => string;
  render: (row: T) => React.ReactNode;
};

type AnalyticsMetricRow = {
  period: ReportingPeriod;
  hours: number;
  cost: number;
  averageRate: number;
  cycleWeekLabel: string;
  hasPlan: boolean;
};

type BudgetDetailRow = {
  assignment: TaskAssignment;
  task: Task;
  resource: Resource;
  date: Date;
  plannedHours: number;
  actualHours: number;
  plannedCost: number;
  actualCost: number;
  variance: number;
  groupOrder: number;
};

type ScenarioOptimizerDialogState = {
  scenarioId: string;
  scenarioName: string;
  mode: ScenarioOptimizationMode;
  result: ScenarioOptimizationResult | null;
  error: string | null;
};

// Константы для строгого выравнивания
const ROW_HEIGHT = 92;
const HEADER_HEIGHT = 48;
const TASK_NAME_WIDTH = 380;
const DAY_WIDTH = 100;
const TOTAL_DAYS = 20;
const BAR_HEIGHT = 24;
const HOURS_PER_DAY = 8;
const GROUP_TINT_ALPHA = 0.125;
const GANTT_LAYER_TIMELINE = 10;
const GANTT_LAYER_DEPENDENCIES = 8;
const GANTT_LAYER_LEFT_STICKY = 30;
const GANTT_LAYER_LEFT_STICKY_ACTIVE = 35;
const GANTT_LAYER_INSERT_OVERLAY = 36;
const GANTT_LAYER_HEADER = 50;
const GANTT_LAYER_HEADER_LEFT = 55;
const CALENDAR_WEEK_DAYS = ["Ср", "Чт", "Пт", "Сб", "Вс", "Пн", "Вт"];
const CALENDAR_WEEK_START = 3;
const MAX_RESOURCE_CALC_COMPLEXITY_SCORE = 8000;
const TIME_DOCTOR_PROJECT_NAME = "Разработка нового ББ";
const TIME_DOCTOR_GROUP_PREFIX = "TD";
const BUDGET_IMPORT_GROUP_NAME = "Загруженные данные";
const SERVICE_ROLE_KEYS = ["сервисы", "services"];
const SEGMENT_CLICK_DRAG_THRESHOLD_PX = 4;

const DAY_MS = 24 * 60 * 60 * 1000;
const mixHexWithWhite = (hex: string, alpha: number) => {
  const normalized = hex.trim().replace("#", "");
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const hexValue =
    normalized.length === 3
      ? normalized
          .split("")
          .map(ch => ch + ch)
          .join("")
      : normalized;
  if (!/^[0-9a-fA-F]{6}$/.test(hexValue)) return hex;
  const r = parseInt(hexValue.slice(0, 2), 16);
  const g = parseInt(hexValue.slice(2, 4), 16);
  const b = parseInt(hexValue.slice(4, 6), 16);
  const mixedR = Math.round(255 * (1 - safeAlpha) + r * safeAlpha);
  const mixedG = Math.round(255 * (1 - safeAlpha) + g * safeAlpha);
  const mixedB = Math.round(255 * (1 - safeAlpha) + b * safeAlpha);
  return `rgb(${mixedR}, ${mixedG}, ${mixedB})`;
};
const normalizeSingleAssignments = (nextAssignments: TaskAssignment[]) => {
  const lastIndexByTask = new Map<string, number>();
  nextAssignments.forEach((assignment, index) => {
    lastIndexByTask.set(assignment.taskId, index);
  });
  return nextAssignments.filter(
    (assignment, index) => lastIndexByTask.get(assignment.taskId) === index
  );
};
// formatDateKey / parseDateKey are imported from "@/lib/schedule/dates"
const normalizeTextValue = (value: string) => value.trim().replace(/\s+/g, " ");
const normalizeLookupKey = (value: string) => normalizeTextValue(value).toLowerCase();
const TASK_GROUP_MAP_SOURCE = taskGroupMap as Record<string, string>;
const TASK_GROUP_NAME_BY_TASK_KEY = new Map<string, string>();
Object.entries(TASK_GROUP_MAP_SOURCE).forEach(([taskName, groupName]) => {
  const key = normalizeLookupKey(taskName);
  if (!key) return;
  TASK_GROUP_NAME_BY_TASK_KEY.set(key, groupName);
});
const getMappedGroupName = (taskName: string) => {
  const key = normalizeLookupKey(taskName);
  if (!key) return null;
  return TASK_GROUP_NAME_BY_TASK_KEY.get(key) ?? null;
};
const roundHoursValue = (value: number, precision = 2) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};
const parseTimeDoctorDate = (value: string): Date | null => {
  const raw = normalizeTextValue(value);
  const parts = raw.split(/[./-]/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [firstPart, secondPart, thirdPart] = parts;
  const first = Number(firstPart);
  const second = Number(secondPart);
  const third = Number(thirdPart);
  if (!first || !second || !third || [first, second, third].some(part => Number.isNaN(part))) return null;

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
    } else if (raw.includes("/")) {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }
  }

  const date = new Date(year, month - 1, day);
  const isValidDate =
    !isNaN(date.getTime()) &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
  if (!isValidDate) return null;
  return date;
};
const parseTimeDoctorDuration = (value: string): number | null => {
  const raw = normalizeTextValue(value);
  const parts = raw.split(":").map(Number);
  if (parts.length < 2 || parts.some(part => isNaN(part))) return null;
  const [hours, minutes, seconds = 0] = parts;
  if (hours < 0 || minutes < 0 || seconds < 0) return null;
  const total = hours + minutes / 60 + seconds / 3600;
  if (total <= 0) return null;
  const rounded = roundHoursValue(total, 4);
  return rounded > 0 ? rounded : null;
};
const parseBudgetDate = (value: string): Date | null => {
  const raw = normalizeTextValue(value);
  const parts = raw.split(/[./-]/).filter(Boolean);
  if (parts.length !== 3) return null;
  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const yearPart = Number(parts[2]);
  if (!day || !month || isNaN(yearPart)) return null;
  const year = yearPart < 100 ? 2000 + yearPart : yearPart;
  const date = new Date(year, month - 1, day);
  if (isNaN(date.getTime())) return null;
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
};
const parseBudgetRate = (value: string): number | null => {
  const raw = normalizeTextValue(value);
  if (!raw) return null;
  const normalized = raw.replace(/[^\d,.-]/g, "").replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};
const getBudgetSkipSuggestion = (reason: string) => {
  switch (reason) {
    case "Неполная строка CSV":
      return "Заполните дату, задачу, сотрудника, часы и ставку. Роль можно оставить пустой.";
    case "Некорректная дата":
      return "Используйте формат ДД.ММ.ГГГГ (разделители ., / или -).";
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
const detectCsvDelimiter = (line: string) => {
  const counts = [
    { char: ";", count: (line.match(/;/g) || []).length },
    { char: ",", count: (line.match(/,/g) || []).length },
    { char: "\t", count: (line.match(/\t/g) || []).length },
  ];
  return counts.sort((a, b) => b.count - a.count)[0].char;
};
const parseCsvLine = (line: string, delimiter: string) => {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === "\"") {
      if (inQuotes && line[i + 1] === "\"") {
        current += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
};
const parseCsvText = (text: string) => {
  const cleanedText = text.replace(/\uFEFF/g, "");
  const rawLines = cleanedText.split(/\r?\n/);
  const lines: string[] = [];
  let currentLine = "";
  let inQuotes = false;
  rawLines.forEach(rawLine => {
    if (currentLine.length > 0) {
      currentLine += "\n";
    }
    currentLine += rawLine;
    for (let i = 0; i < rawLine.length; i += 1) {
      const char = rawLine[i];
      if (char === "\"") {
        if (inQuotes && rawLine[i + 1] === "\"") {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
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
  return lines.map(line => parseCsvLine(line, delimiter));
};
const normalizeHeaderCell = (value: string) => normalizeLookupKey(value).replace(/[^a-zа-я0-9]+/g, " ");
const findHeaderIndex = (header: string[], markers: string[]) =>
  header.findIndex(cell => markers.some(marker => cell.includes(marker)));
const getBudgetHeaderIndexes = (headerRow: string[]) => {
  const header = headerRow.map(normalizeHeaderCell);
  const rateIndex = findHeaderIndex(header, ["ставка", "rate"]);
  const amountIndex = findHeaderIndex(header, ["сумма", "amount", "стоимость", "cost"]);
  return {
    dateIndex: findHeaderIndex(header, ["последний день отчетной недели", "дата", "date"]),
    taskIndex: findHeaderIndex(header, ["задача", "task"]),
    nameIndex: findHeaderIndex(header, ["имя", "сотрудник", "пользователь", "user"]),
    roleIndex: findHeaderIndex(header, ["роль", "role"]),
    hoursIndex: findHeaderIndex(header, ["часы", "время", "time", "hours"]),
    rateIndex,
    amountIndex,
  };
};
const isBudgetCsv = (rows: string[][]) => {
  if (rows.length === 0) return false;
  const header = rows[0].map(normalizeHeaderCell);
  const markers = ["последний день отчетной недели", "задача", "имя", "роль", "часы", "ставка", "сумма", "amount"];
  const score = markers.filter(marker => header.some(cell => cell.includes(marker))).length;
  return score >= 3;
};
// Scheduling helpers + calculateSchedule moved to "@/lib/schedule/*"

function ProjectApp() {
  const initialSnapshotRef = useRef<ProjectSnapshot | null>(null);
  if (!initialSnapshotRef.current) {
    initialSnapshotRef.current = createInitialSnapshot();
  }
  const initialSnapshot = initialSnapshotRef.current;
  const defaultNicknameByKey = useMemo(() => {
    const map = new Map<string, string>();
    initialSnapshot.resources.forEach(resource => {
      const nickname = (resource.nickname || "").trim();
      if (!nickname) return;
      const key = normalizeLookupKey(`${resource.firstName} ${resource.lastName}`);
      if (key) {
        map.set(key, nickname);
      }
    });
    return map;
  }, [initialSnapshot]);
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const projectId = useMemo(() => {
    const value = searchParams.get("projectId");
    if (value && value.trim().length > 0) return value.trim();

    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const normalizedPath =
      basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname;
    const segments = normalizedPath.split("/").filter(Boolean);
    if (segments[0] === "p" && segments[1]) {
      try {
        return decodeURIComponent(segments[1]);
      } catch {
        return segments[1];
      }
    }

    return "default";
  }, [pathname, searchParams]);
  const isNewProject = searchParams.get("new") === "1";
  const newProjectNameParam = useMemo(() => {
    const value = searchParams.get("name");
    return value ? value.trim() : "";
  }, [searchParams]);

  // Группы по умолчанию
  const [groups, setGroups] = useState<Group[]>(initialSnapshot.groups);

  // Справочники ролей, типов задач и нормативов
  const [roles, setRoles] = useState<Role[]>(initialSnapshot.roles);

  const [taskTypes, setTaskTypes] = useState<TaskType[]>(initialSnapshot.taskTypes);

  const [workNorms, setWorkNorms] = useState<WorkNorm[]>(initialSnapshot.workNorms);

  const [epicTemplates, setEpicTemplates] = useState<EpicTemplate[]>(
    initialSnapshot.epicTemplates ?? []
  );

  // Сотрудники и назначения
  const [resources, setResources] = useState<Resource[]>(initialSnapshot.resources);

  const [resourceRates, setResourceRates] = useState<ResourceRateEntry[]>(initialSnapshot.resourceRates);
  const [resourceLoads, setResourceLoads] = useState<ResourceLoadEntry[]>(
    initialSnapshot.resourceLoads || []
  );
  const [resourcePayments, setResourcePayments] = useState<ResourcePayment[]>(initialSnapshot.resourcePayments);
  const [serviceExpenses, setServiceExpenses] = useState<ServiceExpense[]>(
    initialSnapshot.serviceExpenses || []
  );

  const [assignments, setAssignments] = useState<TaskAssignment[]>(initialSnapshot.assignments);

  const [resourceCalendars, setResourceCalendars] = useState<ResourceCalendar[]>(initialSnapshot.resourceCalendars);

  const [reportingPeriods, setReportingPeriods] = useState<ReportingPeriod[]>(
    initialSnapshot.reportingPeriods?.length ? initialSnapshot.reportingPeriods : createReportingPeriods()
  );

  const activeResources = useMemo(
    () => resources.filter(resource => resource.isActive !== false),
    [resources]
  );

  // Начальные данные задач (без вычисленных дат)
  const [tasksData, setTasksData] = useState<Task[]>(initialSnapshot.tasksData);

  // Дата начала проекта (теперь редактируемая)
  const [projectStartDate, setProjectStartDate] = useState<Date>(initialSnapshot.projectStartDate);

  // Название проекта (редактируемое)
  const [projectName, setProjectName] = useState<string>(initialSnapshot.projectName);
  const [editingProjectName, setEditingProjectName] = useState(false);
  const [isStateReady, setIsStateReady] = useState(false);
  const [isProjectArchived, setIsProjectArchived] = useState(false);

  const hasLoadedRemoteStateRef = useRef(false);
  const autosaveSessionRef = useRef(0);
  const autosaveSeededRef = useRef(0);
  const autosaveEnabledRef = useRef(false);
  const isSavingRef = useRef(false);
  const flushTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingChangesRef = useRef<ProjectChangesInput | null>(null);
  const prevProjectMetaRef = useRef<{ name: string; startDate: string | null } | null>(null);
  const previousEntitiesRef = useRef({
    tasks: new Map<string, string>(),
    groups: new Map<string, string>(),
    roles: new Map<string, string>(),
    taskTypes: new Map<string, string>(),
    workNorms: new Map<string, string>(),
    resources: new Map<string, string>(),
    resourceRates: new Map<string, string>(),
    resourceLoads: new Map<string, string>(),
    resourcePayments: new Map<string, string>(),
    serviceExpenses: new Map<string, string>(),
    assignments: new Map<string, string>(),
    resourceCalendars: new Map<string, string>(),
    reportingPeriods: new Map<string, string>(),
    epicTemplates: new Map<string, string>(),
  });

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [loadDialogOpen, setLoadDialogOpen] = useState(false);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState("");
  const [newProjectNameDraft, setNewProjectNameDraft] = useState("");
  const [savedStates, setSavedStates] = useState<SavedStateSummary[]>([]);
  const [savedStateDateFilter, setSavedStateDateFilter] = useState("");
  // Plan baselines (Plan-vs-Fact)
  const [planBaselines, setPlanBaselines] = useState<PlanBaselineSummary[]>([]);
  const [selectedPlanBaselineId, setSelectedPlanBaselineId] = useState<string>("");
  const [selectedPlanBaseline, setSelectedPlanBaseline] = useState<ProjectSnapshot | null>(null);
  const [planBaselineError, setPlanBaselineError] = useState<string | null>(null);
  const [planBaselineLoading, setPlanBaselineLoading] = useState(false);
  // Scenarios state
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [editingScenario, setEditingScenario] = useState<Scenario | null>(null);
  const [scenarioNameDraft, setScenarioNameDraft] = useState("");
  const [scenarioLines, setScenarioLines] = useState<ScenarioLine[]>([]);
  const [scenarioEpics, setScenarioEpics] = useState<ScenarioEpic[]>([]);
  const [scenarioStartDateDraft, setScenarioStartDateDraft] = useState<Date>(initialSnapshot.projectStartDate);
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>([]);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [scenarioUnfixableErrors, setScenarioUnfixableErrors] = useState<ScheduleValidationError[]>([]);
  const [scenarioEpicTemplateId, setScenarioEpicTemplateId] = useState<string>("");
  const [scenarioCalculatedSchedule, setScenarioCalculatedSchedule] = useState<import("@/lib/types").ScenarioCalculatedSchedule | null>(null);
  const [scenarioCalculating, setScenarioCalculating] = useState(false);
  const [scenarioDraftMetrics, setScenarioDraftMetrics] = useState<ScenarioMetrics>(() => ({
    totalHours: 0,
    totalCost: 0,
    hoursByRole: {},
    costByRole: {},
    forecastStart: new Date(initialSnapshot.projectStartDate),
    forecastFinish: new Date(initialSnapshot.projectStartDate),
    forecastDurationDays: 1,
    forecastCalendarDurationDays: 1,
  }));
  const [scenarioMetricsLoading, setScenarioMetricsLoading] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonData, setComparisonData] = useState<Array<{ scenario: Scenario; metrics: ScenarioMetrics }>>([]);
  const [comparisonBaselineScenarioId, setComparisonBaselineScenarioId] = useState<string>("");
  const [comparisonTopMetric, setComparisonTopMetric] = useState<TopMetric>("balance");
  const [comparisonExpandedRoleRows, setComparisonExpandedRoleRows] = useState<Record<string, boolean>>({});
  const [scenarioOptimizerDialog, setScenarioOptimizerDialog] = useState<ScenarioOptimizerDialogState | null>(null);
  const [scenarioOptimizerLoading, setScenarioOptimizerLoading] = useState(false);
  const scenarioMetricsWorkerRef = useRef<Worker | null>(null);
  const scenarioMetricsResolversRef = useRef(
    new Map<string, (results: Record<string, ScenarioMetrics>) => void>()
  );
  const scenarioMetricsLatestDraftRequestRef = useRef<string | null>(null);
  const scenarioMetricsCacheRef = useRef(new Map<string, { hash: string; metrics: ScenarioMetrics }>());

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const items: ProjectSummary[] = await listProjects();
      if (cancelled) return;
      const current = items.find(item => item.id === projectId) || null;
      setIsProjectArchived(Boolean(current?.archivedAt));
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [projectId]);


  const [loadFileError, setLoadFileError] = useState<string | null>(null);
  const [pendingLoadAction, setPendingLoadAction] = useState<{
    snapshot: ProjectSnapshot;
    source: "saved" | "file";
    label: string;
  } | null>(null);
  const [timeDoctorPreview, setTimeDoctorPreview] = useState<TimeDoctorImportPreview | null>(null);
  const [timeDoctorImportStep, setTimeDoctorImportStep] = useState<TimeDoctorImportStep>("tasks");
  const [timeDoctorSkippedOpenReasons, setTimeDoctorSkippedOpenReasons] = useState<Record<string, boolean>>({});
  const [budgetImportPreview, setBudgetImportPreview] = useState<BudgetImportPreview | null>(null);
  const [budgetImportStep, setBudgetImportStep] = useState<"dates" | "staff" | "summary">("dates");
  const [pastPeriodDataset, setPastPeriodDataset] = useState<PastPeriodDataset | null>(null);
  const [pastPeriodDatasetError, setPastPeriodDatasetError] = useState<string | null>(null);
  const timeDoctorFileInputRef = useRef<HTMLInputElement | null>(null);
  const budgetFileInputRef = useRef<HTMLInputElement | null>(null);
  const loadFileInputRef = useRef<HTMLInputElement | null>(null);
  const [crewHistoryConfirm, setCrewHistoryConfirm] = useState<CrewHistoryConfirm | null>(null);
  const [resourceDeletePrompt, setResourceDeletePrompt] = useState<{ resourceId: string } | null>(null);
  const [serviceExpenseDeletePrompt, setServiceExpenseDeletePrompt] = useState<{ expenseId: string } | null>(null);
  const [calendarExceptionDeletePrompt, setCalendarExceptionDeletePrompt] = useState<{
    resourceId: string;
    exceptionId: string;
  } | null>(null);
  const [scenarioCrewHistoryConfirm, setScenarioCrewHistoryConfirm] = useState<CrewHistoryConfirm | null>(null);
  const [scenarioResourceDeletePrompt, setScenarioResourceDeletePrompt] = useState<{ resourceId: string } | null>(
    null
  );
  const [scenarioCalendarExceptionDeletePrompt, setScenarioCalendarExceptionDeletePrompt] = useState<{
    resourceId: string;
    exceptionId: string;
  } | null>(null);

  // Состояние для отслеживания редактируемой длительности
  const [editingId, setEditingId] = useState<string | null>(null);
  
  // Состояние для отслеживания редактируемого названия
  const [editingNameId, setEditingNameId] = useState<string | null>(null);

  const [editingProgressId, setEditingProgressId] = useState<string | null>(null);
  const [progressInputValue, setProgressInputValue] = useState<string>("");
  
  // Состояние для отображения календаря
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [scenarioShowDatePicker, setScenarioShowDatePicker] = useState(false);
  const [taskDatePickerOpenId, setTaskDatePickerOpenId] = useState<string | null>(null);
  const datePickerRef = useRef<HTMLDivElement>(null);
  const datePickerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const scenarioDatePickerRef = useRef<HTMLDivElement>(null);
  const scenarioDatePickerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const taskDatePickerRef = useRef<HTMLDivElement>(null);
  const taskDateTriggerRefs = useRef(new Map<string, HTMLButtonElement | null>());

  const [teamIntervalStart, setTeamIntervalStart] = useState<Date | null>(initialSnapshot.projectStartDate);
  const [teamIntervalEnd, setTeamIntervalEnd] = useState<Date | null>(new Date());
  const [teamDatePickerOpen, setTeamDatePickerOpen] = useState<"start" | "end" | null>(null);
  const teamDatePickerRef = useRef<HTMLDivElement>(null);
  const teamDateTriggerRefs = useRef(new Map<"start" | "end", HTMLButtonElement | null>());

  const [rateDrafts, setRateDrafts] = useState<Record<string, { rate: string; date: string }>>({});
  const [loadDrafts, setLoadDrafts] = useState<Record<string, { load: string; date: string }>>({});
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, { amount: string; date: string }>>({});
  const [scenarioRateDrafts, setScenarioRateDrafts] = useState<Record<string, { rate: string; date: string }>>({});
  const [scenarioLoadDrafts, setScenarioLoadDrafts] = useState<Record<string, { load: string; date: string }>>({});
  const [scenarioPaymentDrafts, setScenarioPaymentDrafts] = useState<Record<string, { amount: string; date: string }>>(
    {}
  );

  // State для popup удаления
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [groupDeletePrompt, setGroupDeletePrompt] = useState<Group | null>(null);
  const [groupDeleteAction, setGroupDeleteAction] = useState<GroupDeleteAction>("delete");
  const [groupDeleteConfirmChecked, setGroupDeleteConfirmChecked] = useState(false);
  const [groupDeleteTargetId, setGroupDeleteTargetId] = useState("");

  // State для блокировки переноса по зависимостям
  const [moveBlockedInfo, setMoveBlockedInfo] = useState<{
    taskId: string;
    proposedStart: Date;
    reasons: TaskViolation[];
  } | null>(null);

  // State для предупреждения о перегрузке ресурса (мягкое - не блокирует)
  const [resourceOverloadWarning, setResourceOverloadWarning] = useState<{
    taskId: string;
    proposedStart: Date;
    details: Array<{ resourceId: string; name: string; requiredHours: number; availableHours: number }>;
    pendingChanges: Partial<Pick<Task, "startDate" | "duration" | "constraintType" | "constraintDate" | "breakDates" | "manualWorkingDates">>;
  } | null>(null);

  // State для подтверждения переноса цепочки
  const [chainMovePrompt, setChainMovePrompt] = useState<{
    taskId: string;
    changes: Partial<
      Pick<Task, "startDate" | "duration" | "constraintType" | "constraintDate" | "breakDates" | "manualWorkingDates">
    >;
    mode: "move" | "resize-start" | "resize-end" | "manual-start" | "manual-duration";
    deltaDays: number;
  } | null>(null);

  // State для подтверждения переноса сценария в проект
  const [scenarioToProjectConfirm, setScenarioToProjectConfirm] = useState<{
    scenarioId: string;
    scenarioName: string;
    saveAsPlan: boolean;
  } | null>(null);
  const [scenarioToProjectConfirmChecked, setScenarioToProjectConfirmChecked] = useState(false);

  // State для popup нарушений зависимостей
  const [violationsPopupOpenId, setViolationsPopupOpenId] = useState<string | null>(null);
  const violationsPopupRef = useRef<HTMLDivElement>(null);
  const violationsTriggerRefs = useRef(new Map<string, HTMLButtonElement | null>());

  const [epicInsertPrompt, setEpicInsertPrompt] = useState<{
    position: { top: number; left: number };
    groupId: string;
    afterTaskId: string | null;
    templateId: string;
    lessonNumberDraft: string;
    error: string | null;
  } | null>(null);
  const epicInsertPromptRef = useRef<HTMLDivElement>(null);

  // State для dropdown зависимостей
  const [dependencyDropdownOpen, setDependencyDropdownOpen] = useState<string | null>(null);
  const [dependencySearchValue, setDependencySearchValue] = useState("");
  const dependencyDropdownRef = useRef<HTMLDivElement>(null);
  const dependencyTriggerRefs = useRef(new Map<string, HTMLButtonElement | null>());

  // State для редактирования групп
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);


  const [draggedGroupId, setDraggedGroupId] = useState<string | null>(null);
  const [groupDropTarget, setGroupDropTarget] = useState<{
    groupId: string;
    position: "before" | "after";
  } | null>(null);

  // State для drag-and-drop
  const [draggedTask, setDraggedTask] = useState<Task | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    taskId: string | null;
    position: 'before' | 'after' | 'child' | 'group';
    groupId?: string;
  } | null>(null);
  const [draggedScenarioLineId, setDraggedScenarioLineId] = useState<string | null>(null);
  const [scenarioDropTarget, setScenarioDropTarget] = useState<{
    lineId: string;
    position: "before" | "after";
  } | null>(null);
  const [ganttDragState, setGanttDragState] = useState<{
    taskId: string;
    mode: "segment-move" | "segment-split";
    segmentIndex: number;
    splitOffset?: number;
    pointerDayOffset?: number;
    startClientX: number;
    startClientY: number;
    startPointerDayIndex: number;
    timelineLeft: number;
    originalSegments: TaskSegment[];
    originalManualWorkingDates: string[];
  } | null>(null);
  const [ganttInteraction, setGanttInteraction] = useState<{
    taskId: string;
    mode: 'move' | 'resize-start' | 'resize-end';
    segmentIndex?: number;
    startClientX: number;
    startClientY: number;
    startPointerDayIndex: number;
    timelineLeft: number;
    originStartDate: Date;
    originDuration: number;
    originBreakDates: string[];
    originManualWorkingDates: string[];
  } | null>(null);
  const [ganttPreview, setGanttPreview] = useState<{
    taskId: string;
    startDate: Date;
    duration: number;
    breakDates: string[];
    manualWorkingDates: string[];
  } | null>(null);
  const [segmentDragPreview, setSegmentDragPreview] = useState<{
    taskId: string;
    segments: TaskSegment[];
    manualWorkingDates: string[];
  } | null>(null);
  const [segmentOverlapPrompt, setSegmentOverlapPrompt] = useState<{
    taskId: string;
    originalSegments: TaskSegment[];
    proposedSegments: TaskSegment[];
    movedIndex: number;
    deltaDays: number;
  } | null>(null);
  const [segmentEditor, setSegmentEditor] = useState<{
    taskId: string;
    segmentIndex: number;
    top: number;
    left: number;
    draftStartDate: string;
    draftLoadHours: string;
    draftUnitCount: string;
    error: string | null;
  } | null>(null);
  const [expandedTaskSegments, setExpandedTaskSegments] = useState<string[]>([]);
  const ganttScrollRef = useRef<HTMLDivElement>(null);
  const ganttTimelineStartRef = useRef<HTMLDivElement>(null);
  const segmentEditorRef = useRef<HTMLDivElement>(null);
  const segmentClickCandidateRef = useRef<{
    taskId: string;
    segmentIndex: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const ganttDragMovedRef = useRef(false);
  const ganttInteractionMovedRef = useRef(false);
  const isAltPressedRef = useRef(false);
  const ganttPreviewRef = useRef<{
    taskId: string;
    startDate: Date;
    duration: number;
    breakDates: string[];
    manualWorkingDates: string[];
  } | null>(null);
  const panStateRef = useRef<{
    startX: number;
    startScrollLeft: number;
    lastDelta: number;
    rafId: number | null;
  } | null>(null);
  const visibleRangeRafRef = useRef<number | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isAltPressed, setIsAltPressed] = useState(false);
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  useEffect(() => {
    isAltPressedRef.current = isAltPressed;
  }, [isAltPressed]);
  useEffect(() => {
    ganttPreviewRef.current = ganttPreview;
  }, [ganttPreview]);

  // State для редактирования ограничений дат
  const [constraintDropdownOpen, setConstraintDropdownOpen] = useState<string | null>(null);
  const constraintDropdownRef = useRef<HTMLDivElement>(null);
  const constraintTriggerRefs = useRef(new Map<string, HTMLButtonElement | null>());

  // State для назначения сотрудников
  const [assigneeDropdownOpen, setAssigneeDropdownOpen] = useState<string | null>(null);
  const assigneeDropdownRef = useRef<HTMLDivElement>(null);
  const assigneeTriggerRefs = useRef(new Map<string, HTMLButtonElement | null>());

  const [ganttResourceFilterOpen, setGanttResourceFilterOpen] = useState(false);
  const [ganttGroupFilterIds, setGanttGroupFilterIds] = useState<string[]>([]);
  const [ganttGroupFilterDraftIds, setGanttGroupFilterDraftIds] = useState<string[]>([]);
  const [ganttGroupFilterImplicitAll, setGanttGroupFilterImplicitAll] = useState(true);
  const [ganttGroupFilterDraftImplicitAll, setGanttGroupFilterDraftImplicitAll] = useState(true);
  const [ganttResourceFilterIds, setGanttResourceFilterIds] = useState<string[]>([]);
  const [ganttResourceFilterDraftIds, setGanttResourceFilterDraftIds] = useState<string[]>([]);
  const [ganttResourceFilterImplicitAll, setGanttResourceFilterImplicitAll] = useState(true);
  const [ganttResourceFilterDraftImplicitAll, setGanttResourceFilterDraftImplicitAll] = useState(true);
  const [ganttIncludeUnassigned, setGanttIncludeUnassigned] = useState(false);
  const [ganttIncludeUnassignedDraft, setGanttIncludeUnassignedDraft] = useState(false);

  // Панели управления
  const [activeTab, setActiveTab] = useState<AppTab>("gantt");
  const [dictTab, setDictTab] = useState<DictTab>("roles");
  // Фильтры для вкладки "Задачи"
  const [taskFilters, setTaskFilters] = useState<{
    name: string;
    groupId: string;
    status: string;
    taskTypeId: string;
  }>({ name: "", groupId: "", status: "", taskTypeId: "" });
  const [epicTemplateToCreateId, setEpicTemplateToCreateId] = useState<string>(
    initialSnapshot.epicTemplates?.[0]?.id ?? ""
  );
  const [epicLessonNumberDraft, setEpicLessonNumberDraft] = useState<string>("");
  const [epicCreateError, setEpicCreateError] = useState<string | null>(null);
  const [expandedResourceId, setExpandedResourceId] = useState<string | null>(null);
  const [resourceHistoryOpen, setResourceHistoryOpen] = useState<{
    resourceId: string;
    type: "load" | "rate" | "payment";
  } | null>(null);
  const [scenarioResourceHistoryOpen, setScenarioResourceHistoryOpen] = useState<{
    resourceId: string;
    type: CrewHistoryKind;
  } | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [inactiveHeatmapExpanded, setInactiveHeatmapExpanded] = useState(false);
  const [analyticsRoleIds, setAnalyticsRoleIds] = useState<string[]>([]);
  const [analyticsResourceIds, setAnalyticsResourceIds] = useState<string[]>([]);
  const [analyticsIntervalStart, setAnalyticsIntervalStart] = useState<Date | null>(
    initialSnapshot.projectStartDate
  );
  const [analyticsIntervalEnd, setAnalyticsIntervalEnd] = useState<Date | null>(
    initialSnapshot.projectStartDate
  );
  const [analyticsIntervalIsDefault, setAnalyticsIntervalIsDefault] = useState(true);
  const [analyticsDatePickerOpen, setAnalyticsDatePickerOpen] = useState<"start" | "end" | null>(null);
  const [analyticsDatePickerAnchor, setAnalyticsDatePickerAnchor] = useState<HTMLElement | null>(null);
  const analyticsDatePickerRef = useRef<HTMLDivElement>(null);
  const [analyticsRolePopupOpen, setAnalyticsRolePopupOpen] = useState(false);
  const [analyticsRoleDraftIds, setAnalyticsRoleDraftIds] = useState<string[]>([]);
  const [analyticsResourcePopupOpen, setAnalyticsResourcePopupOpen] = useState(false);
  const [analyticsResourceDraftIds, setAnalyticsResourceDraftIds] = useState<string[]>([]);
  const [tableSorts, setTableSorts] = useState<Record<string, TableSortState>>({
    analyticsCycles: null,
    analyticsWeeks: null,
    analyticsRoleCycles: null,
    analyticsRoleWeeks: null,
    analyticsResourceCycles: null,
    analyticsResourceWeeks: null,
    budgetAssignments: { key: "date", direction: "desc" },
  });
  const [tableFilters, setTableFilters] = useState<Record<string, TableFiltersState>>({
    analyticsCycles: {},
    analyticsWeeks: {},
    analyticsRoleCycles: {},
    analyticsRoleWeeks: {},
    analyticsResourceCycles: {},
    analyticsResourceWeeks: {},
    budgetAssignments: {},
  });

  const [planFactPeriodKind, setPlanFactPeriodKind] = useState<"week" | "cycle" | "quarter" | "year">("cycle");
  const [planFactDimension, setPlanFactDimension] = useState<PlanFactDimension>("resource");
  const [planFactMetric, setPlanFactMetric] = useState<"progress" | "load" | "budget">("budget");
  const [bottleneckMode, setBottleneckMode] = useState<BottleneckMode>("hybrid_forecast");
  const [bottleneckPastPeriodKind, setBottleneckPastPeriodKind] = useState<BottleneckPastPeriodKind>("cycle");
  const [bottleneckPastPeriodId, setBottleneckPastPeriodId] = useState<string>("");
  const [periodReportKind, setPeriodReportKind] = useState<PeriodReportKind>("cycle");
  const [periodReportDay, setPeriodReportDay] = useState(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  });
  const [periodReportPeriodId, setPeriodReportPeriodId] = useState<string>("");
  const [periodPlanReport, setPeriodPlanReport] = useState<PeriodPlanReport | null>(null);
  const [periodPlanFactReport, setPeriodPlanFactReport] = useState<PeriodPlanFactReport | null>(null);
  const [periodReportMarkdown, setPeriodReportMarkdown] = useState("");
  const [periodReportMarkdownTitle, setPeriodReportMarkdownTitle] = useState("");
  const [periodReportMarkdownOpen, setPeriodReportMarkdownOpen] = useState(false);
  const [periodReportLoading, setPeriodReportLoading] = useState(false);
  const [periodReportError, setPeriodReportError] = useState<string | null>(null);

  const mainTabs = [
    { id: "gantt", label: "Гант" },
    { id: "tasks", label: "Задачи" },
    { id: "dict", label: "Каталог" },
    { id: "budget", label: "Бюджет" },
    { id: "analytics", label: "Аналитика" },
  ] as const;

  const activeHistoryScope = useMemo<HistoryScope>(() => {
    return resolveHistoryScopeByTab(activeTab);
  }, [activeTab]);
  const historyHotkeyPlatform = useMemo(() => {
    if (typeof navigator === "undefined") return "other";
    return resolveHistoryHotkeyPlatform(navigator.platform);
  }, []);

  useEffect(() => {
    if (epicTemplates.length === 0) {
      if (epicTemplateToCreateId) {
        setEpicTemplateToCreateId("");
      }
      return;
    }
    const hasSelected = epicTemplates.some(template => template.id === epicTemplateToCreateId);
    if (!hasSelected) {
      setEpicTemplateToCreateId(epicTemplates[0].id);
    }
  }, [epicTemplates, epicTemplateToCreateId]);

  const cloneDate = (value?: Date | null) => (value ? new Date(value) : value ?? null);

  const cloneTask = (task: Task): Task => ({
    ...task,
    startDate: new Date(task.startDate),
    dependencies: task.dependencies.map(dep => ({ ...dep })),
    assignedResources: task.assignedResources ? [...task.assignedResources] : undefined,
    earlyStart: cloneDate(task.earlyStart) ?? undefined,
    earlyFinish: cloneDate(task.earlyFinish) ?? undefined,
    lateStart: cloneDate(task.lateStart) ?? undefined,
    lateFinish: cloneDate(task.lateFinish) ?? undefined,
    constraintDate: cloneDate(task.constraintDate),
    actualStart: cloneDate(task.actualStart),
    actualFinish: cloneDate(task.actualFinish),
    breakDates: task.breakDates ? [...task.breakDates] : undefined,
    manualWorkingDates: task.manualWorkingDates ? [...task.manualWorkingDates] : undefined,
    plannedDailyHours: task.plannedDailyHours ? { ...task.plannedDailyHours } : undefined,
    segments: task.segments
      ? task.segments.map(segment => ({
          ...segment,
          startDate: new Date(segment.startDate),
          status: normalizeSegmentStatus(segment.status),
        }))
      : undefined,
  });

  const cloneEpicTemplates = (templates: EpicTemplate[]) =>
    templates.map(template => ({
      ...template,
      tasks: template.tasks.map(task => ({ ...task })),
    }));

  const cloneResourceCalendars = (calendars: ResourceCalendar[]) =>
    calendars.map(calendar => ({
      ...calendar,
      exceptions: calendar.exceptions.map(exception => ({
        ...exception,
        startDate: new Date(exception.startDate),
        endDate: new Date(exception.endDate),
      })),
    }));

  const cloneResourceRates = (entries: ResourceRateEntry[]) =>
    entries.map(entry => ({
      ...entry,
      effectiveDate: new Date(entry.effectiveDate),
    }));

  const cloneResourceLoads = (entries: ResourceLoadEntry[]) =>
    entries.map(entry => ({
      ...entry,
      effectiveDate: new Date(entry.effectiveDate),
    }));

  const cloneResourcePayments = (payments: ResourcePayment[]) =>
    payments.map(payment => ({
      ...payment,
      date: new Date(payment.date),
    }));

  const cloneServiceExpenses = (expenses: ServiceExpense[]) =>
    expenses.map(expense => ({
      ...expense,
      date: new Date(expense.date),
      kind: expense.kind || "actual",
    }));

  const cloneReportingPeriods = (periods: ReportingPeriod[]) =>
    periods.map(period => ({
      ...period,
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
    }));

  const createSnapshot = useCallback((): ProjectSnapshot => ({
    tasksData: tasksData.map(cloneTask),
    groups: groups.map(group => ({ ...group })),
    roles: roles.map(role => ({ ...role })),
    taskTypes: taskTypes.map(taskType => ({ ...taskType, preferredRoleIds: [...taskType.preferredRoleIds] })),
    workNorms: workNorms.map(norm => ({ ...norm })),
    epicTemplates: cloneEpicTemplates(epicTemplates),
    resources: resources.map(resource => ({ ...resource })),
    resourceRates: cloneResourceRates(resourceRates),
    resourceLoads: cloneResourceLoads(resourceLoads),
    resourcePayments: cloneResourcePayments(resourcePayments),
    serviceExpenses: cloneServiceExpenses(serviceExpenses),
    assignments: assignments.map(assignment => ({
      ...assignment,
      actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
    })),
    resourceCalendars: cloneResourceCalendars(resourceCalendars),
    reportingPeriods: cloneReportingPeriods(reportingPeriods),
    projectStartDate: new Date(projectStartDate),
    projectName,
  }), [
    tasksData,
    groups,
    roles,
    taskTypes,
    workNorms,
    epicTemplates,
    cloneEpicTemplates,
    resources,
    resourceRates,
    resourceLoads,
    resourcePayments,
    serviceExpenses,
    assignments,
    resourceCalendars,
    reportingPeriods,
    projectStartDate,
    projectName,
  ]);

  const rolesWithSortOrder = useMemo(
    () => roles.map((role, index) => ({ ...role, sortOrder: index })),
    [roles]
  );

  const serializeForDiff = useCallback((value: unknown) => JSON.stringify(value), []);

  const buildAssignmentKey = useCallback(
    (assignment: TaskAssignment) => `${assignment.taskId}::${assignment.resourceId}`,
    []
  );

  const parseAssignmentKey = useCallback((key: string): AssignmentKey => {
    const [taskId, resourceId] = key.split("::");
    return { taskId, resourceId };
  }, []);

  const computeDiff = useCallback(
    <T, D>(
      items: T[],
      previousMap: Map<string, string>,
      getKey: (item: T) => string,
      mapDeleteKey: (key: string) => D,
      serialize: (item: T) => string
    ) => {
      const nextMap = new Map<string, string>();
      const upsert: T[] = [];
      items.forEach(item => {
        const key = getKey(item);
        const serialized = serialize(item);
        nextMap.set(key, serialized);
        if (previousMap.get(key) !== serialized) {
          upsert.push(item);
        }
      });
      const deletions: D[] = [];
      previousMap.forEach((_value, key) => {
        if (!nextMap.has(key)) {
          deletions.push(mapDeleteKey(key));
        }
      });
      previousMap.clear();
      nextMap.forEach((value, key) => previousMap.set(key, value));
      return { upsert, deletions };
    },
    []
  );

  const flushChanges = useCallback(async () => {
    if (isSavingRef.current) return;
    const pending = pendingChangesRef.current;
    if (!pending) return;
    pendingChangesRef.current = null;
    isSavingRef.current = true;
    await saveProjectChanges(pending, projectId);
    isSavingRef.current = false;
    if (pendingChangesRef.current && !flushTimeoutRef.current) {
      flushTimeoutRef.current = setTimeout(() => {
        flushTimeoutRef.current = null;
        void flushChanges();
      }, 200);
    }
  }, [projectId]);

  const scheduleFlush = useCallback(() => {
    if (flushTimeoutRef.current) return;
    flushTimeoutRef.current = setTimeout(() => {
      flushTimeoutRef.current = null;
      void flushChanges();
    }, 200);
  }, [flushChanges]);

  const queueProjectMetaSave = useCallback(() => {
    if (!autosaveEnabledRef.current) return;
    if (!pendingChangesRef.current) {
      pendingChangesRef.current = {
        project: { name: projectName, startDate: projectStartDate },
        changes: {},
      };
    } else {
      pendingChangesRef.current.project = { name: projectName, startDate: projectStartDate };
    }
    scheduleFlush();
  }, [projectName, projectStartDate, scheduleFlush]);

  const appendEntityChanges = useCallback(
    (
      key: keyof ProjectChangesInput["changes"],
      patch: { upsert?: unknown[]; delete?: unknown[] } | undefined
    ) => {
      if (!autosaveEnabledRef.current || !patch) return;
      const hasUpsert = Array.isArray(patch.upsert) && patch.upsert.length > 0;
      const hasDelete = Array.isArray(patch.delete) && patch.delete.length > 0;
      if (!hasUpsert && !hasDelete) return;
      if (!pendingChangesRef.current) {
        pendingChangesRef.current = {
          project: { name: projectName, startDate: projectStartDate },
          changes: {},
        };
      } else {
        pendingChangesRef.current.project = { name: projectName, startDate: projectStartDate };
      }
      const pendingChanges = pendingChangesRef.current.changes as Record<
        string,
        { upsert?: unknown[]; delete?: unknown[] } | undefined
      >;
      const currentPatch = pendingChanges[key];
      if (!currentPatch) {
        pendingChanges[key] = {
          ...(hasUpsert ? { upsert: patch.upsert } : {}),
          ...(hasDelete ? { delete: patch.delete } : {}),
        };
      } else {
        if (hasUpsert) {
          currentPatch.upsert = [...(currentPatch.upsert ?? []), ...(patch.upsert ?? [])];
        }
        if (hasDelete) {
          currentPatch.delete = [...(currentPatch.delete ?? []), ...(patch.delete ?? [])];
        }
      }
      scheduleFlush();
    },
    [projectName, projectStartDate, scheduleFlush]
  );

  const seedPreviousEntities = useCallback(() => {
    const previous = previousEntitiesRef.current;
    previous.tasks.clear();
    tasksData.forEach(task => previous.tasks.set(task.id, serializeForDiff(task)));
    previous.groups.clear();
    groups.forEach(group => previous.groups.set(group.id, serializeForDiff(group)));
    previous.roles.clear();
    rolesWithSortOrder.forEach(role => previous.roles.set(role.id, serializeForDiff(role)));
    previous.taskTypes.clear();
    taskTypes.forEach(type => previous.taskTypes.set(type.id, serializeForDiff(type)));
    previous.workNorms.clear();
    workNorms.forEach(norm => previous.workNorms.set(norm.id, serializeForDiff(norm)));
    previous.resources.clear();
    resources.forEach(resource => previous.resources.set(resource.id, serializeForDiff(resource)));
    previous.resourceRates.clear();
    resourceRates.forEach(entry => previous.resourceRates.set(entry.id, serializeForDiff(entry)));
    previous.resourceLoads.clear();
    resourceLoads.forEach(entry => previous.resourceLoads.set(entry.id, serializeForDiff(entry)));
    previous.resourcePayments.clear();
    resourcePayments.forEach(payment => previous.resourcePayments.set(payment.id, serializeForDiff(payment)));
    previous.serviceExpenses.clear();
    serviceExpenses.forEach(expense => previous.serviceExpenses.set(expense.id, serializeForDiff(expense)));
    previous.assignments.clear();
    assignments.forEach(assignment =>
      previous.assignments.set(buildAssignmentKey(assignment), serializeForDiff(assignment))
    );
    previous.resourceCalendars.clear();
    resourceCalendars.forEach(calendar =>
      previous.resourceCalendars.set(calendar.resourceId, serializeForDiff(calendar))
    );
    previous.reportingPeriods.clear();
    reportingPeriods.forEach(period => previous.reportingPeriods.set(period.id, serializeForDiff(period)));
    previous.epicTemplates.clear();
    epicTemplates.forEach(template => previous.epicTemplates.set(template.id, serializeForDiff(template)));
  }, [
    assignments,
    buildAssignmentKey,
    epicTemplates,
    groups,
    reportingPeriods,
    resourceCalendars,
    resourceLoads,
    resourcePayments,
    resourceRates,
    resources,
    rolesWithSortOrder,
    serializeForDiff,
    serviceExpenses,
    taskTypes,
    tasksData,
    workNorms,
  ]);

  const historyRef = useRef<Record<HistoryScope, { past: ModuleHistoryEntry[]; future: ModuleHistoryEntry[] }>>(
    createEmptyModuleHistoryByScope()
  );
  const historySnapshotRef = useRef<ProjectSnapshot | null>(null);
  const isApplyingHistoryRef = useRef(false);

  const resetModuleHistory = useCallback(() => {
    historyRef.current = createEmptyModuleHistoryByScope();
    historySnapshotRef.current = null;
    isApplyingHistoryRef.current = false;
  }, []);

  const buildDefaultTaskTypes = () =>
    DEFAULT_TASK_TYPES.map(taskType => ({
      ...taskType,
      preferredRoleIds: [...taskType.preferredRoleIds],
    }));

  const buildDefaultWorkNorms = () => DEFAULT_WORK_NORMS.map(norm => ({ ...norm }));

  const buildDefaultEpicTemplates = () => cloneEpicTemplates(DEFAULT_EPIC_TEMPLATES);

  const calculateWorkHoursFromNorm = (task: Task, norm: WorkNorm | null) => {
    if (norm) {
      const units = task.workUnits ?? 1;
      if (units > 0) {
        return (units * norm.minutesPerUnit) / 60;
      }
    }
    if (typeof task.work === "number" && task.work > 0) {
      return task.work;
    }
    return 0;
  };

  const mergeTaskTypes = (current: TaskType[]) => {
    const next = current.map(taskType => ({
      ...taskType,
      preferredRoleIds: [...taskType.preferredRoleIds],
    }));
    const defaults = buildDefaultTaskTypes();
    defaults.forEach(defaultType => {
      const index = next.findIndex(taskType => taskType.id === defaultType.id);
      if (index >= 0) {
        next[index] = defaultType;
      } else {
        next.push(defaultType);
      }
    });
    return next;
  };

  const mergeWorkNorms = (current: WorkNorm[]) => {
    const next = current.map(norm => ({ ...norm }));
    const defaults = buildDefaultWorkNorms();
    defaults.forEach(defaultNorm => {
      const index = next.findIndex(norm => norm.taskTypeId === defaultNorm.taskTypeId);
      if (index >= 0) {
        next[index] = { ...defaultNorm, id: next[index].id };
      } else {
        next.push(defaultNorm);
      }
    });
    return next;
  };

  const mergeEpicTemplates = (current: EpicTemplate[]) => {
    const next = cloneEpicTemplates(current ?? []);
    const defaults = buildDefaultEpicTemplates();
    defaults.forEach(defaultTemplate => {
      if (!next.some(template => template.id === defaultTemplate.id)) {
        next.push(defaultTemplate);
      }
    });
    return next;
  };

  const lockCompletedTasksWork = (taskList: Task[], norms: WorkNorm[]) => {
    const normByTypeId = new Map(norms.map(norm => [norm.taskTypeId, norm]));
    return taskList.map(task => {
      if (task.status !== "done") return task;
      if (typeof task.work === "number" && task.work > 0) return task;
      const norm = task.taskTypeId ? normByTypeId.get(task.taskTypeId) ?? null : null;
      const work = calculateWorkHoursFromNorm(task, norm);
      if (work > 0) {
        return { ...task, work };
      }
      return task;
    });
  };

  const normalizeSnapshot = useCallback((snapshot: ProjectSnapshot): ProjectSnapshot => {
    const shouldApplyDefaults = snapshot.projectName === TIME_DOCTOR_PROJECT_NAME;
    const taskTypesNext = shouldApplyDefaults ? mergeTaskTypes(snapshot.taskTypes) : snapshot.taskTypes;
    const workNormsNext = shouldApplyDefaults ? mergeWorkNorms(snapshot.workNorms) : snapshot.workNorms;
    const epicTemplatesNext = shouldApplyDefaults
      ? mergeEpicTemplates(snapshot.epicTemplates ?? [])
      : cloneEpicTemplates(snapshot.epicTemplates ?? []);
    const tasksDataNext = lockCompletedTasksWork(snapshot.tasksData, workNormsNext).map(task => {
      const synced = syncTaskToCanonicalSchedule(task);
      return synced.task;
    });
    const resourcesNext = snapshot.resources.map(resource => {
      const nickname = (resource.nickname || "").trim();
      if (nickname) return resource;
      const key = normalizeLookupKey(`${resource.firstName} ${resource.lastName}`);
      const fallback = key ? defaultNicknameByKey.get(key) : undefined;
      return fallback ? { ...resource, nickname: fallback } : resource;
    });

    return {
      ...snapshot,
      taskTypes: taskTypesNext,
      workNorms: workNormsNext,
      epicTemplates: epicTemplatesNext,
      tasksData: tasksDataNext,
      resources: resourcesNext,
    };
  }, [
    cloneEpicTemplates,
    defaultNicknameByKey,
    lockCompletedTasksWork,
    mergeEpicTemplates,
    mergeTaskTypes,
    mergeWorkNorms,
  ]);

  const applySnapshot = useCallback((snapshot: ProjectSnapshot) => {
    const normalizedSnapshot = normalizeSnapshot(snapshot);
    setTasksData(normalizedSnapshot.tasksData.map(cloneTask));
    setGroups(normalizedSnapshot.groups.map(group => ({ ...group })));
    setRoles(normalizedSnapshot.roles.map(role => ({ ...role })));
    setTaskTypes(
      normalizedSnapshot.taskTypes.map(taskType => ({
        ...taskType,
        preferredRoleIds: [...taskType.preferredRoleIds],
      }))
    );
    setWorkNorms(normalizedSnapshot.workNorms.map(norm => ({ ...norm })));
    setEpicTemplates(cloneEpicTemplates(normalizedSnapshot.epicTemplates ?? []));
    setResources(
      normalizedSnapshot.resources.map(resource => ({
        ...resource,
        hourlyRate: resource.hourlyRate ?? 0,
        isActive: resource.isActive ?? true,
      }))
    );
    const fallbackRateEntries: ResourceRateEntry[] = normalizedSnapshot.resources.map(resource => ({
      id: `rate-${resource.id}-fallback`,
      resourceId: resource.id,
      effectiveDate: new Date(normalizedSnapshot.projectStartDate),
      hourlyRate: resource.hourlyRate ?? 0,
    }));
    const fallbackLoadEntries: ResourceLoadEntry[] = normalizedSnapshot.resources.map(resource => ({
      id: `load-${resource.id}-fallback`,
      resourceId: resource.id,
      effectiveDate: new Date(normalizedSnapshot.projectStartDate),
      maxUnits: resource.maxUnits ?? HOURS_PER_DAY * 5,
    }));
    setResourceRates(
      cloneResourceRates(
        normalizedSnapshot.resourceRates?.length ? normalizedSnapshot.resourceRates : fallbackRateEntries
      )
    );
    setResourceLoads(
      cloneResourceLoads(
        normalizedSnapshot.resourceLoads?.length ? normalizedSnapshot.resourceLoads : fallbackLoadEntries
      )
    );
    setResourcePayments(cloneResourcePayments(normalizedSnapshot.resourcePayments || []));
    setServiceExpenses(cloneServiceExpenses(normalizedSnapshot.serviceExpenses || []));
    const normalizedAssignments = normalizeSingleAssignments(
      normalizedSnapshot.assignments.map(assignment => ({
        ...assignment,
        actualHours: assignment.actualHours ?? 0,
        actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
      }))
    );
    setAssignments(normalizedAssignments);
    setResourceCalendars(cloneResourceCalendars(normalizedSnapshot.resourceCalendars));
    const nextReportingPeriods = normalizedSnapshot.reportingPeriods?.length
      ? normalizedSnapshot.reportingPeriods
      : createReportingPeriods();
    setReportingPeriods(cloneReportingPeriods(nextReportingPeriods));
    setProjectStartDate(new Date(normalizedSnapshot.projectStartDate));
    setProjectName(normalizedSnapshot.projectName);
  }, [normalizeSnapshot]);

  const applySnapshotWithHistoryReset = useCallback(
    (snapshot: ProjectSnapshot) => {
      resetModuleHistory();
      applySnapshot(snapshot);
    },
    [applySnapshot, resetModuleHistory]
  );

  const buildEmptySnapshot = useCallback(
    (name: string): ProjectSnapshot => {
      const now = new Date();

      return {
        tasksData: [],
        groups: [],
        roles: [],
        taskTypes: [],
        workNorms: [],
        epicTemplates: [],
        resources: [],
        resourceRates: [],
        resourceLoads: [],
        resourcePayments: [],
        serviceExpenses: [],
        assignments: [],
        resourceCalendars: [],
        reportingPeriods: createReportingPeriods(),
        projectStartDate: now,
        projectName: name || "Новый проект",
      };
    },
    [cloneEpicTemplates, initialSnapshot]
  );

  const applySnapshotRef = useRef(applySnapshot);
  const buildEmptySnapshotRef = useRef(buildEmptySnapshot);

  useEffect(() => {
    applySnapshotRef.current = applySnapshot;
    buildEmptySnapshotRef.current = buildEmptySnapshot;
  }, [applySnapshot, buildEmptySnapshot]);

  useEffect(() => {
    let isMounted = true;
    autosaveSessionRef.current += 1;
    autosaveEnabledRef.current = false;
    resetModuleHistory();
    pendingChangesRef.current = null;
    prevProjectMetaRef.current = null;
    if (flushTimeoutRef.current) {
      clearTimeout(flushTimeoutRef.current);
      flushTimeoutRef.current = null;
    }
    const previous = previousEntitiesRef.current;
    previous.tasks.clear();
    previous.groups.clear();
    previous.roles.clear();
    previous.taskTypes.clear();
    previous.workNorms.clear();
    previous.resources.clear();
    previous.resourceRates.clear();
    previous.resourceLoads.clear();
    previous.resourcePayments.clear();
    previous.serviceExpenses.clear();
    previous.assignments.clear();
    previous.resourceCalendars.clear();
    previous.reportingPeriods.clear();
    previous.epicTemplates.clear();
    hasLoadedRemoteStateRef.current = false;
    setIsStateReady(false);
    const loadState = async () => {
      const loaded = await loadProjectState(projectId);
      if (!isMounted) return;
      if (loaded) {
        hasLoadedRemoteStateRef.current = true;
        applySnapshotRef.current(loaded);
        setIsStateReady(true);
        return;
      }
      if (isNewProject) {
        applySnapshotRef.current(buildEmptySnapshotRef.current(newProjectNameParam));
      }
      setIsStateReady(true);
    };
    loadState();
    return () => {
      isMounted = false;
    };
  }, [isNewProject, newProjectNameParam, projectId, resetModuleHistory]);

  useEffect(() => {
    let isMounted = true;
    const loadDataset = async () => {
      const dataset = await loadPastPeriodDataset();
      if (!isMounted) return;
      setPastPeriodDataset(dataset);
      setPastPeriodDatasetError(
        dataset ? null : "Не удалось загрузить Dataset прошлых циклов (анализ и тех. список работ)."
      );
    };
    loadDataset();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isStateReady) return;
    if (autosaveSeededRef.current === autosaveSessionRef.current) return;
    if (hasLoadedRemoteStateRef.current) {
      seedPreviousEntities();
      prevProjectMetaRef.current = {
        name: projectName,
        startDate: projectStartDate.toISOString(),
      };
    } else {
      const previous = previousEntitiesRef.current;
      previous.tasks.clear();
      previous.groups.clear();
      previous.roles.clear();
      previous.taskTypes.clear();
      previous.workNorms.clear();
      previous.resources.clear();
      previous.resourceRates.clear();
      previous.resourceLoads.clear();
      previous.resourcePayments.clear();
      previous.serviceExpenses.clear();
      previous.assignments.clear();
      previous.resourceCalendars.clear();
      previous.reportingPeriods.clear();
      previous.epicTemplates.clear();
      prevProjectMetaRef.current = null;
    }
    autosaveEnabledRef.current = !isProjectArchived;
    autosaveSeededRef.current = autosaveSessionRef.current;
  }, [isProjectArchived, isStateReady, projectName, projectStartDate, seedPreviousEntities]);

  useEffect(() => {
    return () => {
      if (flushTimeoutRef.current) {
        clearTimeout(flushTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const startDate = projectStartDate.toISOString();
    const previous = prevProjectMetaRef.current;
    if (!previous || previous.name !== projectName || previous.startDate !== startDate) {
      prevProjectMetaRef.current = { name: projectName, startDate };
      queueProjectMetaSave();
    }
  }, [isStateReady, projectName, projectStartDate, queueProjectMetaSave]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      tasksData,
      previousEntitiesRef.current.tasks,
      task => task.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("tasks", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, serializeForDiff, tasksData]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      groups,
      previousEntitiesRef.current.groups,
      group => group.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("groups", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, groups, isStateReady, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      rolesWithSortOrder,
      previousEntitiesRef.current.roles,
      role => role.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("roles", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, rolesWithSortOrder, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      taskTypes,
      previousEntitiesRef.current.taskTypes,
      taskType => taskType.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("taskTypes", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, serializeForDiff, taskTypes]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      workNorms,
      previousEntitiesRef.current.workNorms,
      norm => norm.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("workNorms", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, serializeForDiff, workNorms]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      resources,
      previousEntitiesRef.current.resources,
      resource => resource.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("resources", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, resources, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      resourceRates,
      previousEntitiesRef.current.resourceRates,
      entry => entry.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("resourceRates", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, resourceRates, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      resourceLoads,
      previousEntitiesRef.current.resourceLoads,
      entry => entry.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("resourceLoads", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, resourceLoads, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      resourcePayments,
      previousEntitiesRef.current.resourcePayments,
      payment => payment.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("resourcePayments", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, resourcePayments, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      serviceExpenses,
      previousEntitiesRef.current.serviceExpenses,
      expense => expense.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("serviceExpenses", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, serializeForDiff, serviceExpenses]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      assignments,
      previousEntitiesRef.current.assignments,
      buildAssignmentKey,
      parseAssignmentKey,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("assignments", { upsert, delete: deletions });
    }
  }, [
    appendEntityChanges,
    assignments,
    buildAssignmentKey,
    computeDiff,
    isStateReady,
    parseAssignmentKey,
    serializeForDiff,
  ]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      resourceCalendars,
      previousEntitiesRef.current.resourceCalendars,
      calendar => calendar.resourceId,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("resourceCalendars", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, resourceCalendars, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      reportingPeriods,
      previousEntitiesRef.current.reportingPeriods,
      period => period.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("reportingPeriods", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, isStateReady, reportingPeriods, serializeForDiff]);

  useEffect(() => {
    if (!isStateReady || !autosaveEnabledRef.current) return;
    const { upsert, deletions } = computeDiff(
      epicTemplates,
      previousEntitiesRef.current.epicTemplates,
      template => template.id,
      key => key,
      serializeForDiff
    );
    if (upsert.length || deletions.length) {
      appendEntityChanges("epicTemplates", { upsert, delete: deletions });
    }
  }, [appendEntityChanges, computeDiff, epicTemplates, isStateReady, serializeForDiff]);

  useEffect(() => {
    if (roles.length === 0) {
      if (analyticsRoleIds.length > 0) {
        setAnalyticsRoleIds([]);
      }
      return;
    }
    const validRoleIds = analyticsRoleIds.filter(id => roles.some(role => role.id === id));
    if (validRoleIds.length === 0) {
      setAnalyticsRoleIds([roles[0].id]);
      return;
    }
    if (validRoleIds.length !== analyticsRoleIds.length) {
      setAnalyticsRoleIds(validRoleIds);
    }
  }, [analyticsRoleIds, roles]);

  useEffect(() => {
    if (resources.length === 0) {
      if (analyticsResourceIds.length > 0) {
        setAnalyticsResourceIds([]);
      }
      return;
    }
    const validResourceIds = analyticsResourceIds.filter(id =>
      resources.some(resource => resource.id === id)
    );
    if (validResourceIds.length === 0) {
      setAnalyticsResourceIds([resources[0].id]);
      return;
    }
    if (validResourceIds.length !== analyticsResourceIds.length) {
      setAnalyticsResourceIds(validResourceIds);
    }
  }, [analyticsResourceIds, resources]);

  useEffect(() => {
    setBottleneckPastPeriodId("");
  }, [bottleneckPastPeriodKind]);

  useEffect(() => {
    if (groups.length === 0) {
      if (ganttGroupFilterIds.length > 0) {
        setGanttGroupFilterIds([]);
      }
      if (ganttGroupFilterDraftIds.length > 0) {
        setGanttGroupFilterDraftIds([]);
      }
      if (!ganttGroupFilterImplicitAll) {
        setGanttGroupFilterImplicitAll(true);
      }
      if (!ganttGroupFilterDraftImplicitAll) {
        setGanttGroupFilterDraftImplicitAll(true);
      }
      return;
    }

    const validGroupIds = new Set(groups.map(group => group.id));
    const nextAppliedIds = ganttGroupFilterIds.filter(id => validGroupIds.has(id));
    if (nextAppliedIds.length !== ganttGroupFilterIds.length) {
      setGanttGroupFilterIds(nextAppliedIds);
    }

    const nextDraftIds = ganttGroupFilterDraftIds.filter(id => validGroupIds.has(id));
    if (nextDraftIds.length !== ganttGroupFilterDraftIds.length) {
      setGanttGroupFilterDraftIds(nextDraftIds);
    }
  }, [
    ganttGroupFilterDraftIds,
    ganttGroupFilterDraftImplicitAll,
    ganttGroupFilterIds,
    ganttGroupFilterImplicitAll,
    groups,
  ]);

  useEffect(() => {
    if (resources.length === 0) {
      if (ganttResourceFilterIds.length > 0) {
        setGanttResourceFilterIds([]);
      }
      if (ganttResourceFilterDraftIds.length > 0) {
        setGanttResourceFilterDraftIds([]);
      }
      if (!ganttResourceFilterImplicitAll) {
        setGanttResourceFilterImplicitAll(true);
      }
      if (!ganttResourceFilterDraftImplicitAll) {
        setGanttResourceFilterDraftImplicitAll(true);
      }
      if (ganttIncludeUnassigned) {
        setGanttIncludeUnassigned(false);
      }
      if (ganttIncludeUnassignedDraft) {
        setGanttIncludeUnassignedDraft(false);
      }
      return;
    }

    const validResourceIds = new Set(resources.map(resource => resource.id));
    const nextAppliedIds = ganttResourceFilterIds.filter(id => validResourceIds.has(id));
    if (nextAppliedIds.length !== ganttResourceFilterIds.length) {
      setGanttResourceFilterIds(nextAppliedIds);
    }

    const nextDraftIds = ganttResourceFilterDraftIds.filter(id => validResourceIds.has(id));
    if (nextDraftIds.length !== ganttResourceFilterDraftIds.length) {
      setGanttResourceFilterDraftIds(nextDraftIds);
    }
  }, [
    ganttIncludeUnassigned,
    ganttIncludeUnassignedDraft,
    ganttResourceFilterDraftIds,
    ganttResourceFilterDraftImplicitAll,
    ganttResourceFilterIds,
    ganttResourceFilterImplicitAll,
    resources,
  ]);


  const getRoleById = (roleId: string | null) => roles.find(role => role.id === roleId) || null;
  const getRoleName = (roleId: string | null) => getRoleById(roleId)?.name || "Без роли";
  const getRoleColor = (roleId: string | null) => getRoleById(roleId)?.color || "#E5E7EB";


  const getTaskTypeById = (taskTypeId: string | null | undefined) =>
    taskTypes.find(taskType => taskType.id === taskTypeId) || null;

  const getWorkNormForTaskType = (taskTypeId: string | null | undefined) =>
    workNorms.find(norm => norm.taskTypeId === taskTypeId) || null;

  const getDefaultResourceForTaskType = (taskTypeId: string | null | undefined) => {
    const taskType = getTaskTypeById(taskTypeId ?? null);
    if (!taskType || taskType.preferredRoleIds.length === 0) return null;
    return activeResources.find(resource => taskType.preferredRoleIds.includes(resource.roleId ?? "")) || null;
  };

  const getResourceDisplayName = (resource: Resource) => {
    const firstName = resource.firstName?.trim();
    const lastInitial = resource.lastName?.trim().charAt(0);
    if (firstName && lastInitial) return `${firstName} ${lastInitial}.`;
    if (firstName) return firstName;
    if (resource.nickname) return resource.nickname;
    return "Без имени";
  };

  const getHeatmapResourceName = (resource: Resource) => {
    const firstName = resource.firstName?.trim() || "";
    const lastName = resource.lastName?.trim() || "";
    const fullName = `${firstName} ${lastName}`.trim();
    return fullName || getResourceDisplayName(resource);
  };

  const compareResourcesByLastName = (left: Resource, right: Resource) => {
    const byLastName = (left.lastName || "").trim().localeCompare((right.lastName || "").trim(), "ru", {
      sensitivity: "base",
    });
    if (byLastName !== 0) return byLastName;
    const byFirstName = (left.firstName || "").trim().localeCompare((right.firstName || "").trim(), "ru", {
      sensitivity: "base",
    });
    if (byFirstName !== 0) return byFirstName;
    return left.id.localeCompare(right.id, "ru", { sensitivity: "base" });
  };

  const refreshSavedStates = useCallback(async () => {
    const items = await listSavedStates(projectId);
    setSavedStates(items);
  }, [projectId]);

  const refreshPlanBaselines = useCallback(async () => {
    const items = await listPlanBaselines(projectId);
    setPlanBaselines(items);
    return items;
  }, [projectId]);

  const handleSelectPlanBaseline = (id: string) => {
    setPlanBaselineError(null);
    setSelectedPlanBaselineId(id);
  };

  const handleDeleteSelectedPlanBaseline = async () => {
    if (!selectedPlanBaselineId) return;
    const ok = await deletePlanBaseline(selectedPlanBaselineId, projectId);
    if (!ok) {
      setPlanBaselineError("Не удалось удалить план.");
      return;
    }
    setSelectedPlanBaselineId("");
    setSelectedPlanBaseline(null);
    await refreshPlanBaselines();
  };

  const renderReportRangeLabel = (range: PeriodReportRange | null) => {
    if (!range) return "—";
    return `${range.label} (${formatShortDateWithYear(range.startDate)} — ${formatShortDateWithYear(range.endDate)})`;
  };

  const setPeriodReportMarkdownState = (
    mode: "plan" | "plan-fact",
    range: PeriodReportRange,
    planReport: PeriodPlanReport | null,
    planFactReport: PeriodPlanFactReport | null
  ) => {
    const markdown = buildPeriodReportMarkdown({
      generatedAt: new Date(),
      mode,
      range,
      planReport,
      planFactReport,
    });
    setPeriodReportMarkdown(markdown);
    setPeriodReportMarkdownTitle(mode === "plan" ? `План периода ${range.label}` : `План-факт ${range.label}`);
    setPeriodReportMarkdownOpen(true);
  };

  const findLatestAutoPlanBaseline = (items: PlanBaselineSummary[], autoPrefix: string) => {
    return (
      items
        .filter(item => item.name.startsWith(autoPrefix))
        .slice()
        .sort((a, b) => {
          const at = Number.isFinite(new Date(a.createdAt).getTime()) ? new Date(a.createdAt).getTime() : 0;
          const bt = Number.isFinite(new Date(b.createdAt).getTime()) ? new Date(b.createdAt).getTime() : 0;
          if (at !== bt) return bt - at;
          return b.id.localeCompare(a.id, "ru", { sensitivity: "base" });
        })[0] || null
    );
  };

  const resolveBaselineForPeriodReport = async (range: PeriodReportRange): Promise<ProjectSnapshot | null> => {
    const autoPrefix = buildAutoPlanBaselinePrefix(range);
    let autoBaseline = findLatestAutoPlanBaseline(planBaselines, autoPrefix);
    if (!autoBaseline) {
      const refreshed = await refreshPlanBaselines();
      autoBaseline = findLatestAutoPlanBaseline(refreshed, autoPrefix);
    }

    if (autoBaseline) {
      const loadedAuto = await loadPlanBaseline(autoBaseline.id, projectId);
      if (loadedAuto) {
        setSelectedPlanBaselineId(autoBaseline.id);
        setSelectedPlanBaseline(loadedAuto);
        return loadedAuto;
      }
    }

    if (selectedPlanBaseline) {
      return selectedPlanBaseline;
    }

    if (selectedPlanBaselineId) {
      const loadedSelected = await loadPlanBaseline(selectedPlanBaselineId, projectId);
      if (loadedSelected) {
        setSelectedPlanBaseline(loadedSelected);
        return loadedSelected;
      }
    }

    return null;
  };

  const handleGeneratePeriodPlan = async () => {
    if (!selectedPeriodReportRange) {
      setPeriodReportError("Не удалось определить период отчета.");
      return;
    }

    setPeriodReportLoading(true);
    setPeriodReportError(null);
    try {
      const baselineName = createAutoPlanBaselineName(selectedPeriodReportRange);
      const created = await createPlanBaseline(baselineName, currentSnapshotForAnalytics, projectId);
      if (!created) {
        setPeriodReportError("Не удалось зафиксировать baseline для выбранного периода.");
        return;
      }

      setSelectedPlanBaselineId(created.id);
      setSelectedPlanBaseline(currentSnapshotForAnalytics);
      await refreshPlanBaselines();

      const planReport = buildPeriodPlanReport({
        baseline: currentSnapshotForAnalytics,
        range: selectedPeriodReportRange,
      });
      setPeriodPlanReport(planReport);
      setPeriodPlanFactReport(null);
      setPeriodReportMarkdownState("plan", selectedPeriodReportRange, planReport, null);
    } catch (error) {
      console.warn("Не удалось сформировать план периода.", error);
      setPeriodReportError("Не удалось сформировать план периода.");
    } finally {
      setPeriodReportLoading(false);
    }
  };

  const handleGeneratePeriodPlanFact = async () => {
    if (!selectedPeriodReportRange) {
      setPeriodReportError("Не удалось определить период отчета.");
      return;
    }

    setPeriodReportLoading(true);
    setPeriodReportError(null);
    try {
      const baselineSnapshot = await resolveBaselineForPeriodReport(selectedPeriodReportRange);
      if (!baselineSnapshot) {
        setPeriodReportError(
          "Не найден baseline для выбранного периода. Сначала сформируйте план периода или выберите baseline вручную."
        );
        return;
      }

      const planReport = buildPeriodPlanReport({
        baseline: baselineSnapshot,
        range: selectedPeriodReportRange,
      });
      const planFactReport = buildPeriodPlanFactReport({
        baseline: baselineSnapshot,
        current: currentSnapshotForAnalytics,
        range: selectedPeriodReportRange,
      });

      setPeriodPlanReport(planReport);
      setPeriodPlanFactReport(planFactReport);
      setPeriodReportMarkdownState("plan-fact", selectedPeriodReportRange, planReport, planFactReport);
    } catch (error) {
      console.warn("Не удалось сформировать план-факт отчёт.", error);
      setPeriodReportError("Не удалось сформировать план-факт отчёт.");
    } finally {
      setPeriodReportLoading(false);
    }
  };

  const handleCopyPeriodReportMarkdown = async () => {
    if (!periodReportMarkdown) {
      setPeriodReportError("Текст отчета пуст.");
      return;
    }
    try {
      await navigator.clipboard.writeText(periodReportMarkdown);
      setPeriodReportError(null);
    } catch (error) {
      console.warn("Не удалось скопировать текст отчета.", error);
      setPeriodReportError("Не удалось скопировать текст отчета в буфер обмена.");
    }
  };

  const handleDownloadPeriodReportMarkdown = () => {
    if (!periodReportMarkdown) {
      setPeriodReportError("Текст отчета пуст.");
      return;
    }
    const title = periodReportMarkdownTitle || "Period Report";
    const fileName = `${sanitizeFileName(title)}_${formatFileTimestamp(new Date())}.md`;
    const blob = new Blob([periodReportMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // ============ Scenario Management Functions ============
  const refreshScenarios = useCallback(async () => {
    const items = await listScenarios(projectId);
    setScenarios(items);
  }, [projectId]);

  useEffect(() => {
    if (activeTab !== "scenarios") return;
    refreshScenarios();
  }, [activeTab, refreshScenarios]);

  const normalizeScenarioLines = useCallback((lines: ScenarioLine[]) => {
    return lines.map((line, index) => {
      const prev = index > 0 ? lines[index - 1] : null;
      const dependenciesRaw: ScenarioDependency[] = Array.isArray(line.dependencies)
        ? (line.dependencies as ScenarioDependency[])
        : prev
        ? [{ predecessorLineId: prev.id, type: "FS", lag: 0 }]
        : [];
      // Scenario lag is not editable and must always be 0.
      const dependencies = dependenciesRaw.map(dep => ({ ...dep, lag: 0 }));
      return {
        ...line,
        units: Number.isFinite(line.units) ? Math.max(0, Math.round(line.units)) : 0,
        dependencies,
      };
    });
  }, []);

  const DEFAULT_SCENARIO_LOAD_HOURS = 40;

  // Миграция старых сценариев: hoursOverride -> customHoursPerUnit, rateOverride -> обновление каталога
  const migrateScenarioToNewFormat = useCallback(
    (lines: ScenarioLine[]): ScenarioLine[] => {
      return lines.map(line => {
        // Конвертируем старые поля в новые (если они есть в данных из БД)
        const legacyLine = line as any;
        let customHoursPerUnit = line.customHoursPerUnit;
        
        // Миграция hoursOverride -> customHoursPerUnit
        if (legacyLine.hoursOverride !== undefined && customHoursPerUnit === undefined) {
          customHoursPerUnit = legacyLine.hoursOverride;
        }
        
        // Очищаем assignments от deprecated полей loadHours/units
        const cleanedAssignments = line.assignments?.map(a => ({
          resourceId: a.resourceId,
        }));

        return {
          ...line,
          customHoursPerUnit,
          assignments: cleanedAssignments,
        };
      });
    },
    []
  );

  const cloneScenarioCatalog = useCallback((catalog: ScenarioCatalog): ScenarioCatalog => {
    return {
      roles: catalog.roles.map(role => ({ ...role })),
      taskTypes: catalog.taskTypes.map(taskType => ({
        ...taskType,
        preferredRoleIds: [...taskType.preferredRoleIds],
      })),
      workNorms: catalog.workNorms.map(norm => ({ ...norm })),
      resources: catalog.resources.map(resource => ({ ...resource })),
      resourceRates: (catalog.resourceRates || []).map(rate => ({
        ...rate,
        effectiveDate: new Date(rate.effectiveDate),
      })),
      resourceLoads: (catalog.resourceLoads || []).map(load => ({
        ...load,
        effectiveDate: new Date(load.effectiveDate),
      })),
      resourcePayments: (catalog.resourcePayments || []).map(payment => ({
        ...payment,
        date: new Date(payment.date),
      })),
      resourceCalendars: (catalog.resourceCalendars || []).map(calendar => ({
        ...calendar,
        workingDays: [...calendar.workingDays],
        exceptions: (calendar.exceptions || []).map(exception => ({
          ...exception,
          startDate: new Date(exception.startDate),
          endDate: new Date(exception.endDate),
        })),
      })),
    };
  }, []);

  // Получает текущее состояние каталога проекта для расчетов сценариев.
  // Единый источник данных: все сценарии используют этот каталог напрямую.
  const buildScenarioCatalogSnapshot = useCallback((): ScenarioCatalog => {
    return {
      roles: roles.map(role => ({ ...role })),
      taskTypes: taskTypes.map(taskType => ({
        ...taskType,
        preferredRoleIds: [...taskType.preferredRoleIds],
      })),
      workNorms: workNorms.map(norm => ({ ...norm })),
      resources: resources.map(resource => ({ ...resource })),
      resourceRates: resourceRates.map(rate => ({ ...rate })),
      resourceLoads: (resourceLoads || []).map(load => ({ ...load })),
      resourcePayments: (resourcePayments || []).map(payment => ({ ...payment })),
      resourceCalendars: resourceCalendars.map(calendar => ({
        ...calendar,
        workingDays: [...calendar.workingDays],
        exceptions: calendar.exceptions.map(exception => ({
          ...exception,
          startDate: new Date(exception.startDate),
          endDate: new Date(exception.endDate),
        })),
      })),
    };
  }, [resourceCalendars, resourceLoads, resourcePayments, resourceRates, resources, roles, taskTypes, workNorms]);

  // Мемоизированное представление каталога проекта.
  // Обновляется автоматически при изменении любых данных каталога.
  const scenarioCatalogView = useMemo(
    () => buildScenarioCatalogSnapshot(),
    [buildScenarioCatalogSnapshot]
  );

  const {
    roles: scenarioRolesView,
    taskTypes: scenarioTaskTypesView,
    workNorms: scenarioWorkNormsView,
    resources: scenarioResourcesView,
    resourceRates: scenarioResourceRatesView,
    resourceLoads: scenarioResourceLoadsView,
    resourcePayments: scenarioResourcePaymentsView,
    resourceCalendars: scenarioResourceCalendarsView,
  } = scenarioCatalogView;

  const getScenarioDefaultUnitsForTaskType = useCallback((taskTypeId: string): number => {
    if (!taskTypeId) return 0;
    const norm = scenarioWorkNormsView.find(item => item.taskTypeId === taskTypeId) ?? null;
    if (typeof norm?.unitCount === "number" && Number.isFinite(norm.unitCount) && norm.unitCount > 0) {
      return Math.max(1, Math.round(norm.unitCount));
    }
    const taskType = scenarioTaskTypesView.find(item => item.id === taskTypeId) ?? null;
    if (
      typeof taskType?.defaultUnits === "number" &&
      Number.isFinite(taskType.defaultUnits) &&
      taskType.defaultUnits > 0
    ) {
      return Math.max(1, Math.round(taskType.defaultUnits));
    }
    return 0;
  }, [scenarioTaskTypesView, scenarioWorkNormsView]);

  const handleCreateNewScenario = () => {
    setEditingScenario(null);
    setScenarioNameDraft("Новый сценарий");
    setScenarioStartDateDraft(new Date(projectStartDate));
    const createdAt = Date.now();
    const initialLines: ScenarioLine[] = [
      {
        id: `line-${createdAt}-0`,
        taskTypeId: "",
        title: "",
        units: 0,
        customHoursPerUnit: undefined,
        workNormId: undefined,
        dependencies: [],
        assignments: [],
      },
    ];
    setScenarioLines(initialLines);
    setScenarioEpics([]);
    setScenarioCalculatedSchedule(null);
    setScenarioError(null);
  };

  const handleEditScenario = async (scenarioId: string) => {
    const scenario = await getScenario(scenarioId, projectId);
    if (!scenario) {
      setScenarioError("Не удалось загрузить сценарий");
      return;
    }
    setEditingScenario(scenario);
    setScenarioNameDraft(scenario.name);
    setScenarioStartDateDraft(new Date(scenario.startDate ?? projectStartDate));
    const normalized = normalizeScenarioLines(scenario.lines);
    // Сценарии теперь используют каталог проекта (игнорируем scenario.catalog)
    // Мигрируем старые поля (hoursOverride, rateOverride, loadHours) в новый формат
    const migratedLines = migrateScenarioToNewFormat(normalized);
    setScenarioLines(migratedLines);
    // Реконструируем эпики из строк, если есть epicId
    const epicIdsInLines = new Set(migratedLines.filter(l => l.epicId).map(l => l.epicId!));
    const reconstructedEpics: ScenarioEpic[] = Array.from(epicIdsInLines).map(epicId => ({
      id: epicId,
      name: `Эпик`,
      isCollapsed: false,
    }));
    setScenarioEpics(reconstructedEpics);
    // Загружаем сохранённый расчёт (если есть)
    setScenarioCalculatedSchedule(scenario.calculatedSchedule ?? null);
    setScenarioError(null);
  };

  const handleSaveScenario = async () => {
    const name = scenarioNameDraft.trim();
    if (!name) {
      setScenarioError("Введите название сценария");
      return;
    }
    const filteredLines = scenarioLines.filter(line => line.units > 0 || line.customHoursPerUnit);
    if (filteredLines.length === 0) {
      setScenarioError("Добавьте хотя бы одну строку с данными");
      return;
    }
    // Scenario lag is not editable and must always be 0.
    const sanitizedLines: ScenarioLine[] = filteredLines.map(line => ({
      ...line,
      dependencies: (Array.isArray(line.dependencies) ? line.dependencies : []).map(dep => ({ ...dep, lag: 0 })),
    }));
    // Каталог больше не сохраняется в сценарий - сценарии используют каталог проекта
    let result: Scenario | null = null;
    if (editingScenario) {
      result = await updateScenario(
        editingScenario.id,
        name,
        sanitizedLines,
        scenarioStartDateDraft,
        undefined, // каталог не сохраняется
        projectId,
        scenarioCalculatedSchedule // сохраняем расчёт вместе со сценарием
      );
    } else {
      result = await createScenario(
        name,
        sanitizedLines,
        scenarioStartDateDraft,
        undefined, // каталог не сохраняется
        projectId,
        scenarioCalculatedSchedule // сохраняем расчёт вместе со сценарием
      );
    }
    if (result) {
      await refreshScenarios();
      setEditingScenario(null);
      setScenarioNameDraft("");
      setScenarioLines([]);
      setScenarioEpics([]);
      setScenarioCalculatedSchedule(null);
      setScenarioError(null);
    } else {
      setScenarioError("Не удалось сохранить сценарий");
    }
  };

  const handleDeleteScenario = async (scenarioId: string) => {
    const deleted = await deleteScenario(scenarioId, projectId);
    if (deleted) {
      await refreshScenarios();
      setSelectedScenarioIds(ids => ids.filter(id => id !== scenarioId));
    }
  };

  const handleCloneScenario = async (scenarioId: string) => {
    const result = await cloneScenario(scenarioId, undefined, projectId);
    if (result) {
      await refreshScenarios();
    }
  };

  const handleCancelScenarioEdit = () => {
    setEditingScenario(null);
    setScenarioNameDraft("");
    setScenarioLines([]);
    setScenarioEpics([]);
    setScenarioError(null);
  };

  const calculateScenarioScheduleInternal = useCallback((
    lines: ScenarioLine[],
    startDate: Date,
    projectCatalog: ScenarioCatalog
  ): { schedule: import("@/lib/types").ScenarioCalculatedSchedule; unfixableErrors: import("@/lib/types").ScheduleValidationError[] } | null => {
    const filteredLines = lines.filter(line => line.units > 0 || line.customHoursPerUnit);
    if (filteredLines.length === 0) return null;

    const scheduleContext = {
      projectStartDate: startDate,
      taskTypes: projectCatalog.taskTypes,
      workNorms: projectCatalog.workNorms,
      resources: projectCatalog.resources,
      resourceLoads: projectCatalog.resourceLoads,
      resourceCalendars: projectCatalog.resourceCalendars,
    };

    const initialSchedule = calculateResourceBasedSchedule(filteredLines, scheduleContext);
    const validationContext = {
      projectStartDate: startDate,
      projectDeadline: null as Date | null, // TODO: добавить поддержку дедлайна проекта
      resources: projectCatalog.resources,
      resourceLoads: projectCatalog.resourceLoads,
      resourceCalendars: projectCatalog.resourceCalendars,
    };

    const MAX_FIX_ITERATIONS = 50;
    let iteration = 0;
    let currentSlots = initialSchedule.slots;
    let unfixableErrors: import("@/lib/types").ScheduleValidationError[] = [];
    let lastValidationErrorsJson = "";
    let lastSlotsJson = "";

    while (iteration < MAX_FIX_ITERATIONS) {
      iteration++;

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
          validationContext
        );
        currentSlots = fixResult.slots;
        unfixableErrors = fixResult.remainingErrors;
        if (validationResult.fixableErrors.length === 0 || fixResult.remainingErrors.length === validationResult.errors.length) {
          break;
        }
      } else {
        unfixableErrors = validationResult.unfixableErrors;
        break;
      }
    }

    if (iteration >= MAX_FIX_ITERATIONS) {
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

    const formatDateKey = (date: Date): string => {
      const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    const calendarDays = getCalendarDaySpanInclusive(start, finishDate);

    const finalSchedule = {
      ...initialSchedule,
      slots: currentSlots,
      totalDurationDays: Math.max(1, workingDaysSet.size),
      totalCalendarDays: calendarDays,
      forecastFinish: formatDateKey(finishDate),
      unfixableErrors: unfixableErrors.length > 0 ? unfixableErrors : undefined,
    };

    return { schedule: finalSchedule, unfixableErrors };
  }, []);

  const handleCalculateScenarioSchedule = useCallback(() => {
    if (scenarioCalculating) return;
    setScenarioCalculating(true);
    setScenarioError(null);
    setScenarioUnfixableErrors([]);
    
    try {
      const projectCatalog = buildScenarioCatalogSnapshot();
      const computed = calculateScenarioScheduleInternal(scenarioLines, scenarioStartDateDraft, projectCatalog);
      if (!computed) {
        setScenarioError("Добавьте хотя бы одну строку с данными для расчёта");
        setScenarioCalculating(false);
        return;
      }
      setScenarioCalculatedSchedule(computed.schedule);
      if (computed.unfixableErrors.length > 0) {
        setScenarioUnfixableErrors(computed.unfixableErrors);
      }
    } catch (error) {
       
      console.error("Ошибка при расчёте сценария:", error);
      setScenarioError("Ошибка при расчёте расписания");
    } finally {
      setScenarioCalculating(false);
    }
  }, [scenarioLines, scenarioStartDateDraft, buildScenarioCatalogSnapshot, scenarioCalculating, scenarioEpics, calculateScenarioScheduleInternal]);

  // Проверяем, устарел ли расчёт (изменились входные данные)
  const isScenarioScheduleOutdated = useMemo(() => {
    const projectCatalog = buildScenarioCatalogSnapshot();
    return isScheduleOutdated(scenarioCalculatedSchedule, scenarioLines, scenarioStartDateDraft, {
      taskTypes: projectCatalog.taskTypes,
      workNorms: projectCatalog.workNorms,
      resources: projectCatalog.resources,
      resourceLoads: projectCatalog.resourceLoads,
      resourceCalendars: projectCatalog.resourceCalendars,
    });
  }, [scenarioCalculatedSchedule, scenarioLines, scenarioStartDateDraft, buildScenarioCatalogSnapshot]);

  const updateScenarioLine = (lineId: string, updates: Partial<ScenarioLine>) => {
    const nextUpdates = { ...updates };
    if (typeof updates.units === "number" && Number.isFinite(updates.units)) {
      nextUpdates.units = Math.max(0, Math.round(updates.units));
    }
    setScenarioLines(lines =>
      lines.map(line => (line.id === lineId ? { ...line, ...nextUpdates } : line))
    );
  };

  const updateScenarioEpicUnits = (epicId: string, units: number) => {
    const normalizedUnits = Number.isFinite(units) ? Math.max(0, Math.round(units)) : 0;
    setScenarioLines(lines =>
      lines.map(line => (line.epicId === epicId ? { ...line, units: normalizedUnits } : line))
    );
  };

  const createScenarioLine = (predecessorLineId: string | null): ScenarioLine => {
    const createdAt = Date.now();
    return {
      id: `line-${createdAt}-${Math.random().toString(36).slice(2, 8)}`,
      taskTypeId: "",
      title: "",
      units: 0,
      customHoursPerUnit: undefined,
      workNormId: undefined,
      dependencies: predecessorLineId ? [{ predecessorLineId, type: "FS", lag: 0 }] : [],
      assignments: [],
    };
  };

  const deleteScenarioLine = (lineId: string) => {
    setScenarioLines(prev => {
      const remaining = prev.filter(line => line.id !== lineId);
      // Clean dependencies referencing deleted line
      return remaining.map(line => {
        const deps = Array.isArray(line.dependencies) ? line.dependencies : [];
        const cleaned = deps.filter(dep => dep.predecessorLineId !== lineId);
        return cleaned.length === deps.length ? line : { ...line, dependencies: cleaned };
      });
    });
  };

  const insertScenarioLineAt = (afterLineId: string | null) => {
    setScenarioLines(prev => {
      const newLine = createScenarioLine(afterLineId);
      if (!afterLineId) return [newLine, ...prev];
      const index = prev.findIndex(line => line.id === afterLineId);
      if (index === -1) return [...prev, newLine];
      const next = [...prev];
      next.splice(index + 1, 0, newLine);
      return next;
    });
  };

  const addScenarioLine = () => {
    const last = scenarioLines.length > 0 ? scenarioLines[scenarioLines.length - 1] : null;
    insertScenarioLineAt(last?.id ?? null);
  };

  const addEpicTemplateToScenario = () => {
    if (!scenarioEpicTemplateId) return;
    const template = epicTemplates.find(t => t.id === scenarioEpicTemplateId);
    if (!template || template.tasks.length === 0) return;

    const epicId = `epic-${Date.now()}`;
    const baseTime = Date.now();

    // Создаём эпик
    const newEpic: ScenarioEpic = {
      id: epicId,
      name: template.name,
      templateId: template.id,
      isCollapsed: false,
    };

    // Создаём строки для эпика
    const newLines: ScenarioLine[] = [];
    let prevLineId: string | null = null;

    template.tasks.forEach((templateTask, index) => {
      const lineId = `line-${baseTime}-${index}`;
      const taskType = taskTypes.find(tt => tt.id === templateTask.taskTypeId);
      const defaultUnits = templateTask.taskTypeId
        ? getScenarioDefaultUnitsForTaskType(templateTask.taskTypeId)
        : 0;
      newLines.push({
        id: lineId,
        taskTypeId: templateTask.taskTypeId || "",
        title: templateTask.title || taskType?.name || "",
        units: defaultUnits > 0 ? defaultUnits : 1,
        customHoursPerUnit: undefined,
        workNormId: undefined,
        epicId, // Привязка к эпику
        dependencies: prevLineId ? [{ predecessorLineId: prevLineId, type: "FS", lag: 0 }] : [],
        assignments: [],
      });
      prevLineId = lineId;
    });

    setScenarioEpics(prev => [...prev, newEpic]);
    setScenarioLines(prev => [...prev, ...newLines]);
    setScenarioEpicTemplateId("");
  };

  const toggleScenarioEpicCollapse = (epicId: string) => {
    setScenarioEpics(prev =>
      prev.map(epic =>
        epic.id === epicId ? { ...epic, isCollapsed: !epic.isCollapsed } : epic
      )
    );
  };

  const deleteScenarioEpic = (epicId: string) => {
    // Удаляем эпик и все его строки
    setScenarioEpics(prev => prev.filter(epic => epic.id !== epicId));
    setScenarioLines(prev => {
      const remaining = prev.filter(line => line.epicId !== epicId);
      // Очищаем зависимости на удалённые строки
      const deletedIds = new Set(prev.filter(line => line.epicId === epicId).map(line => line.id));
      return remaining.map(line => {
        const deps = Array.isArray(line.dependencies) ? line.dependencies : [];
        const cleaned = deps.filter(dep => !deletedIds.has(dep.predecessorLineId));
        return cleaned.length === deps.length ? line : { ...line, dependencies: cleaned };
      });
    });
  };

  const renameScenarioEpic = (epicId: string, name: string) => {
    setScenarioEpics(prev =>
      prev.map(epic => (epic.id === epicId ? { ...epic, name } : epic))
    );
  };

  const moveScenarioLine = (lineId: string, targetLineId: string, position: "before" | "after") => {
    setScenarioLines(prev => {
      const fromIndex = prev.findIndex(line => line.id === lineId);
      const targetIndex = prev.findIndex(line => line.id === targetLineId);
      if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      let insertIndex = position === "before" ? targetIndex : targetIndex + 1;
      if (fromIndex < targetIndex) insertIndex -= 1;
      next.splice(insertIndex, 0, moved);
      return next;
    });
  };

  const handleScenarioDragStart = (event: React.DragEvent, lineId: string) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", lineId);
    setDraggedScenarioLineId(lineId);
  };

  const handleScenarioDragOver = (event: React.DragEvent, lineId: string) => {
    event.preventDefault();
    if (!draggedScenarioLineId || draggedScenarioLineId === lineId) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const position = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    setScenarioDropTarget({ lineId, position });
  };

  const handleScenarioDrop = (event: React.DragEvent) => {
    event.preventDefault();
    if (!draggedScenarioLineId || !scenarioDropTarget) return;
    moveScenarioLine(draggedScenarioLineId, scenarioDropTarget.lineId, scenarioDropTarget.position);
    setDraggedScenarioLineId(null);
    setScenarioDropTarget(null);
  };

  const handleScenarioDragEnd = () => {
    setDraggedScenarioLineId(null);
    setScenarioDropTarget(null);
  };

  const toggleScenarioSelection = (scenarioId: string) => {
    // Без ограничения на количество сценариев для сравнения
    setSelectedScenarioIds(ids =>
      ids.includes(scenarioId)
        ? ids.filter(id => id !== scenarioId)
        : [...ids, scenarioId]
    );
  };

  useEffect(() => {
    if (scenarioMetricsWorkerRef.current) return;
    const worker = new Worker(new URL("../workers/scenarioMetrics.worker.ts", import.meta.url));
    scenarioMetricsWorkerRef.current = worker;
    worker.onmessage = (event: MessageEvent<{ requestId: string; results: Record<string, ScenarioMetrics> }>) => {
      const resolver = scenarioMetricsResolversRef.current.get(event.data.requestId);
      if (!resolver) return;
      scenarioMetricsResolversRef.current.delete(event.data.requestId);
      resolver(event.data.results);
    };
    return () => {
      worker.terminate();
      scenarioMetricsWorkerRef.current = null;
      scenarioMetricsResolversRef.current.clear();
    };
  }, []);

  const buildScenarioCalcContext = useCallback(
    (startDate: Date, catalogOverride?: ScenarioCatalog | null) => {
      // Сценарии всегда используют проектный каталог; catalogOverride нужен для локального "what-if" пересчета.
      const catalog = catalogOverride ? cloneScenarioCatalog(catalogOverride) : buildScenarioCatalogSnapshot();
      return {
        projectStartDate: startDate,
        groups: groups.map(group => ({ id: group.id })),
        taskTypes: catalog.taskTypes,
        workNorms: catalog.workNorms,
        resources: catalog.resources,
        resourceLoads: catalog.resourceLoads,
        resourceCalendars: catalog.resourceCalendars,
      };
    },
    [buildScenarioCatalogSnapshot, cloneScenarioCatalog, groups]
  );

  const getScenarioCalcContextFingerprint = useCallback(
    (startDate: Date, catalogOverride?: ScenarioCatalog | null) =>
      createScenarioCalcContextFingerprint(buildScenarioCalcContext(startDate, catalogOverride)),
    [buildScenarioCalcContext]
  );

  const runScenarioMetrics = useCallback(
    async (
      items: Array<{ key: string; lines: ScenarioLine[] }>,
      startDate: Date,
      requestIdOverride?: string,
      catalogOverride?: ScenarioCatalog | null
    ): Promise<Record<string, ScenarioMetrics>> => {
      const context = buildScenarioCalcContext(startDate, catalogOverride);
      const worker = scenarioMetricsWorkerRef.current;
      const requestId =
        requestIdOverride ?? `scenario-metrics-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      if (!worker) {
        const fallback: Record<string, ScenarioMetrics> = {};
        items.forEach(item => {
          fallback[item.key] = calculateScenarioMetrics(item.lines, context);
        });
        return fallback;
      }

      return await new Promise(resolve => {
        scenarioMetricsResolversRef.current.set(requestId, resolve);
        worker.postMessage({ requestId, context, items });
      });
    },
    [buildScenarioCalcContext]
  );

  useEffect(() => {
    const requestId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    scenarioMetricsLatestDraftRequestRef.current = requestId;
    setScenarioMetricsLoading(true);
    const timer = setTimeout(() => {
      // Сценарии всегда используют каталог проекта
      const projectCatalog = buildScenarioCatalogSnapshot();
      runScenarioMetrics([{ key: "draft", lines: scenarioLines }], scenarioStartDateDraft, requestId, projectCatalog)
        .then(results => {
          if (scenarioMetricsLatestDraftRequestRef.current !== requestId) return;
          if (results.draft) {
            setScenarioDraftMetrics(results.draft);
          } else {
            setScenarioDraftMetrics({
              totalHours: 0,
              totalCost: 0,
              hoursByRole: {},
              costByRole: {},
              forecastStart: new Date(scenarioStartDateDraft),
              forecastFinish: new Date(scenarioStartDateDraft),
              forecastDurationDays: 1,
              forecastCalendarDurationDays: 1,
            });
          }
        })
        .finally(() => {
          if (scenarioMetricsLatestDraftRequestRef.current !== requestId) return;
          setScenarioMetricsLoading(false);
        });
    }, 150);
    return () => clearTimeout(timer);
  }, [
    buildScenarioCatalogSnapshot,
    runScenarioMetrics,
    scenarioLines,
    scenarioStartDateDraft,
  ]);

  const loadScenariosForComparison = useCallback(
    async (options?: { scenariosOverride?: Scenario[]; catalogOverride?: ScenarioCatalog | null }) => {
      if (selectedScenarioIds.length === 0) {
        setComparisonData([]);
        setComparisonLoading(false);
        return;
      }

      setComparisonLoading(true);
      try {
        const scenariosLoaded =
          options?.scenariosOverride ??
          ((await Promise.all(selectedScenarioIds.map(id => getScenario(id, projectId)))).filter(
            Boolean
          ) as Scenario[]);

        const emptyMetrics: ScenarioMetrics = {
          totalHours: 0,
          totalCost: 0,
          hoursByRole: {},
          costByRole: {},
          forecastStart: new Date(projectStartDate),
          forecastFinish: new Date(projectStartDate),
          forecastDurationDays: 1,
          forecastCalendarDurationDays: 1,
        };

        const groupsByContext = new Map<
          string,
          { startDate: Date; catalog: ScenarioCatalog; items: Array<{ key: string; lines: ScenarioLine[]; hash: string }> }
        >();
        const cachedMetricsById = new Map<string, ScenarioMetrics>();
        const comparisonCatalog = options?.catalogOverride
          ? cloneScenarioCatalog(options.catalogOverride)
          : buildScenarioCatalogSnapshot();

        scenariosLoaded.forEach(scenario => {
          const scenarioStartDate = new Date(scenario.startDate ?? projectStartDate);
          const normalizedLines = normalizeScenarioLines(scenario.lines);
          const contextFingerprint = getScenarioCalcContextFingerprint(scenarioStartDate, comparisonCatalog);
          const hash = `${contextFingerprint}|${JSON.stringify(normalizedLines)}`;
          const cached = scenarioMetricsCacheRef.current.get(scenario.id) || null;
          if (cached && cached.hash === hash) {
            cachedMetricsById.set(scenario.id, cached.metrics);
            return;
          }
          const bucket = groupsByContext.get(contextFingerprint) || {
            startDate: scenarioStartDate,
            catalog: comparisonCatalog,
            items: [],
          };
          bucket.items.push({ key: scenario.id, lines: normalizedLines, hash });
          groupsByContext.set(contextFingerprint, bucket);
        });

        const computedById: Record<string, ScenarioMetrics> = {};
        for (const bucket of groupsByContext.values()) {
          const requestId = `compare-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const computed = await runScenarioMetrics(
            bucket.items.map(item => ({ key: item.key, lines: item.lines })),
            bucket.startDate,
            requestId,
            bucket.catalog
          );
          bucket.items.forEach(item => {
            const metrics = computed[item.key];
            if (!metrics) return;
            scenarioMetricsCacheRef.current.set(item.key, { hash: item.hash, metrics });
            computedById[item.key] = metrics;
          });
        }

        const loaded: Array<{ scenario: Scenario; metrics: ScenarioMetrics }> = scenariosLoaded.map(scenario => {
          const computedMetrics = cachedMetricsById.get(scenario.id) || computedById[scenario.id] || emptyMetrics;
          const savedSchedule = scenario.calculatedSchedule;

          // Если есть сохранённый расчёт - используем его даты/рабочие дни (часы и стоимость берём из пересчёта).
          if (savedSchedule) {
            const metrics: ScenarioMetrics = {
              ...computedMetrics,
              forecastStart: new Date(savedSchedule.forecastStart),
              forecastFinish: new Date(savedSchedule.forecastFinish),
              forecastDurationDays: savedSchedule.totalDurationDays,
              forecastCalendarDurationDays: savedSchedule.totalCalendarDays,
            };
            return { scenario, metrics };
          }

          return { scenario, metrics: computedMetrics };
        });
        setComparisonData(loaded);
      } catch (error) {
        console.error("Ошибка загрузки сравнения сценариев:", error);
        setComparisonData([]);
      } finally {
        setComparisonLoading(false);
      }
    },
    [
      buildScenarioCatalogSnapshot,
      cloneScenarioCatalog,
      getScenarioCalcContextFingerprint,
      normalizeScenarioLines,
      projectId,
      projectStartDate,
      runScenarioMetrics,
      selectedScenarioIds,
    ]
  );

  useEffect(() => {
    if (activeTab !== "scenarios") return;
    const timer = setTimeout(() => {
      loadScenariosForComparison();
    }, 150);
    return () => clearTimeout(timer);
  }, [activeTab, loadScenariosForComparison, selectedScenarioIds]);

  useEffect(() => {
    if (comparisonData.length === 0) {
      setComparisonBaselineScenarioId("");
      setComparisonExpandedRoleRows({});
      return;
    }
    if (comparisonData.some(item => item.scenario.id === comparisonBaselineScenarioId)) return;
    setComparisonBaselineScenarioId(comparisonData[0].scenario.id);
  }, [comparisonBaselineScenarioId, comparisonData]);

  const comparisonRows = useMemo<ScenarioComparisonRow[]>(() => {
    if (comparisonData.length === 0) return [];
    return buildScenarioComparisonRows({
      items: comparisonData,
      catalog: scenarioCatalogView,
      serviceExpenses,
      projectStartDate,
      baselineScenarioId: comparisonBaselineScenarioId || null,
    });
  }, [
    comparisonBaselineScenarioId,
    comparisonData,
    projectStartDate,
    scenarioCatalogView,
    serviceExpenses,
  ]);

  const comparisonTopRows = useMemo(
    () => selectTopScenarioRows(comparisonRows, comparisonTopMetric, 2),
    [comparisonRows, comparisonTopMetric]
  );

  useEffect(() => {
    const validScenarioIds = new Set(comparisonRows.map(row => row.scenarioId));
    setComparisonExpandedRoleRows(prev => {
      const next: Record<string, boolean> = {};
      let changed = false;
      Object.entries(prev).forEach(([scenarioId, expanded]) => {
        if (!validScenarioIds.has(scenarioId)) {
          changed = true;
          return;
        }
        next[scenarioId] = expanded;
      });
      return changed ? next : prev;
    });
  }, [comparisonRows]);

  const evaluateScenarioOptimization = useCallback(
    (
      scenarioId: string,
      mode: ScenarioOptimizationMode
    ): { result: ScenarioOptimizationResult | null; error: string | null } => {
      const target = comparisonData.find(item => item.scenario.id === scenarioId) ?? null;
      if (!target) {
        return {
          result: null,
          error: "Сценарий не найден в текущем наборе сравнения.",
        };
      }
      try {
        const baselineRow =
          comparisonRows.find(row => row.scenarioId === comparisonBaselineScenarioId) ??
          comparisonRows[0] ??
          null;
        const result = optimizeScenarioTeam({
          scenario: target.scenario,
          projectStartDate,
          catalog: scenarioCatalogView,
          serviceExpenses,
          mode,
          baselineForBalance: baselineRow,
        });
        return { result, error: null };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Не удалось рассчитать оптимизацию.";
        return { result: null, error: message };
      }
    },
    [
      comparisonBaselineScenarioId,
      comparisonData,
      comparisonRows,
      projectStartDate,
      scenarioCatalogView,
      serviceExpenses,
    ]
  );

  const toggleComparisonRoleRow = (scenarioId: string) => {
    setComparisonExpandedRoleRows(prev => ({
      ...prev,
      [scenarioId]: !prev[scenarioId],
    }));
  };

  const openScenarioOptimizer = (scenarioId: string, scenarioName: string) => {
    setScenarioOptimizerLoading(true);
    const optimization = evaluateScenarioOptimization(scenarioId, "balance");
    setScenarioOptimizerDialog({
      scenarioId,
      scenarioName,
      mode: "balance",
      result: optimization.result,
      error: optimization.error,
    });
    setScenarioOptimizerLoading(false);
  };

  const runScenarioOptimizer = (mode: ScenarioOptimizationMode) => {
    if (!scenarioOptimizerDialog) return;
    setScenarioOptimizerLoading(true);
    const optimization = evaluateScenarioOptimization(scenarioOptimizerDialog.scenarioId, mode);
    setScenarioOptimizerDialog(prev =>
      prev
        ? {
            ...prev,
            mode,
            result: optimization.result,
            error: optimization.error,
          }
        : prev
    );
    setScenarioOptimizerLoading(false);
  };

  const applyScenarioOptimization = async () => {
    if (!scenarioOptimizerDialog?.result) return;
    const optimizationResult = scenarioOptimizerDialog.result;
    const targetScenario = comparisonData.find(item => item.scenario.id === scenarioOptimizerDialog.scenarioId)?.scenario;
    if (!targetScenario) {
      setScenarioOptimizerDialog(prev =>
        prev
          ? {
              ...prev,
              error: "Сценарий не найден для применения изменений.",
            }
          : prev
      );
      return;
    }

    const upsertById = <T extends { id: string }>(base: T[], patch: T[]): T[] => {
      if (patch.length === 0) return base.map(item => ({ ...item }));
      const next = base.map(item => ({ ...item }));
      patch.forEach(item => {
        const index = next.findIndex(existing => existing.id === item.id);
        if (index >= 0) {
          next[index] = { ...item };
          return;
        }
        next.push({ ...item });
      });
      return next;
    };

    const upsertCalendars = (
      base: ResourceCalendar[],
      patch: ResourceCalendar[]
    ): ResourceCalendar[] => {
      const next = base.map(calendar => ({
        ...calendar,
        workingDays: [...calendar.workingDays],
        exceptions: calendar.exceptions.map(exception => ({ ...exception })),
      }));
      patch.forEach(calendar => {
        const normalized = {
          ...calendar,
          workingDays: [...calendar.workingDays],
          exceptions: calendar.exceptions.map(exception => ({ ...exception })),
        };
        const index = next.findIndex(existing => existing.resourceId === calendar.resourceId);
        if (index >= 0) {
          next[index] = normalized;
          return;
        }
        next.push(normalized);
      });
      return next;
    };

    const nextResources = upsertById(resources, optimizationResult.applyPatch.resourcesUpsert);
    const nextResourceRates = upsertById(resourceRates, optimizationResult.applyPatch.resourceRatesUpsert);
    const nextResourceLoads = upsertById(resourceLoads, optimizationResult.applyPatch.resourceLoadsUpsert);
    const nextResourceCalendars = upsertCalendars(resourceCalendars, optimizationResult.applyPatch.resourceCalendarsUpsert);

    const assignmentByLineId = new Map(
      optimizationResult.applyPatch.lineAssignments.map(item => [item.lineId, item.resourceId] as const)
    );
    const nextScenarioLines = targetScenario.lines.map(line => {
      if (!assignmentByLineId.has(line.id)) return line;
      const nextResourceId = assignmentByLineId.get(line.id) ?? null;
      return {
        ...line,
        assignments: nextResourceId ? [{ resourceId: nextResourceId }] : [],
      };
    });

    const nextScenarioStartDate = new Date(targetScenario.startDate ?? projectStartDate);
    setScenarioOptimizerLoading(true);
    try {
      const updatedScenario = await updateScenario(
        targetScenario.id,
        targetScenario.name,
        nextScenarioLines,
        nextScenarioStartDate,
        undefined,
        projectId,
        null
      );
      if (!updatedScenario) {
        throw new Error("Не удалось сохранить обновленный сценарий.");
      }

      setResources(nextResources);
      setResourceRates(nextResourceRates);
      setResourceLoads(nextResourceLoads);
      setResourceCalendars(nextResourceCalendars);

      if (editingScenario?.id === updatedScenario.id) {
        setEditingScenario(updatedScenario);
        setScenarioLines(normalizeScenarioLines(updatedScenario.lines));
        setScenarioCalculatedSchedule(updatedScenario.calculatedSchedule ?? null);
      }

      const refreshedCatalog = cloneScenarioCatalog(scenarioCatalogView);
      refreshedCatalog.resources = nextResources.map(resource => ({ ...resource }));
      refreshedCatalog.resourceRates = nextResourceRates.map(entry => ({ ...entry }));
      refreshedCatalog.resourceLoads = nextResourceLoads.map(entry => ({ ...entry }));
      refreshedCatalog.resourceCalendars = nextResourceCalendars.map(calendar => ({
        ...calendar,
        workingDays: [...calendar.workingDays],
        exceptions: calendar.exceptions.map(exception => ({ ...exception })),
      }));

      const scenariosOverride = comparisonData.map(item =>
        item.scenario.id === updatedScenario.id
          ? {
              ...item.scenario,
              lines: nextScenarioLines,
              calculatedSchedule: null,
            }
          : item.scenario
      );

      await refreshScenarios();
      await loadScenariosForComparison({
        catalogOverride: refreshedCatalog,
        scenariosOverride,
      });
      setScenarioOptimizerDialog(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось применить рекомендации оптимизатора.";
      setScenarioOptimizerDialog(prev =>
        prev
          ? {
              ...prev,
              error: message,
            }
          : prev
      );
    } finally {
      setScenarioOptimizerLoading(false);
    }
  };

  const formatOptimizationAction = (action: OptimizationAction): string => {
    if (action.type === "load_change") {
      return `${action.resourceName}: загрузка ${roundScenarioNumber(action.from)} → ${roundScenarioNumber(action.to)} ч/нед`;
    }
    if (action.type === "add_hire") {
      return `${action.roleName}: нанять ${action.resourceName} (${formatMoney(action.hourlyRate)}/ч, ${roundScenarioNumber(action.loadHoursPerWeek)} ч/нед)`;
    }
    return `${action.roleName}: "${action.lineTitle}" - ${action.fromResourceName} -> ${action.toResourceName}`;
  };

  const convertScenarioToProject = async (
    scenarioId: string,
    options?: { saveAsPlan?: boolean }
  ) => {
    const scenario = await getScenario(scenarioId, projectId);
    if (!scenario) {
      setScenarioError("Не удалось загрузить сценарий для конвертации");
      return;
    }
    
    // Если конвертируется текущий редактируемый сценарий, используем свежий расчёт из React state
    // Это важно, потому что расчёт может быть выполнен, но ещё не сохранён в базу
    if (editingScenario?.id === scenarioId && scenarioCalculatedSchedule) {
      scenario.calculatedSchedule = scenarioCalculatedSchedule;
    }
    const scenarioStartDate = new Date(scenario.startDate ?? projectStartDate);

    // Сценарии всегда используют каталог проекта (не заменяем каталог проекта)
    const projectCatalog = buildScenarioCatalogSnapshot();
    const normalizedScenarioLines = normalizeScenarioLines(scenario.lines);
    const conversionScheduleResult = calculateScenarioScheduleInternal(
      normalizedScenarioLines,
      scenarioStartDate,
      projectCatalog
    );
    const conversionSchedule = conversionScheduleResult?.schedule ?? null;
    if (!conversionSchedule) {
      setScenarioError("Нет данных для создания задач");
      return;
    }
    const convertedProjectStartDate = conversionSchedule.forecastStart
      ? parseDateKey(conversionSchedule.forecastStart)
      : new Date(scenarioStartDate);

    const getCatalogResourceCalendar = (resourceId: string, referenceDate: Date = scenarioStartDate) => {
      const existing = projectCatalog.resourceCalendars.find(calendar => calendar.resourceId === resourceId);
      const resource = projectCatalog.resources.find(item => item.id === resourceId);
      const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
      let weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY * workingDays.length;
      const loadsForResource = projectCatalog.resourceLoads.filter(entry => entry.resourceId === resourceId);
      const matchedLoad = findEffectiveEntry(loadsForResource, referenceDate, entry => entry.effectiveDate);
      if (matchedLoad && typeof matchedLoad.maxUnits === "number") {
        weeklyHours = matchedLoad.maxUnits;
      }
      const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
      return {
        workingDays,
        workingHoursPerDay,
      };
    };
    // Каталог проекта не заменяется - сценарии используют текущий каталог проекта
    // Нормализация задач не требуется, т.к. каталог не меняется
    const normalizedTasks = tasksData;

    // Find or create a group for the new tasks
    const sortedGroups = [...groups].sort((a, b) => a.order - b.order);
    let targetGroup = sortedGroups[0];
    let groupsNext: Group[] = groups;
    if (!targetGroup) {
      const fallbackGroup: Group = {
        id: `group-${Date.now()}`,
        name: scenario.name,
        color: "#FFD200",
        isCollapsed: false,
        order: groups.length,
      };
      targetGroup = fallbackGroup;
      groupsNext = [...groups, fallbackGroup];
      setGroups(groupsNext);
    }

    const rootTasks = normalizedTasks.filter(task => task.groupId === targetGroup.id && task.parentId === null);
    let nextOrder = rootTasks.length > 0 ? Math.max(...rootTasks.map(task => task.order)) + 1 : 0;

    const baseId = Date.now();
    const newTasks: Task[] = [];
    const newAssignments: TaskAssignment[] = [];

    const linesToConvert = normalizedScenarioLines.filter(line => line.units > 0 || line.customHoursPerUnit);
    const unitTaskIdsByLineId = new Map<string, string[]>();
    const unitCountByLineId = new Map<string, number>();

    linesToConvert.forEach((line, index) => {
      const unitsRaw = getScenarioLineUnits(line);
      const unitCount = Math.max(1, Math.round(unitsRaw));
      unitCountByLineId.set(line.id, unitCount);
      const ids = Array.from({ length: unitCount }, (_, unitIdx) => `task-scenario-${baseId}-${index}-${unitIdx + 1}`);
      unitTaskIdsByLineId.set(line.id, ids);
    });

    // Используем рассчитанное расписание, если оно есть
    const calculatedSchedule = conversionSchedule;
    const slotsByLineAndUnit = new Map<string, import("@/lib/types").ScenarioCalculatedSlot>();
    if (calculatedSchedule?.slots) {
      calculatedSchedule.slots.forEach(slot => {
        const key = `${slot.lineId}-${slot.unitIndex}`;
        slotsByLineAndUnit.set(key, slot);
      });
    }

    const unitIndexes = Array.from(unitCountByLineId.values()).filter(count => count > 1);
    const maxUnitIndex = unitIndexes.length ? Math.max(...unitIndexes) : 0;
    const epicIdsByIndex = new Map<number, string>();

    const epicParentTasks: Task[] = [];
    for (let unitIndex = 1; unitIndex <= maxUnitIndex; unitIndex += 1) {
      const epicId = `epic-${baseId}-${unitIndex}`;
      epicIdsByIndex.set(unitIndex, epicId);
      epicParentTasks.push({
        id: epicId,
        name: `Эпик ${unitIndex}`,
        startDate: new Date(scenarioStartDate),
        duration: 1,
        dependencies: [],
        status: "todo",
        groupId: targetGroup.id,
        parentId: null,
        isParent: true,
        isCollapsed: false,
        level: 0,
        order: 0,
        taskTypeId: null,
        workUnits: undefined,
        work: undefined,
        assignedResources: [],
        constraintType: "ASAP",
        constraintDate: null,
        progress: 0,
        actualStart: null,
        actualFinish: null,
        breakDates: [],
        manualWorkingDates: [],
      });
    }

    const epicChildrenByIndex = new Map<number, Task[]>();
    const nonEpicTasks: Task[] = [];

    linesToConvert.forEach(line => {
      const taskType = projectCatalog.taskTypes.find(tt => tt.id === line.taskTypeId) ?? null;
      const norm = taskType ? projectCatalog.workNorms.find(wn => wn.taskTypeId === taskType.id) ?? null : null;
      const unitCount = unitCountByLineId.get(line.id) ?? 1;
      const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, projectCatalog.workNorms);
      if (hoursPerUnit <= 0) return;
      const resolvedWorkUnits =
        typeof norm?.unitCount === "number" && Number.isFinite(norm.unitCount) && norm.unitCount > 0
          ? norm.unitCount
          : typeof taskType?.defaultUnits === "number" && Number.isFinite(taskType.defaultUnits) && taskType.defaultUnits > 0
          ? taskType.defaultUnits
          : 1;

      const explicitAssignment = line.assignments?.[0] ?? null;
      const explicitResourceId = explicitAssignment?.resourceId ?? null;
      const defaultResourceId =
        taskType && taskType.preferredRoleIds.length > 0
          ? projectCatalog.resources.find(r => r.roleId === taskType.preferredRoleIds[0] && r.isActive)?.id ?? null
          : null;
      const resolvedResourceId = explicitResourceId || defaultResourceId;
      const scenarioCalendar = resolvedResourceId
        ? getCatalogResourceCalendar(resolvedResourceId, scenarioStartDate)
        : null;

      // Загрузка теперь берется из каталога (resourceLoads), а не из assignment.
      // По умолчанию оставляем 100%, но для рассчитанных слотов уточняем units ниже.
      const defaultAssignmentUnits = 100;

      const baseName = (line.title || "").trim() || taskType?.name || "Задача";
      const unitTaskIds = unitTaskIdsByLineId.get(line.id) || [];

      unitTaskIds.forEach((taskId, unitIndex) => {
        // Зависимости только внутри эпика (между разными типами задач)
        // Между одинаковыми типами задач из разных эпиков - нет зависимостей (ASAP)
        // Это позволяет сотруднику выполнять однотипные задачи из разных эпиков в один день
        const lineDeps = (line.dependencies || [])
          .filter(dep => dep.predecessorLineId && unitTaskIdsByLineId.has(dep.predecessorLineId))
          .map(dep => {
            const predecessorTasks = unitTaskIdsByLineId.get(dep.predecessorLineId) || [];
            if (predecessorTasks.length === 0) return null;
            const predIndex = Math.min(unitIndex + 1, predecessorTasks.length) - 1;
            return {
              predecessorId: predecessorTasks[predIndex],
              type: dep.type as DependencyType,
              lag: 0,
            };
          })
          .filter(Boolean) as Array<{ predecessorId: string; type: DependencyType; lag: number }>;

        // FS зависимости только внутри эпика (lineDeps), НЕ между эпиками
        const deps = [...lineDeps];

        let duration = Math.max(1, Math.ceil(hoursPerUnit / HOURS_PER_DAY));
        if (resolvedResourceId && scenarioCalendar) {
          const dailyCapacity = Math.max(0, (defaultAssignmentUnits / 100) * (scenarioCalendar.workingHoursPerDay || 0));
          if (dailyCapacity > 0) {
            duration = Math.max(1, Math.ceil(hoursPerUnit / dailyCapacity));
          }
        }

        // Используем рассчитанные даты из сценария, если они есть
        const slotKey = `${line.id}-${unitIndex}`;
        const calculatedSlot = slotsByLineAndUnit.get(slotKey);
        let taskStartDate = new Date(scenarioStartDate);
        let breakDates: string[] = [];
        if (calculatedSlot) {
          taskStartDate = new Date(calculatedSlot.startDate);
          // Пересчитываем длительность/разрывы по фактическим дням работ из hoursPerDay
          const dateKeys = Object.keys(calculatedSlot.hoursPerDay);
          if (dateKeys.length > 0) {
            const scheduleFromDates = buildTaskScheduleFromDates(dateKeys);
            taskStartDate = scheduleFromDates.startDate;
            duration = scheduleFromDates.duration;
            breakDates = scheduleFromDates.breakDates;
          }
        }
        // Для рассчитанного слота сохраняем дату из resource-based расчёта.
        // Fallback-ветку выравниваем по рабочему дню проекта, чтобы не создавать задачи на выходные.
        if (!calculatedSlot) {
          taskStartDate = alignToWorkingDayForward(taskStartDate);
        }

        let assignmentUnits = defaultAssignmentUnits;
        if (resolvedResourceId && calculatedSlot) {
          const slotDateKeys = Object.keys(calculatedSlot.hoursPerDay).sort();
          const slotReferenceDate = slotDateKeys[0] ? parseDateKey(slotDateKeys[0]) : taskStartDate;
          const slotCalendar = getCatalogResourceCalendar(resolvedResourceId, slotReferenceDate);
          assignmentUnits = resolveScenarioTransferAssignmentUnits(
            calculatedSlot,
            slotCalendar.workingHoursPerDay,
            defaultAssignmentUnits
          );
        }

        // Используем ASAP для автоматического планирования
        // Если есть рассчитанная дата из слота, передаём её через constraintDate
        // CPM будет использовать constraintDate как минимальную дату для ASAP задач (resource leveling)
        const useCalculatedDate = Boolean(calculatedSlot);
        const plannedDailyHours = calculatedSlot
          ? buildScenarioTransferDailyLoad(calculatedSlot)
          : undefined;
        const childTask: Task = {
          id: taskId,
          name: unitCount > 1 ? `${baseName}${unitIndex + 1}` : baseName,
          startDate: taskStartDate,
          duration,
          dependencies: deps,
          status: "todo",
          groupId: targetGroup.id,
          parentId: null,
          isParent: false,
          isCollapsed: false,
          level: 1,
          order: 0,
          taskTypeId: taskType?.id ?? null,
          workUnits: resolvedWorkUnits,
          work: hoursPerUnit,
          assignedResources: resolvedResourceId ? [resolvedResourceId] : [],
          constraintType: "ASAP",
          constraintDate: useCalculatedDate ? new Date(taskStartDate) : null,
          progress: 0,
          actualStart: null,
          actualFinish: null,
          breakDates,
          manualWorkingDates: [],
          plannedDailyHours,
        };

        // Присваиваем задачу эпику, если эпик для данного индекса существует
        const epicId = epicIdsByIndex.get(unitIndex + 1);
        if (epicId) {
          childTask.parentId = epicId;
          const list = epicChildrenByIndex.get(unitIndex + 1) || [];
          list.push(childTask);
          epicChildrenByIndex.set(unitIndex + 1, list);
        } else {
          nonEpicTasks.push(childTask);
        }

        if (resolvedResourceId) {
          newAssignments.push({
            taskId,
            resourceId: resolvedResourceId,
            units: assignmentUnits,
            actualHours: 0,
          });
        }
      });
    });

    if (epicParentTasks.length > 0) {
      epicParentTasks.forEach(parent => {
        parent.order = nextOrder++;
        newTasks.push(parent);
        const unitIndex = Number(parent.name.replace("Эпик ", "")) || null;
        const children = unitIndex ? epicChildrenByIndex.get(unitIndex) || [] : [];
        children.forEach(child => {
          child.order = nextOrder++;
          newTasks.push(child);
        });
      });
    }

    if (nonEpicTasks.length > 0) {
      const nonEpicParentId = `epic-${baseId}-no-epic`;
      const parentTask: Task = {
        id: nonEpicParentId,
        name: "Без эпиков",
        startDate: new Date(scenarioStartDate),
        duration: 1,
        dependencies: [],
        status: "todo",
        groupId: targetGroup.id,
        parentId: null,
        isParent: true,
        isCollapsed: false,
        level: 0,
        order: 0,
        taskTypeId: null,
        workUnits: undefined,
        work: undefined,
        assignedResources: [],
        constraintType: "ASAP",
        constraintDate: null,
        progress: 0,
        actualStart: null,
        actualFinish: null,
        breakDates: [],
        manualWorkingDates: [],
      };
      parentTask.order = nextOrder++;
      newTasks.push(parentTask);
      nonEpicTasks.forEach(child => {
        child.parentId = nonEpicParentId;
        child.order = nextOrder++;
        newTasks.push(child);
      });
    }

    if (newTasks.length === 0) {
      setScenarioError("Нет данных для создания задач");
      return;
    }

    // Заменяем все задачи на новые из сценария (а не добавляем к существующим)
    const tasksNext = newTasks;
    const assignmentsNext = newAssignments;

    if (options?.saveAsPlan) {
      const baselineName = `Plan (Scenario) ${scenario.name} ${formatDateTimeStamp(new Date())}`;
      const baselineSnapshot: ProjectSnapshot = {
        tasksData: tasksNext,
        groups: groupsNext,
        roles: projectCatalog.roles,
        taskTypes: projectCatalog.taskTypes,
        workNorms: projectCatalog.workNorms,
        epicTemplates,
        resources: projectCatalog.resources,
        resourceRates: projectCatalog.resourceRates,
        resourceLoads: projectCatalog.resourceLoads,
        resourcePayments: projectCatalog.resourcePayments,
        serviceExpenses,
        assignments: assignmentsNext,
        resourceCalendars: projectCatalog.resourceCalendars,
        reportingPeriods,
        projectStartDate: convertedProjectStartDate,
        projectName,
      };
      await createPlanBaseline(baselineName, baselineSnapshot, projectId);
      await refreshPlanBaselines();
    }

    setTasksData(tasksNext);
    setAssignments(assignmentsNext);
    setProjectStartDate(convertedProjectStartDate);
    setActiveTab("gantt");
    setScenarioError(null);
  };

  const requestScenarioToProjectConvert = async (
    scenarioId: string,
    options?: { saveAsPlan?: boolean }
  ) => {
    const scenario = await getScenario(scenarioId, projectId);
    if (!scenario) {
      setScenarioError("Не удалось загрузить сценарий");
      return;
    }
    setScenarioToProjectConfirm({
      scenarioId,
      scenarioName: scenario.name,
      saveAsPlan: options?.saveAsPlan ?? false,
    });
    setScenarioToProjectConfirmChecked(false);
  };

  const confirmScenarioToProject = () => {
    if (!scenarioToProjectConfirm || !scenarioToProjectConfirmChecked) return;
    const { scenarioId, saveAsPlan } = scenarioToProjectConfirm;
    setScenarioToProjectConfirm(null);
    setScenarioToProjectConfirmChecked(false);
    convertScenarioToProject(scenarioId, { saveAsPlan });
  };

  const cancelScenarioToProjectConvert = () => {
    setScenarioToProjectConfirm(null);
    setScenarioToProjectConfirmChecked(false);
  };


  const openSaveDialog = async () => {
    await refreshSavedStates();
    setSavedStateDateFilter("");
    setSaveNameDraft("");
    setSaveDialogOpen(true);
  };

  const openLoadDialog = async () => {
    await refreshSavedStates();
    setSavedStateDateFilter("");
    setLoadFileError(null);
    setLoadDialogOpen(true);
  };

  const openNewDialog = () => {
    setNewProjectNameDraft("");
    setNewDialogOpen(true);
  };

  useEffect(() => {
    if (activeTab !== "analytics") return;
    refreshPlanBaselines();
  }, [activeTab, refreshPlanBaselines]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setPlanBaselineError(null);
      if (!selectedPlanBaselineId) {
        setSelectedPlanBaseline(null);
        return;
      }
      setPlanBaselineLoading(true);
      const loaded = await loadPlanBaseline(selectedPlanBaselineId, projectId);
      if (cancelled) return;
      setSelectedPlanBaseline(loaded);
      if (!loaded) {
        setPlanBaselineError("Не удалось загрузить план для сверки.");
      }
      setPlanBaselineLoading(false);
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [projectId, selectedPlanBaselineId]);

  const downloadSnapshotFile = (snapshot: ProjectSnapshot, name: string) => {
    const safeName = sanitizeFileName(name || snapshot.projectName || "Project");
    const fileName = `${safeName}_${formatFileTimestamp(new Date())}.json`;
    const payload = serializeSnapshot(snapshot);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleTimeDoctorFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const csvText = await file.text();
    const preview = buildTimeDoctorPreview(csvText, file.name);
    setTimeDoctorPreview(preview);
    setTimeDoctorImportStep("tasks");
    setBudgetImportPreview(null);
    event.target.value = "";
  };

  const handleBudgetFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const csvText = await file.text();
    const preview = buildBudgetImportPreview(csvText, file.name);
    setBudgetImportPreview(preview);
    setBudgetImportStep("dates");
    setTimeDoctorPreview(null);
    event.target.value = "";
  };

  const updateTimeDoctorNewResource = (resourceId: string, updates: Partial<TimeDoctorImportNewResource>) => {
    setTimeDoctorPreview(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        newResources: prev.newResources.map(resource =>
          resource.id === resourceId ? { ...resource, ...updates } : resource
        ),
      };
    });
  };

  const updateTimeDoctorConflictResolution = (key: string, resolution: TimeDoctorCompletedResolution) => {
    setTimeDoctorPreview(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        completedConflicts: prev.completedConflicts.map(conflict =>
          conflict.key === key ? { ...conflict, resolution } : conflict
        ),
      };
    });
  };

  const updateBudgetImportPerson = (personId: string, updates: Partial<BudgetImportPerson>) => {
    setBudgetImportPreview(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        people: prev.people.map(person =>
          person.id === personId ? { ...person, ...updates } : person
        ),
      };
    });
  };

  const updateBudgetImportStartDate = (date: Date | null) => {
    setBudgetImportPreview(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        selectedStartDate: date,
      };
    });
  };

  const finalizeTimeDoctorImport = (preview: TimeDoctorImportPreview) => {
    const createdAt = Date.now();
    const createdDate = new Date();
    const resourcesNext = resources.map(resource => ({ ...resource }));
    const resourceByIdNext = new Map(resourcesNext.map(resource => [resource.id, resource]));
    const resourceRatesNext = [...resourceRates];
    const resourceLoadsNext = [...resourceLoads];
    const resourceCalendarsNext = [...resourceCalendars];
    const resourceIdMap = new Map<string, string>();

    preview.newResources.forEach((resource, index) => {
      if (resource.matchedResourceId) {
        resourceIdMap.set(resource.id, resource.matchedResourceId);
        const matchedResource = resourceByIdNext.get(resource.matchedResourceId) || null;
        if (matchedResource && resource.nicknameAction === "update") {
          const nickname = resource.nickname.trim();
          if (nickname) {
            resourceByIdNext.set(resource.matchedResourceId, { ...matchedResource, nickname });
          }
        }
        return;
      }

      const newResource: Resource = {
        id: resource.id,
        firstName: resource.firstName,
        lastName: resource.lastName,
        nickname: resource.nickname,
        roleId: resource.roleId,
        color: resource.color,
        maxUnits: resource.maxUnits,
        hourlyRate: resource.hourlyRate,
        isActive: true,
      };
      resourcesNext.push(newResource);
      resourceByIdNext.set(newResource.id, newResource);
      resourceRatesNext.push({
        id: `rate-td-${createdAt}-${index}`,
        resourceId: newResource.id,
        effectiveDate: createdDate,
        hourlyRate: newResource.hourlyRate ?? 0,
      });
      resourceLoadsNext.push({
        id: `load-td-${createdAt}-${index}`,
        resourceId: newResource.id,
        effectiveDate: createdDate,
        maxUnits: newResource.maxUnits ?? HOURS_PER_DAY * 5,
      });
      resourceCalendarsNext.push({
        resourceId: newResource.id,
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: HOURS_PER_DAY,
        exceptions: [],
      });
    });

    const resourcesFinal = resourcesNext.map(resource => resourceByIdNext.get(resource.id) || resource);
    const tasksNext = preview.nextTasksData.map(task => {
      if (!task.assignedResources || task.assignedResources.length === 0) return task;
      const mapped = task.assignedResources.map(id => resourceIdMap.get(id) || id);
      const unique = Array.from(new Set(mapped));
      return { ...task, assignedResources: unique };
    });

    const assignmentsNext: TaskAssignment[] = [];
    const assignmentByKey = new Map<string, TaskAssignment>();
    const touchedTaskIds = new Set<string>();

    preview.nextAssignments.forEach(assignment => {
      const mappedResourceId = resourceIdMap.get(assignment.resourceId) || assignment.resourceId;
      const nextAssignment: TaskAssignment = {
        ...assignment,
        resourceId: mappedResourceId,
        actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
      };
      const key = `${nextAssignment.taskId}|${mappedResourceId}`;
      const existing = assignmentByKey.get(key);
      if (!existing) {
        assignmentsNext.push(nextAssignment);
        assignmentByKey.set(key, nextAssignment);
        if (mappedResourceId !== assignment.resourceId) {
          touchedTaskIds.add(nextAssignment.taskId);
        }
        return;
      }

      touchedTaskIds.add(nextAssignment.taskId);
      if (nextAssignment.actualDaily) {
        const mergedDaily = existing.actualDaily ? { ...existing.actualDaily } : {};
        Object.entries(nextAssignment.actualDaily).forEach(([dateKey, hours]) => {
          if (!Object.prototype.hasOwnProperty.call(mergedDaily, dateKey)) {
            mergedDaily[dateKey] = hours;
          }
        });
        existing.actualDaily = mergedDaily;
        existing.actualHours = roundHoursValue(
          Object.values(mergedDaily).reduce((sum, value) => sum + value, 0),
          4
        );
      }
    });

    const tasksByIdNext = new Map(tasksNext.map(task => [task.id, task]));
    const upsertAssignment = (nextAssignment: TaskAssignment) => {
      const key = `${nextAssignment.taskId}|${nextAssignment.resourceId}`;
      const existing = assignmentByKey.get(key);
      if (!existing) {
        assignmentsNext.push(nextAssignment);
        assignmentByKey.set(key, nextAssignment);
        return;
      }
      const index = assignmentsNext.findIndex(
        assignment => assignment.taskId === nextAssignment.taskId && assignment.resourceId === nextAssignment.resourceId
      );
      if (index >= 0) assignmentsNext[index] = nextAssignment;
      assignmentByKey.set(key, nextAssignment);
    };
    const autoProgressSkipIds = new Set<string>();
    let followUpIndex = 0;

    preview.completedConflicts.forEach(conflict => {
      const resolvedResourceId = resourceIdMap.get(conflict.resourceId) || conflict.resourceId;
      const task = tasksByIdNext.get(conflict.taskId);
      if (!task) return;

      if (conflict.resolution === "create-followup") {
        const addedDateKeys = Object.keys(conflict.addedDaily).sort();
        if (addedDateKeys.length === 0) return;
        const schedule = buildTaskScheduleFromDates(addedDateKeys, { respectWorkingDays: false });
        const manualWorkingDates = mergeManualWorkingDatesFromDateKeys(task.manualWorkingDates, addedDateKeys);
        const siblings = tasksNext.filter(
          item => item.groupId === task.groupId && item.parentId === task.parentId
        );
        const nextOrder = siblings.length > 0 ? Math.max(...siblings.map(item => item.order)) + 1 : 0;
        const followUpTaskId = `task-td-followup-${Date.now()}-${followUpIndex}`;
        followUpIndex += 1;
        const followUpHours = roundHoursValue(
          Object.values(conflict.addedDaily).reduce((sum, value) => sum + value, 0),
          4
        );
        const followUpTask: Task = {
          id: followUpTaskId,
          name: `Доработка: ${task.name}`,
          startDate: schedule.startDate,
          duration: schedule.duration,
          dependencies: [],
          status: "todo",
          groupId: task.groupId,
          parentId: task.parentId,
          isParent: false,
          isCollapsed: false,
          level: task.level,
          order: nextOrder,
          taskTypeId: task.taskTypeId ?? null,
          workUnits: task.workUnits,
          work: followUpHours > 0 ? followUpHours : task.work,
          assignedResources: [resolvedResourceId],
          constraintType: "ASAP",
          constraintDate: new Date(schedule.startDate),
          progress: 0,
          breakDates: schedule.breakDates,
          actualStart: schedule.actualStart,
          actualFinish: schedule.actualFinish,
          manualWorkingDates,
        };
        tasksNext.push(followUpTask);
        tasksByIdNext.set(followUpTask.id, followUpTask);
        touchedTaskIds.add(followUpTask.id);

        const followUpAssignment: TaskAssignment = {
          taskId: followUpTask.id,
          resourceId: resolvedResourceId,
          units: 100,
          actualHours: followUpHours,
          actualDaily: { ...conflict.addedDaily },
        };
        upsertAssignment(followUpAssignment);
        return;
      }

      const mergedDaily = { ...conflict.mergedDaily };
      const mergedHours = roundHoursValue(
        Object.values(mergedDaily).reduce((sum, value) => sum + value, 0),
        4
      );
      const updatedAssignment: TaskAssignment = {
        taskId: task.id,
        resourceId: resolvedResourceId,
        units: assignmentByKey.get(`${task.id}|${resolvedResourceId}`)?.units ?? 100,
        actualHours: mergedHours,
        actualDaily: mergedDaily,
      };
      upsertAssignment(updatedAssignment);
      touchedTaskIds.add(task.id);

      if (conflict.resolution === "reopen") {
        const planHours = getTaskWorkHours(task);
        const computedProgress =
          planHours > 0 ? normalizeProgressValue((mergedHours / planHours) * 100) : 0;
        const safeProgress = computedProgress >= 100 ? 99 : computedProgress;
        const nextStatus: Task["status"] = mergedHours > 0 ? "in-progress" : "todo";
        const assignedResources = new Set(task.assignedResources || []);
        assignedResources.add(resolvedResourceId);
        let updatedTask: Task = {
          ...task,
          status: nextStatus,
          progress: safeProgress,
          actualFinish: null,
          assignedResources: Array.from(assignedResources),
        };
        if (task.segments && task.segments.length > 0) {
          const normalizedSegments = normalizeTaskSegments(task.id, task.segments);
          const segmentsByProgress = distributeSegmentStatusesByProgress(normalizedSegments, safeProgress);
          const segmentSchedule = buildTaskScheduleFromSegments(segmentsByProgress, task.manualWorkingDates);
          const nextSegmentProgress = calculateTaskProgressFromSegments(segmentSchedule.segments);
          updatedTask = {
            ...updatedTask,
            startDate: segmentSchedule.startDate,
            duration: segmentSchedule.duration,
            breakDates: segmentSchedule.breakDates,
            manualWorkingDates: segmentSchedule.manualWorkingDates,
            segments: segmentSchedule.segments,
            progress: nextSegmentProgress,
            status: deriveTaskStatusFromProgress(nextSegmentProgress),
          };
        }
        const taskIndex = tasksNext.findIndex(item => item.id === task.id);
        if (taskIndex >= 0) tasksNext[taskIndex] = updatedTask;
        tasksByIdNext.set(task.id, updatedTask);
        autoProgressSkipIds.add(task.id);
        return;
      }

      const assignedResources = new Set(task.assignedResources || []);
      assignedResources.add(resolvedResourceId);
      const lockedTask: Task = {
        ...task,
        status: "done",
        progress: 100,
        assignedResources: Array.from(assignedResources),
      };
      const taskIndex = tasksNext.findIndex(item => item.id === task.id);
      if (taskIndex >= 0) tasksNext[taskIndex] = lockedTask;
      tasksByIdNext.set(task.id, lockedTask);
    });

    const taskDateKeys = new Map<string, Set<string>>();
    assignmentsNext.forEach(assignment => {
      if (!touchedTaskIds.has(assignment.taskId)) return;
      if (!assignment.actualDaily) return;
      const set = taskDateKeys.get(assignment.taskId) || new Set<string>();
      Object.keys(assignment.actualDaily).forEach(key => set.add(key));
      taskDateKeys.set(assignment.taskId, set);
    });

    const tasksWithSchedule = tasksNext.map(task => {
      const dateSet = taskDateKeys.get(task.id);
      if (!dateSet || dateSet.size === 0) return task;
      const dateKeyList = Array.from(dateSet).sort();
      const schedule = buildTaskScheduleFromDates(dateKeyList, { respectWorkingDays: false });
      const manualWorkingDates = mergeManualWorkingDatesFromDateKeys(task.manualWorkingDates, dateKeyList);
      return {
        ...task,
        startDate: schedule.startDate,
        duration: schedule.duration,
        breakDates: schedule.breakDates,
        actualStart: schedule.actualStart,
        actualFinish: schedule.actualFinish,
        manualWorkingDates,
      };
    });
    const tasksFinal = tasksWithSchedule.map(task =>
      autoProgressSkipIds.has(task.id) ? task : applyAutoProgressFromActual(task, assignmentsNext)
    );

    setResources(resourcesFinal);
    setResourceRates(resourceRatesNext);
    setResourceLoads(resourceLoadsNext);
    setResourceCalendars(resourceCalendarsNext);
    setGroups(preview.nextGroups);
    setTasksData(tasksFinal);
    setAssignments(assignmentsNext);
    setTimeDoctorPreview(null);
    setTimeDoctorImportStep("tasks");
  };

  const confirmTimeDoctorTasks = () => {
    if (!timeDoctorPreview) return;
    if (timeDoctorPreview.newResources.length > 0) {
      setTimeDoctorImportStep("staff");
      return;
    }
    if (timeDoctorPreview.completedConflicts.length > 0) {
      setTimeDoctorImportStep("resolve");
      return;
    }
    finalizeTimeDoctorImport(timeDoctorPreview);
  };

  const confirmTimeDoctorStaff = () => {
    if (!timeDoctorPreview) return;
    if (timeDoctorPreview.completedConflicts.length > 0) {
      setTimeDoctorImportStep("resolve");
      return;
    }
    finalizeTimeDoctorImport(timeDoctorPreview);
  };

  const confirmTimeDoctorResolve = () => {
    if (!timeDoctorPreview) return;
    finalizeTimeDoctorImport(timeDoctorPreview);
  };

  const backTimeDoctorResolve = () => {
    if (!timeDoctorPreview) return;
    setTimeDoctorImportStep(timeDoctorPreview.newResources.length > 0 ? "staff" : "tasks");
  };

  const cancelTimeDoctorImport = () => {
    setTimeDoctorPreview(null);
    setTimeDoctorImportStep("tasks");
  };

  const confirmBudgetImportDates = () => {
    if (!budgetImportPreview) return;
    setBudgetImportStep("staff");
  };

  const confirmBudgetImportStaff = () => {
    if (!budgetImportPreview) return;
    setBudgetImportStep("summary");
  };

  const confirmBudgetImport = async () => {
    if (!budgetImportPreview) return;
    const result = buildBudgetImportResult(budgetImportPreview);
    const nextStartDate = budgetImportPreview.selectedStartDate ?? budgetImportPreview.startDate;
    const nextProjectStartDate = nextStartDate ? new Date(nextStartDate) : new Date(projectStartDate);

    // Автосохранение baseline-плана: "план = состояние на момент импорта"
    const baselineName = `Plan (Budget CSV) ${formatDateTimeStamp(new Date())}`;
    const baselineSnapshot: ProjectSnapshot = {
      tasksData: result.tasksNext,
      groups: result.groupsNext,
      roles: result.rolesNext,
      taskTypes,
      workNorms,
      epicTemplates,
      resources: result.resourcesNext,
      resourceRates: result.resourceRatesNext,
      resourceLoads: result.resourceLoadsNext,
      resourcePayments: result.resourcePaymentsNext,
      serviceExpenses: result.serviceExpensesNext,
      assignments: result.assignmentsNext,
      resourceCalendars: result.resourceCalendarsNext,
      reportingPeriods,
      projectStartDate: nextProjectStartDate,
      projectName,
    };
    await createPlanBaseline(baselineName, baselineSnapshot, projectId);

    setGroups(result.groupsNext);
    setTasksData(result.tasksNext);
    setAssignments(result.assignmentsNext);
    setResources(result.resourcesNext);
    setResourceRates(result.resourceRatesNext);
    setResourceLoads(result.resourceLoadsNext);
    setResourcePayments(result.resourcePaymentsNext);
    setServiceExpenses(result.serviceExpensesNext);
    setResourceCalendars(result.resourceCalendarsNext);
    setRoles(result.rolesNext);
    if (nextStartDate) setProjectStartDate(nextProjectStartDate);
    setBudgetImportPreview(null);
    setBudgetImportStep("dates");
  };

  const cancelBudgetImport = () => {
    setBudgetImportPreview(null);
    setBudgetImportStep("dates");
  };

  const handleSaveState = async () => {
    const trimmed = saveNameDraft.trim();
    if (!trimmed) return;
    const nameWithTimestamp = `${trimmed} ${formatDateTimeStamp(new Date())}`;
    const snapshot = createSnapshot();
    const saved = await createSavedState(nameWithTimestamp, snapshot, projectId);
    downloadSnapshotFile(snapshot, trimmed || projectName);
    if (saved) {
      await refreshSavedStates();
      setSaveNameDraft("");
      setSavedStateDateFilter("");
    }
  };

  const handleLoadState = async (id: string) => {
    const loaded = await loadSavedState(id, projectId);
    if (!loaded) return;
    if (hasProjectData) {
      setPendingLoadAction({
        snapshot: loaded,
        source: "saved",
        label: "Загрузка сохранения заменит текущие данные проекта.",
      });
      setLoadDialogOpen(false);
      return;
    }
    applySnapshotWithHistoryReset(loaded);
    setLoadDialogOpen(false);
  };

  const handleLoadFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const snapshot = deserializeSnapshot(parsed);
      if (hasProjectData) {
        setPendingLoadAction({
          snapshot,
          source: "file",
          label: "Загрузка файла заменит текущие данные проекта.",
        });
        setLoadDialogOpen(false);
        return;
      }
      applySnapshotWithHistoryReset(snapshot);
      setLoadFileError(null);
      setLoadDialogOpen(false);
    } catch (error) {
       
      console.warn("Не удалось загрузить файл проекта.", error);
      setLoadFileError("Не удалось загрузить файл. Проверьте формат JSON.");
    } finally {
      event.target.value = "";
    }
  };

  const confirmPendingLoad = () => {
    if (!pendingLoadAction) return;
    applySnapshotWithHistoryReset(pendingLoadAction.snapshot);
    setPendingLoadAction(null);
  };

  const cancelPendingLoad = () => {
    setPendingLoadAction(null);
  };

  const handleDownloadSavedState = async (id: string, name: string) => {
    const snapshot = await loadSavedState(id, projectId);
    if (!snapshot) return;
    downloadSnapshotFile(snapshot, name);
  };

  const handleCreateNewProject = () => {
    const trimmed = newProjectNameDraft.trim();
    if (!trimmed) return;
    const newProjectId = `project-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const projectPath = withBasePath(`/p/${encodeURIComponent(newProjectId)}/`);
    const url = new URL(projectPath, window.location.origin);
    url.searchParams.set("new", "1");
    url.searchParams.set("name", trimmed);
    window.open(url.toString(), "_blank", "noopener,noreferrer");
    setNewDialogOpen(false);
    setNewProjectNameDraft("");
  };

  const filteredSavedStates = useMemo(() => {
    if (!savedStateDateFilter) return savedStates;
    return savedStates.filter(item => item.createdAt.startsWith(savedStateDateFilter));
  }, [savedStateDateFilter, savedStates]);

  const renderAnalyticsIntervalControls = () => (
    <div className="flex flex-wrap items-center gap-2 text-[10px] text-brand-black/60">
      <span>Период</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onMouseDown={stopMouseDown}
          onClick={(e) => openAnalyticsDatePicker("start", e)}
          className="flex items-center gap-2 px-2 py-1 border border-brand-gray rounded-md text-[10px] text-brand-black hover:border-brand-yellow/70"
        >
          <Calendar className="w-3 h-3 text-brand-black/60" />
          <span>С {analyticsIntervalStart ? formatShortDateWithYear(analyticsIntervalStart) : "—"}</span>
        </button>
        <span className="text-[10px] text-brand-black/40">—</span>
        <button
          type="button"
          onMouseDown={stopMouseDown}
          onClick={(e) => openAnalyticsDatePicker("end", e)}
          className="flex items-center gap-2 px-2 py-1 border border-brand-gray rounded-md text-[10px] text-brand-black hover:border-brand-yellow/70"
        >
          <Calendar className="w-3 h-3 text-brand-black/60" />
          <span>По {analyticsIntervalEnd ? formatShortDateWithYear(analyticsIntervalEnd) : "—"}</span>
        </button>
      </div>
      <button
        type="button"
        onClick={resetAnalyticsInterval}
        className="px-2 py-1 text-[10px] border border-brand-yellow/50 rounded-md text-brand-black hover:bg-brand-yellow/10"
      >
        Весь проект
      </button>
    </div>
  );

  function getResourceCalendar(resourceId: string, date: Date = new Date()): ResourceCalendar {
    const existing = resourceCalendars.find(calendar => calendar.resourceId === resourceId);
    const resource = resources.find(item => item.id === resourceId);
    const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
    let weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY * workingDays.length;
    const loadsForResource = resourceLoads.filter(entry => entry.resourceId === resourceId);
    const matchedLoad = findEffectiveEntry(loadsForResource, date, entry => entry.effectiveDate);
    if (matchedLoad && typeof matchedLoad.maxUnits === "number") {
      weeklyHours = matchedLoad.maxUnits;
    }
    const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
    return {
      resourceId,
      workingDays,
      workingHoursPerDay,
      exceptions: existing?.exceptions || [],
    };
  }


  const normalizeDate = normalizeToLocalMidnight;

  const isDateBeforeToday = (date: Date) =>
    normalizeDate(date).getTime() < normalizeDate(new Date()).getTime();

  const getDayIndexFromDate = (date: Date) => {
    const normalizedDate = normalizeDate(date);
    const normalizedStart = normalizeDate(projectStartDate);
    const dayIndex = Math.max(
      0,
      getCalendarDaySpanInclusive(normalizedStart, normalizedDate) - 1
    );
    return dayIndex;
  };

  const scrollToDayIndex = (dayIndex: number, behavior: ScrollBehavior = 'smooth') => {
    const container = ganttScrollRef.current;
    if (!container) return;
    const columnIndex = dayIndexToColumnIndex[Math.max(0, Math.min(dayIndex, totalProjectDays - 1))] ?? dayIndex;
    const left = Math.max(0, columnIndex * DAY_WIDTH);
    container.scrollTo({ left, behavior });
  };

  const isDateInRange = (date: Date, start: Date, end: Date) => {
    const normalizedDate = normalizeDate(date).getTime();
    const normalizedStart = normalizeDate(start).getTime();
    const normalizedEnd = normalizeDate(end).getTime();
    return normalizedDate >= normalizedStart && normalizedDate <= normalizedEnd;
  };

  const isResourceAvailableOnDate = (resourceId: string, date: Date) => {
    const resource = resources.find(item => item.id === resourceId);
    if (!resource || resource.isActive === false) return false;
    const calendar = getResourceCalendar(resourceId, date);
    const dayOfWeek = date.getDay();
    const isWorkingDay = calendar.workingDays.includes(dayOfWeek);
    if (!isWorkingDay) return false;
    const hasException = calendar.exceptions.some(exception => isDateInRange(date, exception.startDate, exception.endDate));
    const result = !hasException;
    return result;
  };


  const isResourceWorkingOnDate = (resourceId: string, date: Date) => {
    const calendar = getResourceCalendar(resourceId, date);
    const dayOfWeek = date.getDay();
    const isWorkingDay = calendar.workingDays.includes(dayOfWeek);
    if (!isWorkingDay) return false;
    return !calendar.exceptions.some(exception => isDateInRange(date, exception.startDate, exception.endDate));
  };


  const formatDateInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const formatShortDateWithYear = (date: Date) => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = String(date.getFullYear()).slice(-2);
    return `${day}.${month}.${year}`;
  };

  const formatDateTimeStamp = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");
    return `${year}.${month}.${day} ${hours}:${minutes}:${seconds}`;
  };

  const formatFileTimestamp = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${year}.${month}.${day}_${hours}.${minutes}`;
  };

  const sanitizeFileName = (value: string) =>
    value
      .trim()
      .replace(/[^\w\u0400-\u04FF\s.-]+/g, "")
      .replace(/\s+/g, "_")
      .replace(/_{2,}/g, "_")
      .slice(0, 64) || "Project";

  const formatDateKeyForDisplay = (value: string) => formatShortDateWithYear(parseDateKey(value));

  const formatTimeDoctorGroupLabel = (date: Date) => {
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${TIME_DOCTOR_GROUP_PREFIX} ${formatShortDateWithYear(date)} ${hours}:${minutes}`;
  };

  const buildTaskScheduleFromDates = (
    dateKeys: string[],
    options?: { respectWorkingDays?: boolean }
  ) => {
    const dateObjects = dateKeys.map(parseDateKey).sort((a, b) => a.getTime() - b.getTime());
    const actualStart = dateObjects[0] ? new Date(dateObjects[0]) : new Date();
    const actualFinish = dateObjects[dateObjects.length - 1]
      ? new Date(dateObjects[dateObjects.length - 1])
      : new Date();
    const respectWorkingDays = options?.respectWorkingDays ?? true;
    const workingDates = respectWorkingDays ? dateObjects.filter(date => isWorkingDay(date)) : dateObjects;
    if (workingDates.length === 0) {
      return {
        startDate: new Date(actualStart),
        duration: 1,
        breakDates: [],
        actualStart,
        actualFinish,
      };
    }

    const workingDateKeys = new Set(workingDates.map(formatDateKey));
    const startDate = new Date(workingDates[0]);
    const endDate = new Date(workingDates[workingDates.length - 1]);
    const breakDates: string[] = [];
    const cursor = new Date(startDate);
    while (cursor.getTime() <= endDate.getTime()) {
      if (isWorkingDay(cursor)) {
        const key = formatDateKey(cursor);
        if (!workingDateKeys.has(key)) {
          breakDates.push(key);
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    return {
      startDate,
      duration: workingDates.length,
      breakDates,
      actualStart,
      actualFinish,
    };
  };

  const mergeManualWorkingDatesFromDateKeys = (
    existing: string[] | undefined,
    dateKeys: string[]
  ) => {
    const weekendKeys = dateKeys.filter(key => !isWorkingDay(parseDateKey(key)));
    if (weekendKeys.length === 0) return existing;
    const merged = new Set([...(existing ?? []), ...weekendKeys]);
    return Array.from(merged).sort();
  };

  const buildTimeDoctorPreview = useCallback((csvText: string, fileName: string): TimeDoctorImportPreview => {
    const skipped: TimeDoctorImportSkip[] = [];
    const added: TimeDoctorImportItem[] = [];
    const newResources: TimeDoctorImportNewResource[] = [];
    const completedConflicts: TimeDoctorCompletedConflict[] = [];
    const newResourceByKey = new Map<string, TimeDoctorImportNewResource>();
    const rows = parseCsvText(csvText);
    const tasksNext = tasksData.map(cloneTask);
    const assignmentsNext: TaskAssignment[] = assignments.map(assignment => ({
      ...assignment,
      actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
    }));
    const groupsNext = groups.map(group => ({ ...group }));

    if (rows.length === 0) {
      return {
        fileName,
        added,
        skipped,
        nextTasksData: tasksNext,
        nextAssignments: assignmentsNext,
        nextGroups: groupsNext,
        newResources,
        completedConflicts,
      };
    }

    const headerRow = rows[0].map(cell => normalizeLookupKey(cell));
    const hasHeader = headerRow.some(value =>
      ["project", "task", "user", "date", "time", "проект", "задача", "сотрудник", "пользователь", "дата", "время"].some(
        marker => value.includes(marker)
      )
    );
    const dataRows = hasHeader ? rows.slice(1) : rows;

    const tasksById = new Map(tasksNext.map(task => [task.id, task]));
    const assignmentByKey = new Map(
      assignmentsNext.map(assignment => [`${assignment.taskId}|${assignment.resourceId}`, assignment])
    );
    const taskIdByNameResource = new Map<string, string>();
    const registerTaskMatch = (task: Task, resourceId: string) => {
      const key = `${normalizeLookupKey(task.name)}|${resourceId}`;
      const existingId = taskIdByNameResource.get(key);
      if (!existingId) {
        taskIdByNameResource.set(key, task.id);
        return;
      }
      const existingTask = tasksById.get(existingId);
      if (existingTask?.status === "done" && task.status !== "done") {
        taskIdByNameResource.set(key, task.id);
      }
    };
    assignmentsNext.forEach(assignment => {
      const task = tasksById.get(assignment.taskId);
      if (!task || task.isParent) return;
      registerTaskMatch(task, assignment.resourceId);
    });
    tasksNext.forEach(task => {
      if (task.isParent) return;
      (task.assignedResources || []).forEach(resourceId => {
        registerTaskMatch(task, resourceId);
      });
    });

    const grouped = new Map<
      string,
      { taskName: string; resourceId: string; resourceName: string; dates: Map<string, number> }
    >();

    const getResourceNameCandidates = (resource: Resource) => {
      const fullName = `${resource.firstName} ${resource.lastName}`.trim();
      const nickname = (resource.nickname || "").trim();
      const names = [fullName];
      if (nickname) names.push(nickname);
      return names;
    };

    const getBestResourceMatch = (sourceName: string, resource: Resource) => {
      let bestScore = 0;
      let isExact = false;
      getResourceNameCandidates(resource).forEach(candidate => {
        const result = matchPersonNames(sourceName, candidate);
        if (result.isExact) isExact = true;
        if (result.score > bestScore) bestScore = result.score;
      });
      return { score: bestScore, isExact };
    };

    const findResourceByUserName = (userName: string) => {
      const matches = resources
        .map(resource => {
          const match = getBestResourceMatch(userName, resource);
          return { resource, ...match };
        })
        .filter(match => match.isExact || match.score >= HIGH_CONFIDENCE_MATCH_SCORE);

      const exactMatches = matches.filter(match => match.isExact);
      const resolved =
        exactMatches.length === 1
          ? exactMatches[0].resource
          : exactMatches.length > 1
          ? null
          : matches.length === 1
          ? matches[0].resource
          : null;

      return resolved;
    };

    const getOrCreateNewResource = (userName: string) => {
      const key = normalizeLookupKey(userName);
      const existing = newResourceByKey.get(key);
      if (existing) return existing;
      const parts = normalizeTextValue(userName).split(" ").filter(Boolean);
      const firstName = parts[0] || userName;
      const lastName = parts.slice(1).join(" ");
      const created: TimeDoctorImportNewResource = {
        id: `res-td-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sourceName: userName,
        firstName,
        lastName,
        nickname: userName,
        hourlyRate: 1000,
        maxUnits: 40,
        roleId: null,
        color: "#E5E7EB",
        matchedResourceId: null,
        matchCandidates: [],
        nicknameAction: "update",
      };
      newResources.push(created);
      newResourceByKey.set(key, created);
      return created;
    };

    dataRows.forEach((row, rowIndex) => {
      const project = normalizeTextValue(row[0] || "");
      const taskName = normalizeTextValue(row[1] || "");
      const userName = normalizeTextValue(row[2] || "");
      const dateRaw = normalizeTextValue(row[3] || "");
      const timeRaw = normalizeTextValue(row[4] || "");

      if (!project || !taskName || !userName || !dateRaw || !timeRaw) {
        skipped.push({
          taskName: taskName || "—",
          resourceName: userName || "—",
          date: dateRaw || "—",
          hours: timeRaw || "—",
          reason: "Неполная строка CSV",
        });
        return;
      }

      if (project !== TIME_DOCTOR_PROJECT_NAME) {
        skipped.push({
          taskName,
          resourceName: userName,
          date: dateRaw,
          hours: timeRaw,
          reason: "Другой проект",
        });
        return;
      }

      const resource = findResourceByUserName(userName);
      const resolvedResource = resource ?? getOrCreateNewResource(userName);

      const date = parseTimeDoctorDate(dateRaw);
      if (!date) {
        skipped.push({
          taskName,
          resourceName: resolvedResource.firstName ? `${resolvedResource.firstName} ${resolvedResource.lastName}` : userName,
          date: dateRaw,
          hours: timeRaw,
          reason: "Некорректная дата",
        });
        return;
      }

      const hours = parseTimeDoctorDuration(timeRaw);
      if (!hours) {
        skipped.push({
          taskName,
          resourceName: resolvedResource.firstName ? `${resolvedResource.firstName} ${resolvedResource.lastName}` : userName,
          date: dateRaw,
          hours: timeRaw,
          reason: "Некорректное время",
        });
        return;
      }

      const dateKey = formatDateKey(date);
      const key = `${normalizeLookupKey(taskName)}|${resolvedResource.id}`;
      const entry = grouped.get(key) || {
        taskName,
        resourceId: resolvedResource.id,
        resourceName: `${resolvedResource.firstName} ${resolvedResource.lastName}`.trim(),
        dates: new Map<string, number>(),
      };
      const nextHours = roundHoursValue((entry.dates.get(dateKey) || 0) + hours, 4);
      entry.dates.set(dateKey, nextHours);
      grouped.set(key, entry);
    });

    const buildTimeDoctorMatchCandidates = (sourceName: string) => {
      const matches = resources
        .map(resource => {
          const match = getBestResourceMatch(sourceName, resource);
          return { resource, ...match };
        })
        .filter(match => match.score > 0);
      const exactMatches = matches.filter(match => match.isExact);
      const similarMatches = matches
        .filter(match => !match.isExact && match.score >= SIMILAR_MATCH_SCORE)
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return a.resource.firstName.localeCompare(b.resource.firstName, "ru");
        });

      const matchCandidates: BudgetImportMatchCandidate[] = [];
      const seen = new Set<string>();
      exactMatches
        .slice()
        .sort((a, b) => a.resource.firstName.localeCompare(b.resource.firstName, "ru"))
        .forEach(match => {
          if (seen.has(match.resource.id)) return;
          seen.add(match.resource.id);
          matchCandidates.push({
            id: match.resource.id,
            label: `${match.resource.firstName} ${match.resource.lastName}`.trim(),
            kind: "exact",
          });
        });
      similarMatches.slice(0, 5).forEach(match => {
        if (seen.has(match.resource.id)) return;
        seen.add(match.resource.id);
        matchCandidates.push({
          id: match.resource.id,
          label: `${match.resource.firstName} ${match.resource.lastName}`.trim(),
          kind: "similar",
        });
      });
      const highConfidenceMatches = matches.filter(match => match.isExact || match.score >= HIGH_CONFIDENCE_MATCH_SCORE);
      let matchedResourceId: string | null = null;
      if (exactMatches.length === 1) {
        matchedResourceId = exactMatches[0].resource.id;
      } else if (exactMatches.length === 0 && highConfidenceMatches.length === 1) {
        matchedResourceId = highConfidenceMatches[0].resource.id;
      }

      return { matchedResourceId, matchCandidates };
    };

    const newResourcesWithMatches = newResources.map(resource => {
      const { matchedResourceId, matchCandidates } = buildTimeDoctorMatchCandidates(resource.sourceName);
      const matchedResource = matchedResourceId ? resources.find(item => item.id === matchedResourceId) || null : null;
      const nicknameAction: TimeDoctorImportNewResource["nicknameAction"] =
        matchedResource && (matchedResource.nickname || "").trim().length > 0 ? "keep" : "update";
      return {
        ...resource,
        matchedResourceId,
        matchCandidates,
        nicknameAction,
      };
    });

    const importTimestamp = new Date();
    let importGroup: Group | null = null;
    let nextGroupOrder = groupsNext.length > 0 ? Math.max(...groupsNext.map(group => group.order)) + 1 : 0;
    let createdGroupIndex = 0;

    const ensureGroupByName = (name: string) => {
      const key = normalizeLookupKey(name);
      const existing = groupsNext.find(group => normalizeLookupKey(group.name) === key);
      if (existing) return existing;
      const created: Group = {
        id: `group-td-${importTimestamp.getTime()}-${createdGroupIndex}`,
        name,
        color: "#111827",
        isCollapsed: false,
        order: nextGroupOrder,
      };
      createdGroupIndex += 1;
      groupsNext.push(created);
      nextGroupOrder += 1;
      return created;
    };

    const ensureImportGroup = () => {
      if (importGroup) return importGroup;
      importGroup = ensureGroupByName(formatTimeDoctorGroupLabel(importTimestamp));
      return importGroup;
    };

    grouped.forEach(entry => {
      const taskKey = `${normalizeLookupKey(entry.taskName)}|${entry.resourceId}`;
      const existingTaskId = taskIdByNameResource.get(taskKey) || null;
      const existingTask = existingTaskId ? tasksById.get(existingTaskId) || null : null;
      const existingAssignment =
        existingTask && assignmentByKey.get(`${existingTask.id}|${entry.resourceId}`)
          ? assignmentByKey.get(`${existingTask.id}|${entry.resourceId}`)!
          : null;
      const existingDaily = existingAssignment?.actualDaily || {};

      const addedDates: string[] = [];
      const nextDaily: Record<string, number> = { ...existingDaily };
      let addedHoursTotal = 0;

      entry.dates.forEach((hours, dateKey) => {
        if (Object.prototype.hasOwnProperty.call(existingDaily, dateKey)) {
          const current = existingDaily[dateKey];
          if (Math.abs(current - hours) < 0.01) {
            skipped.push({
              taskName: entry.taskName,
              resourceName: entry.resourceName,
              date: dateKey,
              hours: String(hours),
              reason: "Дубликат: уже есть факт за этот день",
            });
          } else {
            skipped.push({
              taskName: entry.taskName,
              resourceName: entry.resourceName,
              date: dateKey,
              hours: String(hours),
              reason: "Конфликт: уже есть другое время за этот день",
            });
          }
          return;
        }
        nextDaily[dateKey] = hours;
        addedDates.push(dateKey);
        addedHoursTotal += hours;
      });

      if (addedDates.length === 0) return;

      const allDateKeys = Object.keys(nextDaily).sort();
      const schedule = buildTaskScheduleFromDates(allDateKeys, { respectWorkingDays: false });
      const manualWorkingDates = mergeManualWorkingDatesFromDateKeys(
        existingTask?.manualWorkingDates,
        allDateKeys
      );
      const existingGroupName = existingTask
        ? groupsNext.find(group => group.id === existingTask.groupId)?.name || "—"
        : "—";
      const mappedGroupName = existingTask ? null : getMappedGroupName(entry.taskName);

      if (existingTask && existingAssignment) {
        const totalHours = roundHoursValue(
          Object.values(nextDaily).reduce((sum, value) => sum + value, 0),
          4
        );
        if (existingTask.status === "done") {
          const addedDaily: Record<string, number> = {};
          addedDates.forEach(dateKey => {
            const hours = entry.dates.get(dateKey) || 0;
            if (hours > 0) {
              addedDaily[dateKey] = hours;
            }
          });
          completedConflicts.push({
            key: `${existingTask.id}|${entry.resourceId}`,
            taskId: existingTask.id,
            taskName: entry.taskName,
            resourceId: entry.resourceId,
            resourceName: entry.resourceName,
            groupName: existingGroupName,
            dateKeys: addedDates,
            totalHours: roundHoursValue(addedHoursTotal),
            addedDaily,
            mergedDaily: nextDaily,
            resolution: "reopen",
          });
          return;
        }
        const assignedResources = new Set(existingTask.assignedResources || []);
        assignedResources.add(entry.resourceId);
        const updatedTask: Task = {
          ...existingTask,
          startDate: schedule.startDate,
          duration: schedule.duration,
          breakDates: schedule.breakDates,
          actualStart: schedule.actualStart,
          actualFinish: schedule.actualFinish,
          manualWorkingDates,
          constraintDate:
            (existingTask.constraintType ?? "ASAP") === "ASAP"
              ? new Date(schedule.startDate)
              : existingTask.constraintDate,
          work:
            typeof existingTask.work === "number" && existingTask.work > 0
              ? existingTask.work
              : totalHours > 0
                ? totalHours
                : existingTask.work,
          assignedResources: Array.from(assignedResources),
        };
        const taskIndex = tasksNext.findIndex(task => task.id === existingTask.id);
        if (taskIndex >= 0) tasksNext[taskIndex] = updatedTask;
        tasksById.set(existingTask.id, updatedTask);

        const updatedAssignment: TaskAssignment = {
          ...existingAssignment,
          actualDaily: nextDaily,
          actualHours: totalHours,
        };
        const assignmentIndex = assignmentsNext.findIndex(
          assignment => assignment.taskId === existingTask.id && assignment.resourceId === entry.resourceId
        );
        if (assignmentIndex >= 0) assignmentsNext[assignmentIndex] = updatedAssignment;
        assignmentByKey.set(`${existingTask.id}|${entry.resourceId}`, updatedAssignment);

        added.push({
          key: taskKey,
          taskName: entry.taskName,
          resourceId: entry.resourceId,
          resourceName: entry.resourceName,
          dateKeys: addedDates,
          totalHours: roundHoursValue(addedHoursTotal),
          action: "update",
          groupName: existingGroupName,
        });
        return;
      }

      const targetGroup = mappedGroupName ? ensureGroupByName(mappedGroupName) : ensureImportGroup();
      const newTaskId = `task-td-${importTimestamp.getTime()}-${Math.random().toString(36).slice(2, 7)}`;
      const groupTasks = tasksNext.filter(task => task.groupId === targetGroup.id && task.parentId === null);
      const baseOrder =
        groupTasks.length > 0 ? Math.max(...groupTasks.map(task => task.order)) + 1 : 0;
      const totalHours = roundHoursValue(Object.values(nextDaily).reduce((sum, value) => sum + value, 0), 4);

      const newTask: Task = {
        id: newTaskId,
        name: entry.taskName,
        startDate: schedule.startDate,
        duration: schedule.duration,
        dependencies: [],
        status: "todo",
        groupId: targetGroup.id,
        parentId: null,
        isParent: false,
        isCollapsed: false,
        level: 0,
        order: baseOrder,
        taskTypeId: null,
        workUnits: undefined,
        work: totalHours > 0 ? totalHours : undefined,
        assignedResources: [entry.resourceId],
        constraintType: "ASAP",
        constraintDate: new Date(schedule.startDate),
        progress: 0,
        actualStart: schedule.actualStart,
        actualFinish: schedule.actualFinish,
        breakDates: schedule.breakDates,
        manualWorkingDates,
      };
      tasksNext.push(newTask);
      tasksById.set(newTask.id, newTask);

      const newAssignment: TaskAssignment = {
        taskId: newTask.id,
        resourceId: entry.resourceId,
        units: 100,
        actualHours: totalHours,
        actualDaily: nextDaily,
      };
      assignmentsNext.push(newAssignment);
      assignmentByKey.set(`${newTask.id}|${entry.resourceId}`, newAssignment);

      added.push({
        key: taskKey,
        taskName: entry.taskName,
        resourceId: entry.resourceId,
        resourceName: entry.resourceName,
        dateKeys: addedDates,
        totalHours: roundHoursValue(addedHoursTotal),
        action: "create",
        groupName: targetGroup.name,
      });
    });

    return {
      fileName,
      added,
      skipped,
      nextTasksData: tasksNext,
      nextAssignments: assignmentsNext,
      nextGroups: groupsNext,
      newResources: newResourcesWithMatches,
      completedConflicts,
    };
  }, [assignments, buildTaskScheduleFromDates, formatTimeDoctorGroupLabel, groups, resources, tasksData]);

  const buildBudgetImportPreview = useCallback((csvText: string, fileName: string): BudgetImportPreview => {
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
    const rows = parseCsvText(csvText);
    let minDate: Date | null = null;
    let maxDate: Date | null = null;
    let totalHours = 0;
    let rowsCount = 0;
    let serviceTotal = 0;
    let serviceRowsCount = 0;

    if (rows.length === 0) {
      return {
        fileName,
        startDate: null,
        endDate: null,
        selectedStartDate: null,
        dateKeys: [],
        rowsCount: 0,
        totalHours: 0,
        people: [],
        entries: [],
        serviceEntries: [],
        skipped,
        newRoles: [],
      };
    }

    const headerIndexes = getBudgetHeaderIndexes(rows[0]);
    const hasHeader = isBudgetCsv(rows);
    const dataRows = hasHeader ? rows.slice(1) : rows;
    const indexes = {
      dateIndex: headerIndexes.dateIndex >= 0 ? headerIndexes.dateIndex : 0,
      taskIndex: headerIndexes.taskIndex >= 0 ? headerIndexes.taskIndex : 1,
      nameIndex: headerIndexes.nameIndex >= 0 ? headerIndexes.nameIndex : 2,
      roleIndex: headerIndexes.roleIndex >= 0 ? headerIndexes.roleIndex : 3,
      hoursIndex: headerIndexes.hoursIndex >= 0 ? headerIndexes.hoursIndex : 4,
      rateIndex: headerIndexes.rateIndex >= 0 ? headerIndexes.rateIndex : 5,
      amountIndex:
        headerIndexes.amountIndex >= 0 ? headerIndexes.amountIndex : headerIndexes.rateIndex >= 0 ? headerIndexes.rateIndex : 5,
    };
    const serviceNameKeys = new Set<string>();
    dataRows.forEach(row => {
      const roleName = normalizeTextValue(row[indexes.roleIndex] || "");
      const roleKey = normalizeLookupKey(roleName);
      if (roleKey && SERVICE_ROLE_KEYS.includes(roleKey)) {
        const personName = normalizeTextValue(row[indexes.nameIndex] || "");
        const personKey = normalizeLookupKey(personName);
        if (personKey) serviceNameKeys.add(personKey);
      }
    });

    dataRows.forEach((row, index) => {
      const rowNumber = hasHeader ? index + 2 : index + 1;
      const dateRaw = normalizeTextValue(row[indexes.dateIndex] || "");
      const taskName = normalizeTextValue(row[indexes.taskIndex] || "");
      const personName = normalizeTextValue(row[indexes.nameIndex] || "");
      const roleName = normalizeTextValue(row[indexes.roleIndex] || "");
      const hoursRaw = normalizeTextValue(row[indexes.hoursIndex] || "");
      const rateRaw = normalizeTextValue(row[indexes.rateIndex] || "");
      const amountRaw = normalizeTextValue(row[indexes.amountIndex] || "");
      const serviceAmountRaw = amountRaw || rateRaw;
      const roleKey = normalizeLookupKey(roleName);
      const personKeyCandidate = normalizeLookupKey(personName);
      const isServiceRowByRole = roleKey ? SERVICE_ROLE_KEYS.includes(roleKey) : false;
      const personTokenCount = personName ? personName.split(" ").filter(Boolean).length : 0;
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

        const date = parseBudgetDate(dateRaw);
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

        const amount = parseBudgetRate(serviceAmountRaw);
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
          id: `service-import-${normalizeLookupKey(personName)}-${rowNumber}`,
          name: personName,
          date,
          amount,
        });
        serviceRowsCount += 1;
        serviceTotal += amount;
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

      const date = parseBudgetDate(dateRaw);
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

      const hours = parseTimeDoctorDuration(hoursRaw);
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

      const rate = parseBudgetRate(rateRaw);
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

      const personKey = normalizeLookupKey(personName);
      let person = peopleMap.get(personKey);
      if (!person) {
        const parts = normalizeTextValue(personName).split(" ").filter(Boolean);
        const firstName = parts[0] || personName;
        const lastName = parts.slice(1).join(" ");
        person = {
          id: `budget-person-${personKey}`,
          sourceName: personName,
          firstName,
          lastName,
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

      const entryKey = `${normalizeLookupKey(taskName)}|${person.id}`;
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
    roles.forEach(role => {
      roleByName.set(normalizeLookupKey(role.name), role);
    });
    const newRoles: Role[] = [];
    let newRoleIndex = 0;
    roleNames.forEach(roleName => {
      const key = normalizeLookupKey(roleName);
      if (!key) return;
      if (!roleByName.has(key)) {
        const newRole: Role = {
          id: `role-budget-${Date.now()}-${newRoleIndex}`,
          name: roleName,
          color: "#E5E7EB",
        };
        newRoleIndex += 1;
        roleByName.set(key, newRole);
        newRoles.push(newRole);
      }
    });

    const people: BudgetImportPerson[] = [];
    const resourceNameTokensCache = new Map<string, string[]>();
    const getResourceTokens = (resource: Resource) => {
      if (resourceNameTokensCache.has(resource.id)) return resourceNameTokensCache.get(resource.id)!;
      const tokens = normalizeLookupKey(`${resource.firstName} ${resource.lastName}`)
        .split(" ")
        .filter(Boolean);
      resourceNameTokensCache.set(resource.id, tokens);
      return tokens;
    };

    peopleMap.forEach(person => {
      const roleNameList = Array.from(person.roleNames).filter(Boolean);
      const rateValues = Array.from(person.rateValues);
      const conflicts: string[] = [];
      const roleName = roleNameList[0] || "";
      if (roleNameList.length > 1) conflicts.push("Несколько ролей");
      const hourlyRate = rateValues[0] ?? 0;
      if (rateValues.length > 1) conflicts.push("Несколько ставок");
      const roleId = roleName ? roleByName.get(normalizeLookupKey(roleName))?.id ?? null : null;

      const normalizedSource = normalizeLookupKey(person.sourceName);
      const sourceTokens = normalizedSource.split(" ").filter(Boolean);
      const exactMatches: Resource[] = [];
      const similarMatches: { resource: Resource; score: number }[] = [];
      resources.forEach(resource => {
        const fullNameKey = normalizeLookupKey(`${resource.firstName} ${resource.lastName}`);
        const nicknameKey = resource.nickname ? normalizeLookupKey(resource.nickname) : "";
        if (normalizedSource && (normalizedSource === fullNameKey || (nicknameKey && normalizedSource === nicknameKey))) {
          exactMatches.push(resource);
          return;
        }
        const tokens = getResourceTokens(resource);
        const score = sourceTokens.filter(token => tokens.includes(token)).length;
        if (score > 0) {
          similarMatches.push({ resource, score });
        }
      });
      similarMatches.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.resource.firstName.localeCompare(b.resource.firstName, "ru");
      });

      const matchCandidates: BudgetImportMatchCandidate[] = [];
      const seen = new Set<string>();
      exactMatches.forEach(resource => {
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

      const matchedResourceId =
        exactMatches[0]?.id ?? (similarMatches.length === 1 ? similarMatches[0].resource.id : null);

      people.push({
        id: person.id,
        sourceName: person.sourceName,
        firstName: person.firstName,
        lastName: person.lastName,
        roleName,
        roleId,
        hourlyRate,
        matchedResourceId,
        matchCandidates,
        conflicts,
      });
    });

    people.sort((a, b) => a.sourceName.localeCompare(b.sourceName, "ru"));

    return {
      fileName,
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
  }, [resources, roles]);

  const buildBudgetImportResult = useCallback((preview: BudgetImportPreview) => {
    const techTaskGroupNameByTaskKey = (() => {
      const csvText = pastPeriodDataset?.techWorksCsv;
      if (!csvText) return null;
      const rows = parseCsvText(csvText);
      if (rows.length === 0) return null;
      const header = rows[0].map(normalizeHeaderCell);
      const taskIndex = findHeaderIndex(header, ["задача", "task"]);
      const groupIndex = findHeaderIndex(header, ["группа", "group"]);
      const hasHeader = taskIndex >= 0 || groupIndex >= 0;
      const effectiveTaskIndex = taskIndex >= 0 ? taskIndex : 0;
      const effectiveGroupIndex = groupIndex >= 0 ? groupIndex : 1;
      const dataRows = hasHeader ? rows.slice(1) : rows;
      const map = new Map<string, string>();
      dataRows.forEach(row => {
        const taskName = normalizeTextValue(row[effectiveTaskIndex] || "");
        const groupName = normalizeTextValue(row[effectiveGroupIndex] || "");
        const key = normalizeLookupKey(taskName);
        if (!key || !groupName) return;
        map.set(key, groupName);
      });
      return map;
    })();

    const createdAt = Date.now();
    const groupsNext: Group[] = [];
    const groupByKey = new Map<string, Group>();
    let nextGroupOrder = 0;
    let createdGroupIndex = 0;
    const ensureGroupByName = (name: string) => {
      const key = normalizeLookupKey(name);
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
    const roleById = new Map(rolesNext.map(role => [role.id, role]));
    const resourceByIdLocal = new Map(resources.map(resource => [resource.id, resource]));
    const resourceIdByPerson = new Map<string, string>();
    const resourcesNextMap = new Map<string, Resource>();

    preview.people.forEach((person, index) => {
      const matched = person.matchedResourceId ? resourceByIdLocal.get(person.matchedResourceId) || null : null;
      const role = person.roleId ? roleById.get(person.roleId) || null : null;
      const resourceId = matched ? matched.id : `res-budget-${createdAt}-${index}`;
      if (!resourcesNextMap.has(resourceId)) {
        const resource: Resource = {
          id: resourceId,
          firstName: matched?.firstName ?? person.firstName,
          lastName: matched?.lastName ?? person.lastName,
          nickname: matched?.nickname ?? person.sourceName,
          roleId: person.roleId,
          color: matched?.color ?? role?.color ?? "#E5E7EB",
          maxUnits: matched?.maxUnits ?? HOURS_PER_DAY * 5,
          hourlyRate: person.hourlyRate,
          isActive: true,
        };
        resourcesNextMap.set(resourceId, resource);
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
      maxUnits: resource.maxUnits ?? HOURS_PER_DAY * 5,
    }));
    const resourcePaymentsNext: ResourcePayment[] = [];
    const resourceCalendarsNext: ResourceCalendar[] = resourcesNext.map(resource => ({
      resourceId: resource.id,
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay: HOURS_PER_DAY,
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

    const parseGroupNumberParts = (value: string) => {
      const match = value.match(/^(\d+(?:[.,]\d+)*)/);
      if (!match) return null;
      const parts = match[1]
        .replace(/,/g, ".")
        .split(".")
        .map(part => Number(part))
        .filter(part => !Number.isNaN(part));
      return parts.length > 0 ? parts : null;
    };

    const getGroupSortMeta = (group: Group) => {
      const normalizedName = normalizeTextValue(group.name);
      const lowerName = normalizedName.toLowerCase();
      const coursePrefix = "курс ";
      const taCoursePrefix = "та курс ";
      if (lowerName.startsWith(coursePrefix)) {
        const rest = normalizedName.slice(coursePrefix.length).trim();
        return {
          kind: 0,
          numberParts: parseGroupNumberParts(rest),
          name: normalizedName,
        };
      }
      if (lowerName.startsWith(taCoursePrefix)) {
        const rest = normalizedName.slice(taCoursePrefix.length).trim();
        return {
          kind: 1,
          numberParts: parseGroupNumberParts(rest),
          name: normalizedName,
        };
      }
      return {
        kind: 2,
        numberParts: null,
        name: normalizedName,
      };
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
      .sort((a, b) => a.taskName.localeCompare(b.taskName, "ru"))
      .forEach((entry, index) => {
        const resourceId = resourceIdByPerson.get(entry.personId);
        if (!resourceId) return;
        const dateKeyList = Object.keys(entry.dateHours).sort();
        if (dateKeyList.length === 0) return;
        // В факте сохраняем дату как есть (включая выходные). Для корректного отображения выходных
        // в Gantt помечаем их как manualWorkingDates.
        const schedule = buildTaskScheduleFromDates(dateKeyList, { respectWorkingDays: false });
        const manualWorkingDates = mergeManualWorkingDatesFromDateKeys(undefined, dateKeyList);
        const taskId = `task-budget-${createdAt}-${index}`;
        const mappedGroupName =
          (techTaskGroupNameByTaskKey ? techTaskGroupNameByTaskKey.get(normalizeLookupKey(entry.taskName)) : null) ??
          getMappedGroupName(entry.taskName);
        const targetGroup = ensureGroupByName(mappedGroupName ?? BUDGET_IMPORT_GROUP_NAME);
        const order = getNextGroupOrder(targetGroup.id);
        const newTask: Task = {
          id: taskId,
          name: entry.taskName,
          startDate: schedule.startDate,
          duration: schedule.duration,
          dependencies: [],
          status: "todo",
          groupId: targetGroup.id,
          parentId: null,
          isParent: false,
          isCollapsed: false,
          level: 0,
          order,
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
        };
        tasksNext.push(newTask);

        const actualDaily = { ...entry.dateHours };
        const actualHours = roundHoursValue(
          Object.values(actualDaily).reduce((sum, value) => sum + value, 0),
          4
        );
        assignmentsNext.push({
          taskId: taskId,
          resourceId,
          units: 100,
          actualHours,
          actualDaily,
        });
      });

    const groupsSorted = [...groupsNext].sort((a, b) => {
      const left = getGroupSortMeta(a);
      const right = getGroupSortMeta(b);
      if (left.kind !== right.kind) return left.kind - right.kind;
      if (left.kind < 2) {
        const numberCompare = compareNumberParts(left.numberParts, right.numberParts);
        if (numberCompare !== 0) return numberCompare;
      }
      return left.name.localeCompare(right.name, "ru");
    });
    const groupsFinal = groupsSorted.map((group, index) => ({ ...group, order: index }));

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
  }, [buildTaskScheduleFromDates, pastPeriodDataset?.techWorksCsv, resources, roles]);

  const parseDateInput = (value: string) => {
    if (value.includes(".")) {
      const [day, month, rawYear] = value.split(".").map((part) => Number(part));
      if (!day || !month || !rawYear) return new Date();
      const year = rawYear < 100 ? 2000 + rawYear : rawYear;
      return new Date(year, month - 1, day);
    }
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return new Date();
    return new Date(year, month - 1, day);
  };

  const formatShortDate = (date: Date) => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}.${month}`;
  };

  const formatLongDate = (date: Date) => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = String(date.getFullYear()).padStart(4, "0");
    return `${day}.${month}.${year}`;
  };

  const parseLocaleNumber = (value: string) => {
    const normalized = value.replace(/\s/g, "").replace(",", ".");
    if (!normalized) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const roundUpTo = (value: number, decimals: number) => {
    const factor = 10 ** decimals;
    return Math.ceil(value * factor - 1e-9) / factor;
  };

  const roundTo = (value: number, decimals: number) => {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  };

  const formatDecimalInput = (value: number | null | undefined, decimals: number) => {
    if (value === null || value === undefined || Number.isNaN(value)) return "";
    const rounded = roundTo(value, decimals);
    const fixed = rounded.toFixed(decimals);
    const trimmed = fixed.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
    return trimmed.replace(".", ",");
  };

  const normalizeSegmentMetricInput = (value: unknown) => normalizeSegmentMetricValue(value);

  const parseOptionalSegmentMetricInput = (value: string): number | undefined | null => {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = parseLocaleNumber(trimmed);
    if (parsed === null) return null;
    return normalizeSegmentMetricInput(parsed);
  };

  const hasSegmentMetric = (segments: TaskSegment[], field: "loadHours" | "unitCount") =>
    segments.some(segment => normalizeSegmentMetricInput(segment[field]) !== undefined);

  const getSegmentMetricSum = (
    segments: TaskSegment[],
    field: "loadHours" | "unitCount"
  ): number | undefined => {
    let hasValue = false;
    let sum = 0;
    segments.forEach(segment => {
      const value = normalizeSegmentMetricInput(segment[field]);
      if (value === undefined) return;
      hasValue = true;
      sum += value;
    });
    if (!hasValue) return undefined;
    return roundTo(sum, 1);
  };

  const distributeSegmentMetricByDuration = (
    segments: TaskSegment[],
    totalValue: number | undefined,
    field: "loadHours" | "unitCount"
  ) => {
    const normalizedTotal = normalizeSegmentMetricInput(totalValue);
    if (normalizedTotal === undefined || segments.length === 0) return segments;
    if (hasSegmentMetric(segments, field)) return segments;
    const getSafeDuration = (value: number) => Math.max(1, Math.floor(value || 1));
    const totalDuration = segments.reduce((sum, segment) => sum + getSafeDuration(segment.duration), 0);
    if (totalDuration <= 0) return segments;
    let distributed = 0;
    return segments.map((segment, index) => {
      const duration = getSafeDuration(segment.duration);
      const isLast = index === segments.length - 1;
      const raw = isLast
        ? normalizedTotal - distributed
        : roundTo((normalizedTotal * duration) / totalDuration, 1);
      const value = roundTo(Math.max(0, raw), 1);
      distributed = roundTo(distributed + value, 1);
      if (field === "loadHours") {
        return { ...segment, loadHours: value };
      }
      return { ...segment, unitCount: value };
    });
  };

  const hydrateSegmentMetricsFromTask = (task: Task, segments: TaskSegment[]) => {
    const withLoadHours = distributeSegmentMetricByDuration(segments, task.work, "loadHours");
    return distributeSegmentMetricByDuration(withLoadHours, task.workUnits, "unitCount");
  };

  const getPopupPosition = (trigger: HTMLElement | null, offsetY = 6, offsetX = 0) => {
    if (!trigger) return null;
    const rect = trigger.getBoundingClientRect();
    return {
      top: rect.bottom + offsetY + window.scrollY,
      left: rect.left + offsetX + window.scrollX,
    };
  };

  const stopMouseDown = (event: React.MouseEvent) => {
    event.stopPropagation();
  };

  const startTaskInteraction = (
    task: Task,
    mode: 'move' | 'resize-start' | 'resize-end',
    event: React.MouseEvent,
    segmentIndex?: number
  ) => {
    if (task.isParent) return;
    event.preventDefault();
    event.stopPropagation();
    setGanttDragState(null);
    ganttInteractionMovedRef.current = false;
    if (mode !== "move") {
      segmentClickCandidateRef.current = null;
    }
    const timelineLeft = getTimelineLeftOffset();
    const startPointerDayIndex = getPointerDayIndex(event.clientX, timelineLeft);
    setGanttInteraction({
      taskId: task.id,
      mode,
      segmentIndex,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPointerDayIndex,
      timelineLeft,
      originStartDate: new Date(task.startDate),
      originDuration: task.duration,
      originBreakDates: [...(task.breakDates || [])],
      originManualWorkingDates: [...(task.manualWorkingDates || [])],
    });
  };

  const startTimelinePan = (event: React.MouseEvent) => {
    if (event.button !== 0) return;
    if (ganttInteraction || ganttDragState) return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-gantt-bar="true"]')) return;
    const allowPan =
      isSpacePressed ||
      Boolean(target.closest('[data-gantt-cell="true"]')) ||
      target === event.currentTarget;
    if (!allowPan) return;
    const container = ganttScrollRef.current;
    if (!container) return;
    event.preventDefault();
    setIsPanning(true);
    panStateRef.current = {
      startX: event.clientX,
      startScrollLeft: container.scrollLeft,
      lastDelta: 0,
      rafId: null,
    };
  };

  const assignmentsByTaskIdMap = useMemo(() => {
    const map = new Map<string, TaskAssignment[]>();
    assignments.forEach(assignment => {
      if (!map.has(assignment.taskId)) {
        map.set(assignment.taskId, []);
      }
      map.get(assignment.taskId)!.push(assignment);
    });
    return map;
  }, [assignments]);

  const assignmentsByResourceIdMap = useMemo(() => {
    const map = new Map<string, TaskAssignment[]>();
    assignments.forEach(assignment => {
      if (!map.has(assignment.resourceId)) {
        map.set(assignment.resourceId, []);
      }
      map.get(assignment.resourceId)!.push(assignment);
    });
    return map;
  }, [assignments]);

  const resourceCalcComplexityScore = useMemo(
    () => tasksData.length * Math.max(1, assignments.length),
    [assignments.length, tasksData.length]
  );
  const shouldUseLightweightResourceCalcs =
    resourceCalcComplexityScore > MAX_RESOURCE_CALC_COMPLEXITY_SCORE;

  const getTaskAssignments = useCallback(
    (taskId: string) => assignmentsByTaskIdMap.get(taskId) || [],
    [assignmentsByTaskIdMap]
  );

  const getAssignmentActualHours = (assignment: TaskAssignment) => {
    if (assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0) {
      return Object.values(assignment.actualDaily).reduce((sum, value) => sum + value, 0);
    }
    return assignment.actualHours || 0;
  };

  const getTaskActualHours = (taskId: string, list: TaskAssignment[] = assignments) => {
    const total = list
      .filter(assignment => assignment.taskId === taskId)
      .reduce((sum, assignment) => sum + getAssignmentActualHours(assignment), 0);
    return roundHoursValue(total, 4);
  };

  const getTaskSegmentHours = (task: Task): number | undefined => {
    if (!task.segments || task.segments.length === 0) return undefined;
    if (!hasSegmentMetric(task.segments, "loadHours")) return undefined;
    return getSegmentMetricSum(task.segments, "loadHours");
  };

  const getTaskWorkHours = (task: Task) => {
    const segmentHours = getTaskSegmentHours(task);
    if (segmentHours !== undefined) {
      return segmentHours;
    }

    // FIX: Если task.work явно установлен - используем его (включая импорт из сценария с hoursOverride)
    // Раньше проверялось только для завершённых задач, что приводило к рассинхронизации
    // между Gantt (использовал hoursOverride) и загрузкой (использовала каталог)
    if (typeof task.work === "number" && task.work > 0) {
      return task.work;
    }
    const norm = getWorkNormForTaskType(task.taskTypeId);
    return calculateWorkHoursFromNorm(task, norm ?? null);
  };

  const getTaskDailyCapacityHours = (taskId: string, date?: Date) => {
    const taskAssignments = getTaskAssignments(taskId);
    if (taskAssignments.length === 0) return 0;
    const task = tasksData.find(item => item.id === taskId);
    const targetDate = date ?? task?.startDate ?? new Date();
    return taskAssignments.reduce((sum, assignment) => {
      const resource = resources.find(item => item.id === assignment.resourceId);
      if (!resource || resource.isActive === false) return sum;
      const calendar = getResourceCalendar(resource.id, targetDate);
      return sum + (assignment.units / 100) * calendar.workingHoursPerDay;
    }, 0);
  };

  const applyAutoDurations = (taskList: Task[]) =>
    taskList.map(task => {
      if (task.isParent) return task;
      const workHours = getTaskWorkHours(task);
      if (workHours <= 0) return syncTaskToCanonicalSchedule(task).task;
      // Explicit day-by-day load profile (scenario transfer) is authoritative.
      // Do not stretch duration from units/capacity fallback for such tasks.
      if (hasTaskPlannedDailyProfile(task)) {
        return syncTaskToCanonicalSchedule({ ...task, work: workHours }).task;
      }
      const dailyCapacity = getTaskDailyCapacityHours(task.id, task.startDate);
      if (dailyCapacity <= 0) {
        return syncTaskToCanonicalSchedule({ ...task, work: workHours }).task;
      }
      const computedDuration = Math.max(1, Math.ceil(workHours / dailyCapacity));
      // Не уменьшаем существующую duration, если она больше вычисленной
      // (например, для задач из сценария с учётом занятости ресурса)
      if (task.duration >= computedDuration) {
        return syncTaskToCanonicalSchedule({ ...task, work: workHours }).task;
      }
      return syncTaskToCanonicalSchedule({ ...task, duration: computedDuration, work: workHours }).task;
    });

  const tasksForSchedule = useMemo(() => {
    const base = applyAutoDurations(tasksData);
    if (shouldUseLightweightResourceCalcs) {
      return base;
    }
    const resourceByIdMap = new Map(resources.map(resource => [resource.id, resource]));

    let current = base;
    let lastSpillJson = "";
    let progress = createLevelingProgressState();

    for (let iteration = 0; iteration < MAX_LEVELING_ITERATIONS; iteration += 1) {
      const scheduled = calculateSchedule(current, projectStartDate).map(task => syncTaskToCanonicalSchedule(task).task);
      const plannedAllocation = calculatePlannedResourceAllocation({
        activeResources,
        tasks: scheduled,
        groups,
        assignmentsByResourceIdMap,
        assignmentsByTaskIdMap,
        resourceByIdMap,
        getTaskWorkHours,
        getResourceCalendar,
        isResourceAvailableOnDate,
        maxAllocationDays: MAX_LEVELING_ALLOCATION_DAYS,
        skipParentTasks: true,
      });
      const spillover = plannedAllocation.spilloverByTaskId;
      if (spillover.size === 0) break;

      const spillJson = JSON.stringify([...spillover.entries()].sort(([a], [b]) => a.localeCompare(b)));
      if (spillJson === lastSpillJson) break;
      lastSpillJson = spillJson;
      const totalSpillHours = Array.from(spillover.values()).reduce((sum, value) => sum + value, 0);
      progress = evaluateLevelingProgress(progress, totalSpillHours);
      if (progress.shouldStop) break;

      current = current.map(task => {
        if (task.isParent) return task;
        if (hasTaskPlannedDailyProfile(task)) return task;
        const spillHours = spillover.get(task.id) || 0;
        if (spillHours <= 0.001) return task;
        const dailyCapacity = getTaskDailyCapacityHours(task.id, task.startDate);
        const safeCapacity = dailyCapacity > 0 ? dailyCapacity : HOURS_PER_DAY;
        const extraDays = Math.max(1, Math.ceil(spillHours / safeCapacity));
        return {
          ...task,
          duration: clampTaskDurationForLeveling(task.duration, extraDays),
        };
      }).map(task => syncTaskToCanonicalSchedule(task).task);
    }

    return current.map(task => syncTaskToCanonicalSchedule(task).task);
  }, [
    activeResources,
    assignmentsByResourceIdMap,
    assignmentsByTaskIdMap,
    groups,
    projectStartDate,
    resourceCalendars,
    resourceLoads,
    resources,
    shouldUseLightweightResourceCalcs,
    tasksData,
  ]);

  // Автоматический пересчет расписания при изменении задач (Forward Pass algorithm)
  const tasks = useMemo(() => {
    const scheduled = calculateSchedule(tasksForSchedule, projectStartDate);
    const synced = scheduled.map(task => syncTaskToCanonicalSchedule(task).task);
    if (process.env.NODE_ENV !== "production") {
      const mismatchCount = synced.reduce(
        (count, task) => (task.isParent || isTaskCanonicalScheduleConsistent(task) ? count : count + 1),
        0
      );
      if (mismatchCount > 0) {
        console.warn("[canonical-schedule] Обнаружены несогласованные задачи после синхронизации", {
          mismatchCount,
        });
      }
    }
    return synced;
  }, [tasksForSchedule, projectStartDate]);

  const ganttSelectedGroupIdsForFilter = useMemo(() => {
    if (ganttGroupFilterImplicitAll) {
      return [];
    }
    if (ganttGroupFilterIds.length === 0) {
      return [GANTT_EMPTY_GROUP_FILTER_ID];
    }
    return ganttGroupFilterIds;
  }, [ganttGroupFilterIds, ganttGroupFilterImplicitAll]);

  const ganttSelectedResourceIdsForFilter = useMemo(() => {
    if (ganttResourceFilterImplicitAll) {
      return [];
    }
    if (ganttResourceFilterIds.length === 0 && !ganttIncludeUnassigned) {
      return [GANTT_EMPTY_RESOURCE_FILTER_ID];
    }
    return ganttResourceFilterIds;
  }, [ganttIncludeUnassigned, ganttResourceFilterIds, ganttResourceFilterImplicitAll]);

  const ganttIncludeUnassignedForFilter = ganttResourceFilterImplicitAll
    ? false
    : ganttIncludeUnassigned;

  const ganttFilteredTasks = useMemo(() => {
    return filterTasksForGantt(tasks, assignmentsByTaskIdMap, {
      selectedGroupIds: ganttSelectedGroupIdsForFilter,
      selectedResourceIds: ganttSelectedResourceIdsForFilter,
      includeUnassigned: ganttIncludeUnassignedForFilter,
    });
  }, [
    assignmentsByTaskIdMap,
    ganttIncludeUnassignedForFilter,
    ganttSelectedGroupIdsForFilter,
    ganttSelectedResourceIdsForFilter,
    tasks,
  ]);

  const [collapseLastWeek, setCollapseLastWeek] = useState(false);
  const [collapseOlderPeriod, setCollapseOlderPeriod] = useState(false);

  const todayDayIndex = useMemo(() => {
    return getDayIndexFromDate(new Date());
  }, [projectStartDate]);

  const yesterdayDayIndex = Math.max(0, todayDayIndex - 1);
  const dayBeforeYesterdayIndex = Math.max(0, todayDayIndex - 2);
  const lastWeekStartDayIndex = Math.max(0, dayBeforeYesterdayIndex - 6);

  // Видимые задачи с учетом свернутых родителей и скрытых периодов, отсортированные по order
  const visibleTasks = useMemo(() => {
    return ganttFilteredTasks
      .filter(task => {
        // Если есть родитель и он свернут - скрываем
        if (task.parentId) {
          const parent = ganttFilteredTasks.find(t => t.id === task.parentId);
          if (parent && parent.isCollapsed) return false;
        }

        if (collapseLastWeek || collapseOlderPeriod) {
          const workingDates = getTaskWorkingDates(task);
          const fallbackDate = alignToTaskWorkingDayForward(
            task.startDate,
            getTaskBreakDateSet(task),
            getTaskManualWorkingDateSet(task)
          );
          const startDate = workingDates.length > 0 ? workingDates[0] : fallbackDate;
          const endDate =
            workingDates.length > 0 ? workingDates[workingDates.length - 1] : fallbackDate;
          const startIndex = getDayIndexFromDate(startDate);
          const endIndex = getDayIndexFromDate(endDate);
          const shouldHideOlder = collapseOlderPeriod && endIndex < lastWeekStartDayIndex;
          const shouldHideLastWeek =
            collapseLastWeek &&
            startIndex >= lastWeekStartDayIndex &&
            endIndex <= dayBeforeYesterdayIndex;
          const shouldHideFullyInPast =
            collapseOlderPeriod && collapseLastWeek && endIndex < yesterdayDayIndex;

          if (shouldHideFullyInPast) {
            return false;
          }
          if (shouldHideOlder) {
            return false;
          }
          if (shouldHideLastWeek) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [
    ganttFilteredTasks,
    collapseLastWeek,
    collapseOlderPeriod,
    lastWeekStartDayIndex,
    dayBeforeYesterdayIndex,
  ]);

  const visibleGroupIds = useMemo(
    () => new Set(visibleTasks.map(task => task.groupId)),
    [visibleTasks]
  );

  const ganttRenderableGroups = useMemo(() => {
    const sortedGroups = [...groups].sort((a, b) => a.order - b.order);
    if (ganttGroupFilterImplicitAll) {
      return sortedGroups;
    }
    const selectedGroupIds = new Set(ganttGroupFilterIds);
    return sortedGroups.filter(
      group => selectedGroupIds.has(group.id) && visibleGroupIds.has(group.id)
    );
  }, [ganttGroupFilterIds, ganttGroupFilterImplicitAll, groups, visibleGroupIds]);

  useEffect(() => {
    const currentSnapshot = createSnapshot();
    if (isApplyingHistoryRef.current) {
      historySnapshotRef.current = currentSnapshot;
      isApplyingHistoryRef.current = false;
      return;
    }
    const previousSnapshot = historySnapshotRef.current;
    if (previousSnapshot) {
      const sectionChanges = buildSectionChanges(previousSnapshot, currentSnapshot);
      if (sectionChanges.length > 0) {
        const scopeHistory = historyRef.current[activeHistoryScope];
        scopeHistory.past.push({
          scope: activeHistoryScope,
          changes: sectionChanges,
          createdAt: Date.now(),
        });
        if (scopeHistory.past.length > MAX_HISTORY_ENTRIES_PER_SCOPE) {
          scopeHistory.past.splice(0, scopeHistory.past.length - MAX_HISTORY_ENTRIES_PER_SCOPE);
        }
        scopeHistory.future = [];
      }
    }
    historySnapshotRef.current = currentSnapshot;
  }, [activeHistoryScope, createSnapshot]);

  const applyModuleHistory = useCallback(
    (direction: HistoryDirection) => {
      const scopeHistory = historyRef.current[activeHistoryScope];
      const sourceStack = direction === "undo" ? scopeHistory.past : scopeHistory.future;
      const targetStack = direction === "undo" ? scopeHistory.future : scopeHistory.past;
      if (sourceStack.length === 0) return;

      let nextSnapshot = createSnapshot();
      let hasApplied = false;

      while (sourceStack.length > 0) {
        const entry = sourceStack.pop();
        if (!entry) break;
        const result = applyHistoryEntryWithConflictSkip(nextSnapshot, entry, direction);
        targetStack.push(entry);
        nextSnapshot = result.nextSnapshot;
        if (result.appliedChanges.length > 0) {
          hasApplied = true;
          break;
        }
      }

      if (!hasApplied) return;
      isApplyingHistoryRef.current = true;
      historySnapshotRef.current = nextSnapshot;
      applySnapshot(nextSnapshot);
    },
    [activeHistoryScope, applySnapshot, createSnapshot]
  );

  const undoHistory = useCallback(() => {
    applyModuleHistory("undo");
  }, [applyModuleHistory]);

  const redoHistory = useCallback(() => {
    applyModuleHistory("redo");
  }, [applyModuleHistory]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.isComposing) return;
      if (!document.hasFocus() || document.visibilityState !== "visible") return;
      if (isEditableUndoTarget(event.target, document.activeElement)) return;
      const direction = resolveHistoryDirectionFromHotkey(event, historyHotkeyPlatform);
      if (!direction) return;
      event.preventDefault();
      if (direction === "redo") {
        redoHistory();
      } else {
        undoHistory();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [historyHotkeyPlatform, redoHistory, undoHistory]);

  const tasksById = useMemo(() => {
    return new Map(tasks.map(task => [task.id, task]));
  }, [tasks]);

  const ganttFilteredTaskIds = useMemo(
    () => new Set(ganttFilteredTasks.map(task => task.id)),
    [ganttFilteredTasks]
  );

  const getResourceInitial = (resource: Resource) =>
    resource.firstName?.charAt(0) || resource.lastName?.charAt(0) || "?";

  const resourceById = useMemo(
    () => new Map(resources.map(resource => [resource.id, resource])),
    [resources]
  );
  const sortedResources = useMemo(() => {
    return [...resources].sort((a, b) => getResourceDisplayName(a).localeCompare(getResourceDisplayName(b), "ru"));
  }, [resources]);
  const heatmapSortedResources = useMemo(() => {
    return [...resources].sort(compareResourcesByLastName);
  }, [resources]);
  const activeHeatmapResources = useMemo(
    () => heatmapSortedResources.filter(resource => resource.isActive !== false),
    [heatmapSortedResources]
  );
  const inactiveHeatmapResources = useMemo(
    () => heatmapSortedResources.filter(resource => resource.isActive === false),
    [heatmapSortedResources]
  );

  const renderHeatmapResourceRow = (resource: Resource) => {
    return (
      <div key={resource.id} className="flex border-b border-brand-gray">
        <div
          className="flex items-center gap-2 px-3 border-r border-brand-gray bg-white sticky left-0"
          style={{
            width: `${TASK_NAME_WIDTH}px`,
            minWidth: `${TASK_NAME_WIDTH}px`,
            zIndex: 20,
          }}
        >
          <div
            className="w-4 h-4 rounded-full"
            style={{ backgroundColor: resource.color }}
          />
          <span className="text-xs text-brand-black truncate">
            {getHeatmapResourceName(resource)}
          </span>
        </div>
        <div className="flex">
          {leftSpacerWidth > 0 && (
            <div
              aria-hidden="true"
              style={{ width: `${leftSpacerWidth}px`, minWidth: `${leftSpacerWidth}px`, height: "24px" }}
            />
          )}
          {visibleTimelineColumns.map((column) => {
            if (column.kind === "collapsed") {
              return (
                <div
                  key={`collapsed-${column.hiddenKind}-${column.startIndex}-${column.endIndex}`}
                  aria-hidden="true"
                  className="border-r border-brand-gray bg-brand-gray/30"
                  style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px`, height: "24px" }}
                  title={`Свернуто: ${column.rangeLabel}`}
                />
              );
            }
            const day = column.day;
            const available = isResourceAvailableOnDate(resource.id, day.date);
            const loadData = getResourceLoadForDate(resource.id, day.date);
            const roundedLoad = Math.round(loadData.percent);
            const hasHours = loadData.totalHours > 0;
            const cellClass = !available && !hasHours
              ? "bg-surface-muted"
              : loadData.percent > 100
              ? "bg-danger-soft"
              : loadData.percent >= 80
              ? "bg-brand-gray/60"
              : loadData.percent >= 60
              ? "bg-accent-soft"
              : "bg-success-soft";
            const finalCellClass = day.isDeadline ? "bg-red-100/70" : cellClass;
            const hoursLabel = formatHoursLabel(loadData.totalHours);
            return (
              <div
                key={`${resource.id}-${day.index}`}
                className={`border-r border-brand-gray ${finalCellClass} flex items-center justify-center text-[10px] font-semibold ${
                  available || hasHours ? "text-brand-black/70" : "text-brand-black/40"
                }`}
                style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px`, height: "24px" }}
                title={
                  available
                    ? `Загрузка: ${formatHoursLabel(loadData.totalHours)} (${roundedLoad}%)`
                    : hasHours
                    ? `Нерабочий день: ${formatHoursLabel(loadData.totalHours)} (${roundedLoad}%)`
                    : "Нерабочий день"
                }
              >
                {hoursLabel}
              </div>
            );
          })}
          {rightSpacerWidth > 0 && (
            <div
              aria-hidden="true"
              style={{ width: `${rightSpacerWidth}px`, minWidth: `${rightSpacerWidth}px`, height: "24px" }}
            />
          )}
        </div>
      </div>
    );
  };

  const scenarioResourceById = useMemo(
    () => new Map(scenarioResourcesView.map(resource => [resource.id, resource])),
    [scenarioResourcesView]
  );
  const scenarioSortedResources = useMemo(() => {
    return [...scenarioResourcesView].sort((a, b) =>
      getResourceDisplayName(a).localeCompare(getResourceDisplayName(b), "ru")
    );
  }, [scenarioResourcesView]);

  const getResourceNameById = (resourceId: string) => {
    const resource = resourceById.get(resourceId);
    return resource ? getResourceDisplayName(resource) : "—";
  };

  const getScenarioResourceNameById = (resourceId: string) => {
    const resource = scenarioResourceById.get(resourceId);
    return resource ? getResourceDisplayName(resource) : "—";
  };

  const analyticsRoleSelectionLabel = useMemo(
    () => formatSelectionLabel(analyticsRoleIds, getRoleName),
    [analyticsRoleIds, roles]
  );

  const analyticsResourceSelectionLabel = useMemo(
    () => formatSelectionLabel(analyticsResourceIds, getResourceNameById),
    [analyticsResourceIds, resourceById]
  );

  const sortedGroupsForGanttFilter = useMemo(
    () => [...groups].sort((a, b) => a.order - b.order),
    [groups]
  );
  const allGanttGroupIds = useMemo(
    () => sortedGroupsForGanttFilter.map(group => group.id),
    [sortedGroupsForGanttFilter]
  );
  const allGanttResourceIds = useMemo(
    () => sortedResources.map(resource => resource.id),
    [sortedResources]
  );
  const isGanttGroupDraftSelected = (groupId: string) =>
    ganttGroupFilterDraftImplicitAll || ganttGroupFilterDraftIds.includes(groupId);
  const isGanttResourceDraftSelected = (resourceId: string) =>
    ganttResourceFilterDraftImplicitAll || ganttResourceFilterDraftIds.includes(resourceId);
  const isGanttUnassignedDraftSelected =
    ganttResourceFilterDraftImplicitAll || ganttIncludeUnassignedDraft;
  const ganttGroupDraftSelectedCount = ganttGroupFilterDraftImplicitAll
    ? allGanttGroupIds.length
    : ganttGroupFilterDraftIds.length;
  const ganttResourceDraftSelectedCount = ganttResourceFilterDraftImplicitAll
    ? allGanttResourceIds.length + 1
    : ganttResourceFilterDraftIds.length + (ganttIncludeUnassignedDraft ? 1 : 0);
  const isGanttGroupDraftFullyCleared =
    !ganttGroupFilterDraftImplicitAll && ganttGroupFilterDraftIds.length === 0;
  const isGanttResourceDraftFullyCleared =
    !ganttResourceFilterDraftImplicitAll &&
    ganttResourceFilterDraftIds.length === 0 &&
    !ganttIncludeUnassignedDraft;

  const hasProjectData = useMemo(() => {
    return (
      tasksData.length > 0 ||
      groups.length > 0 ||
      roles.length > 0 ||
      taskTypes.length > 0 ||
      workNorms.length > 0 ||
      resources.length > 0 ||
      assignments.length > 0 ||
      resourceRates.length > 0 ||
      resourceLoads.length > 0 ||
      resourcePayments.length > 0 ||
      serviceExpenses.length > 0
    );
  }, [
    assignments.length,
    groups.length,
    resourceLoads.length,
    resourcePayments.length,
    resourceRates.length,
    resources.length,
    roles.length,
    taskTypes.length,
    tasksData.length,
    workNorms.length,
    serviceExpenses.length,
  ]);

  const resourceRatesByResource = useMemo(() => {
    const map = new Map<string, ResourceRateEntry[]>();
    resourceRates.forEach(entry => {
      if (!map.has(entry.resourceId)) {
        map.set(entry.resourceId, []);
      }
      map.get(entry.resourceId)!.push(entry);
    });
    map.forEach(entries => {
      entries.sort((a, b) => normalizeDate(a.effectiveDate).getTime() - normalizeDate(b.effectiveDate).getTime());
    });
    return map;
  }, [resourceRates]);

  const resourceLoadsByResource = useMemo(() => {
    const map = new Map<string, ResourceLoadEntry[]>();
    resourceLoads.forEach(entry => {
      if (!map.has(entry.resourceId)) {
        map.set(entry.resourceId, []);
      }
      map.get(entry.resourceId)!.push(entry);
    });
    map.forEach(entries => {
      entries.sort((a, b) => normalizeDate(a.effectiveDate).getTime() - normalizeDate(b.effectiveDate).getTime());
    });
    return map;
  }, [resourceLoads]);

  const resourcePaymentsByResource = useMemo(() => {
    const map = new Map<string, ResourcePayment[]>();
    resourcePayments.forEach(entry => {
      if (!map.has(entry.resourceId)) {
        map.set(entry.resourceId, []);
      }
      map.get(entry.resourceId)!.push(entry);
    });
    map.forEach(entries => {
      entries.sort((a, b) => normalizeDate(a.date).getTime() - normalizeDate(b.date).getTime());
    });
    return map;
  }, [resourcePayments]);

  const scenarioResourceRatesByResource = useMemo(() => {
    const map = new Map<string, ResourceRateEntry[]>();
    scenarioResourceRatesView.forEach(entry => {
      if (!map.has(entry.resourceId)) {
        map.set(entry.resourceId, []);
      }
      map.get(entry.resourceId)!.push(entry);
    });
    map.forEach(entries => {
      entries.sort((a, b) => normalizeDate(a.effectiveDate).getTime() - normalizeDate(b.effectiveDate).getTime());
    });
    return map;
  }, [scenarioResourceRatesView]);

  const scenarioResourceLoadsByResource = useMemo(() => {
    const map = new Map<string, ResourceLoadEntry[]>();
    scenarioResourceLoadsView.forEach(entry => {
      if (!map.has(entry.resourceId)) {
        map.set(entry.resourceId, []);
      }
      map.get(entry.resourceId)!.push(entry);
    });
    map.forEach(entries => {
      entries.sort((a, b) => normalizeDate(a.effectiveDate).getTime() - normalizeDate(b.effectiveDate).getTime());
    });
    return map;
  }, [scenarioResourceLoadsView]);

  const scenarioResourcePaymentsByResource = useMemo(() => {
    const map = new Map<string, ResourcePayment[]>();
    scenarioResourcePaymentsView.forEach(entry => {
      if (!map.has(entry.resourceId)) {
        map.set(entry.resourceId, []);
      }
      map.get(entry.resourceId)!.push(entry);
    });
    map.forEach(entries => {
      entries.sort((a, b) => normalizeDate(a.date).getTime() - normalizeDate(b.date).getTime());
    });
    return map;
  }, [scenarioResourcePaymentsView]);

  // Получить эффективную загрузку (ч/нед) сотрудника из каталога проекта на заданную дату
  const getScenarioResourceEffectiveLoad = useCallback(
    (resourceId: string, referenceDate?: Date) => {
      const resource = scenarioResourcesView.find(r => r.id === resourceId);
      if (!resource) return DEFAULT_SCENARIO_LOAD_HOURS;

      // Начинаем с maxUnits сотрудника или дефолта
      const defaultLoad = resource.maxUnits ?? DEFAULT_SCENARIO_LOAD_HOURS;
      const loadEntries = scenarioResourceLoadsByResource.get(resourceId) || [];
      const matched = findEffectiveEntry(loadEntries, referenceDate ?? new Date(), entry => entry.effectiveDate);
      return typeof matched?.maxUnits === "number" ? matched.maxUnits : defaultLoad;
    },
    [scenarioResourcesView, scenarioResourceLoadsByResource]
  );

  useEffect(() => {
    const today = new Date();
    setResources(prev => {
      let changed = false;
      const next = prev.map(resource => {
        const rateEntries = resourceRatesByResource.get(resource.id) || [];
        const matchedRate = findEffectiveEntry(rateEntries, today, entry => entry.effectiveDate);
        const nextRate =
          typeof matchedRate?.hourlyRate === "number"
            ? matchedRate.hourlyRate
            : resource.hourlyRate ?? 0;

        const loadEntries = resourceLoadsByResource.get(resource.id) || [];
        const matchedLoad = findEffectiveEntry(loadEntries, today, entry => entry.effectiveDate);
        const nextLoad =
          typeof matchedLoad?.maxUnits === "number"
            ? matchedLoad.maxUnits
            : resource.maxUnits ?? HOURS_PER_DAY * 5;

        if (resource.hourlyRate === nextRate && resource.maxUnits === nextLoad) {
          return resource;
        }
        changed = true;
        return { ...resource, hourlyRate: nextRate, maxUnits: nextLoad };
      });
      return changed ? next : prev;
    });
  }, [resourceLoadsByResource, resourceRatesByResource]);

  // Удалён useEffect для scenarioResources - сценарии теперь используют каталог проекта

  const groupResourcesMap = useMemo(() => {
    const resourceIdsByGroup = new Map<string, Set<string>>();
    assignments.forEach(assignment => {
      const task = tasksById.get(assignment.taskId);
      if (!task || task.isParent) return;
      if (!ganttFilteredTaskIds.has(task.id)) return;
      if (!resourceIdsByGroup.has(task.groupId)) {
        resourceIdsByGroup.set(task.groupId, new Set());
      }
      resourceIdsByGroup.get(task.groupId)!.add(assignment.resourceId);
    });
    const map = new Map<string, Resource[]>();
    resourceIdsByGroup.forEach((resourceIds, groupId) => {
      const items = Array.from(resourceIds)
        .map(resourceId => resourceById.get(resourceId))
        .filter((resource): resource is Resource => Boolean(resource))
        .sort((a, b) => a.firstName.localeCompare(b.firstName, "ru"));
      map.set(groupId, items);
    });
    return map;
  }, [assignments, ganttFilteredTaskIds, resourceById, tasksById]);

  const epicResourcesMap = useMemo(() => {
    const resourceIdsByEpic = new Map<string, Set<string>>();
    assignments.forEach(assignment => {
      const task = tasksById.get(assignment.taskId);
      if (!task || task.isParent) return;
      if (!ganttFilteredTaskIds.has(task.id)) return;
      let parentId = task.parentId;
      while (parentId) {
        const parent = tasksById.get(parentId);
        if (!parent) break;
        if (parent.isParent && parent.level === 0) {
          if (!resourceIdsByEpic.has(parent.id)) {
            resourceIdsByEpic.set(parent.id, new Set());
          }
          resourceIdsByEpic.get(parent.id)!.add(assignment.resourceId);
          break;
        }
        parentId = parent.parentId;
      }
    });
    const map = new Map<string, Resource[]>();
    resourceIdsByEpic.forEach((resourceIds, epicId) => {
      const items = Array.from(resourceIds)
        .map(resourceId => resourceById.get(resourceId))
        .filter((resource): resource is Resource => Boolean(resource))
        .sort((a, b) => a.firstName.localeCompare(b.firstName, "ru"));
      map.set(epicId, items);
    });
    return map;
  }, [assignments, ganttFilteredTaskIds, resourceById, tasksById]);

  const renderResourceBadges = (resourceList: Resource[], maxVisible = 4) => {
    if (!resourceList || resourceList.length === 0) return null;
    const visible = resourceList.slice(0, maxVisible);
    const extraCount = resourceList.length - visible.length;
    return (
      <div className="flex items-center gap-1">
        {visible.map(resource => (
          <div
            key={resource.id}
            className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] text-brand-black"
            style={{ backgroundColor: resource.color }}
            title={getResourceDisplayName(resource)}
          >
            {getResourceInitial(resource)}
          </div>
        ))}
        {extraCount > 0 && (
          <span className="text-[8px] text-brand-black/50">+{extraCount}</span>
        )}
      </div>
    );
  };

  const successorMap = useMemo(() => {
    const map = new Map<string, string[]>();
    tasksData.forEach(task => {
      task.dependencies.forEach(dep => {
        if (!map.has(dep.predecessorId)) {
          map.set(dep.predecessorId, []);
        }
        map.get(dep.predecessorId)!.push(task.id);
      });
    });
    return map;
  }, [tasksData]);

  const getCalendarDayDiff = (dateA: Date, dateB: Date) => {
    const normalizedA = normalizeDate(dateA);
    const normalizedB = normalizeDate(dateB);
    const utcA = Date.UTC(
      normalizedA.getFullYear(),
      normalizedA.getMonth(),
      normalizedA.getDate()
    );
    const utcB = Date.UTC(
      normalizedB.getFullYear(),
      normalizedB.getMonth(),
      normalizedB.getDate()
    );
    return Math.round((utcA - utcB) / DAY_MS);
  };

  const getDependencyRequiredStart = (task: Task, dep: Dependency, predecessor: Task) => {
    const depES = new Date(predecessor.startDate);
    const depEF = getTaskFinishDateByDuration(predecessor);
    const lagDays = dep.lag || 0;
    const breakSet = getTaskBreakDateSet(task);
    const manualSet = getTaskManualWorkingDateSet(task);

    switch (dep.type) {
      case "FS":
        // lag считается от дня завершения predecessor (inclusive).
        // Для lag=0 разрешаем same-day старт.
        return getFsRequiredStart(predecessor, lagDays);
      case "SS":
        return shiftWorkingDays(depES, lagDays);
      case "FF": {
        const finishConstraint = shiftWorkingDays(depEF, lagDays);
        return shiftTaskWorkingDaysWithBreaks(finishConstraint, -task.duration, breakSet, manualSet);
      }
      case "SF": {
        const finishConstraint = shiftWorkingDays(depES, lagDays);
        return shiftTaskWorkingDaysWithBreaks(finishConstraint, -task.duration, breakSet, manualSet);
      }
      default:
        return shiftWorkingDays(depEF, lagDays);
    }
  };

  const getMoveViolationsForStart = (
    task: Task,
    proposedStart: Date,
    overrides?: Partial<Pick<Task, "constraintType" | "constraintDate" | "breakDates" | "manualWorkingDates">>
  ) => {
    const violations: TaskViolation[] = [];
    const actualStart = new Date(proposedStart);
    const effectiveTask: Task = {
      ...task,
      breakDates: overrides?.breakDates ?? task.breakDates,
      manualWorkingDates: overrides?.manualWorkingDates ?? task.manualWorkingDates,
    };
    const proposedFinish = getTaskFinishDateByDuration({ ...effectiveTask, startDate: proposedStart });

    if (task.dependencies.length > 0) {
      task.dependencies.forEach(dep => {
        const predecessor = tasksById.get(dep.predecessorId);
        if (!predecessor) return;
        const requiredStart = getDependencyRequiredStart(effectiveTask, dep, predecessor);
        if (actualStart.getTime() < requiredStart.getTime()) {
          violations.push({
            kind: "dependency",
            predecessorId: predecessor.id,
            dependencyType: dep.type,
            lag: dep.lag || 0,
            requiredStart,
            actualStart,
          });
        }
      });
    }

    const resourceCheck = getResourceFreeTimeOnDate(effectiveTask, actualStart);
    if (!resourceCheck.hasFreeTime) {
      violations.push({
        kind: "resource_overload",
        date: actualStart,
        isBlocking: false,
        details: resourceCheck.details.map(d => ({
          resourceId: d.resourceId,
          name: d.name,
          requiredHours: d.required,
          availableHours: d.available,
        })),
      });
    }

    const constraintType = overrides?.constraintType ?? task.constraintType;
    const constraintDateValue = overrides?.constraintDate ?? task.constraintDate;
    if (constraintType && constraintDateValue) {
      const constraintDate = new Date(constraintDateValue);
      switch (constraintType) {
        case "SNET":
          if (actualStart.getTime() < constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType,
              constraintDate,
              actualStart,
              actualFinish: proposedFinish,
            });
          }
          break;
        case "MSO":
          if (actualStart.getTime() !== constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType,
              constraintDate,
              actualStart,
              actualFinish: proposedFinish,
            });
          }
          break;
        case "FNET":
          if (proposedFinish.getTime() < constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType,
              constraintDate,
              actualStart,
              actualFinish: proposedFinish,
            });
          }
          break;
        case "MFO":
          if (proposedFinish.getTime() !== constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType,
              constraintDate,
              actualStart,
              actualFinish: proposedFinish,
            });
          }
          break;
        default:
          break;
      }
    }

    return violations;
  };

  const getTaskViolations = (task: Task) => {
    const violations: TaskViolation[] = [];
    const actualStart = new Date(task.startDate);
    const actualFinish = getTaskFinishDateByDuration(task);

    if (task.dependencies.length > 0) {
      task.dependencies.forEach(dep => {
        const predecessor = tasksById.get(dep.predecessorId);
        if (!predecessor) return;
        const requiredStart = getDependencyRequiredStart(task, dep, predecessor);
        if (actualStart.getTime() < requiredStart.getTime()) {
          violations.push({
            kind: "dependency",
            predecessorId: predecessor.id,
            dependencyType: dep.type,
            lag: dep.lag || 0,
            requiredStart,
            actualStart,
          });
        }
        // Примечание: проверка перегрузки ресурса для FS с lag=0 выполняется
        // в getResourceOverloadViolations после инициализации всех зависимостей
      });
    }

    if (task.constraintType && task.constraintDate) {
      const constraintDate = new Date(task.constraintDate);
      switch (task.constraintType) {
        case "SNET":
          if (actualStart.getTime() < constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType: task.constraintType,
              constraintDate,
              actualStart,
              actualFinish,
            });
          }
          break;
        case "SNLT":
          if (actualStart.getTime() > constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType: task.constraintType,
              constraintDate,
              actualStart,
              actualFinish,
            });
          }
          break;
        case "MSO":
          if (actualStart.getTime() !== constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType: task.constraintType,
              constraintDate,
              actualStart,
              actualFinish,
            });
          }
          break;
        case "FNET":
          if (actualFinish.getTime() < constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType: task.constraintType,
              constraintDate,
              actualStart,
              actualFinish,
            });
          }
          break;
        case "FNLT":
          if (actualFinish.getTime() > constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType: task.constraintType,
              constraintDate,
              actualStart,
              actualFinish,
            });
          }
          break;
        case "MFO":
          if (actualFinish.getTime() !== constraintDate.getTime()) {
            violations.push({
              kind: "constraint",
              constraintType: task.constraintType,
              constraintDate,
              actualStart,
              actualFinish,
            });
          }
          break;
        default:
          break;
      }
    }

    const weekendWorkDate = getTaskWorkingDates(task).find(date => !isWorkingDay(date));
    if (weekendWorkDate) {
      violations.push({
        kind: "calendar",
        date: weekendWorkDate,
        reason: "weekend",
      });
    }

    return violations;
  };

  const violationsByTaskId = useMemo(() => {
    const map = new Map<string, TaskViolation[]>();
    tasks.forEach(task => {
      const list = getTaskViolations(task);
      if (list.length > 0) {
        map.set(task.id, list);
      }
    });
    return map;
  }, [tasks, tasksById]);



  // Функция для увеличения длительности задачи
  const increaseDuration = (taskId: string) => {
    const task = tasks.find(item => item.id === taskId);
    if (!task) return;
    applyTaskTimingChange(taskId, { duration: task.duration + 1 }, "manual-duration");
  };

  // Функция для уменьшения длительности задачи (минимум 1 день)
  const decreaseDuration = (taskId: string) => {
    const task = tasks.find(item => item.id === taskId);
    if (!task) return;
    const nextDuration = Math.max(1, task.duration - 1);
    applyTaskTimingChange(taskId, { duration: nextDuration }, "manual-duration");
  };

  // Функция для обновления длительности задачи (при ручном вводе)
  const updateDuration = (taskId: string, newDuration: number) => {
    const validDuration = Math.max(1, Math.floor(newDuration)); // минимум 1, целое число
    applyTaskTimingChange(taskId, { duration: validDuration }, "manual-duration");
  };

  // Функция для обновления названия задачи
  const updateTaskName = (taskId: string, newName: string) => {
    const validName = newName.trim();
    if (validName.length === 0) return; // Предотвращаем пустые названия
    
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, name: validName }
          : task
      )
    );
  };

  const toggleTaskSegments = (taskId: string) => {
    setExpandedTaskSegments(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  const openSegmentEditor = (
    taskId: string,
    segmentIndex: number,
    clientX: number,
    clientY: number
  ) => {
    const task = tasksData.find(item => item.id === taskId);
    if (!task) return;
    const segments = getTaskSegments(task);
    const segment = segments[segmentIndex];
    if (!segment) return;
    setSegmentEditor({
      taskId,
      segmentIndex,
      top: clientY + window.scrollY + 8,
      left: clientX + window.scrollX + 8,
      draftStartDate: formatDateKey(segment.startDate),
      draftLoadHours: formatDecimalInput(segment.loadHours ?? null, 1),
      draftUnitCount: formatDecimalInput(segment.unitCount ?? null, 1),
      error: null,
    });
  };

  const updateTaskSegmentFields = (
    taskId: string,
    segmentIndex: number,
    updates: {
      startDate?: Date;
      loadHours?: number | undefined;
      unitCount?: number | undefined;
      applyLoadHours?: boolean;
      applyUnitCount?: boolean;
    }
  ) => {
    const task = tasksData.find(item => item.id === taskId);
    if (!task) return;
    const segments = getTaskSegments(task);
    const targetSegment = segments[segmentIndex];
    if (!targetSegment) return;

    const applySegmentValueUpdates = (items: TaskSegment[]) =>
      items.map((segment, index) => {
        if (index !== segmentIndex) return segment;
        const nextSegment: TaskSegment = { ...segment };
        if (updates.applyLoadHours) {
          nextSegment.loadHours = normalizeSegmentMetricInput(updates.loadHours);
        }
        if (updates.applyUnitCount) {
          nextSegment.unitCount = normalizeSegmentMetricInput(updates.unitCount);
        }
        return nextSegment;
      });

    if (updates.startDate) {
      const moveResult = buildSegmentsAfterMove(task, segments, segmentIndex, updates.startDate, true);
      const nextSegments = applySegmentValueUpdates(moveResult.segments);
      if (moveResult.overlapsNext) {
        setSegmentOverlapPrompt({
          taskId,
          originalSegments: segments,
          proposedSegments: nextSegments,
          movedIndex: segmentIndex,
          deltaDays: moveResult.deltaDays,
        });
        return;
      }
      updateTaskSegments(taskId, nextSegments);
      return;
    }

    const nextSegments = applySegmentValueUpdates(segments);
    updateTaskSegments(taskId, nextSegments);
  };

  const updateTaskSegmentStartDate = (taskId: string, segmentIndex: number, startDate: Date) => {
    updateTaskSegmentFields(taskId, segmentIndex, { startDate });
  };

  const updateTaskSegmentLoadHours = (
    taskId: string,
    segmentIndex: number,
    loadHours: number | undefined
  ) => {
    updateTaskSegmentFields(taskId, segmentIndex, {
      loadHours,
      applyLoadHours: true,
    });
  };

  const updateTaskSegmentUnitCount = (
    taskId: string,
    segmentIndex: number,
    unitCount: number | undefined
  ) => {
    updateTaskSegmentFields(taskId, segmentIndex, {
      unitCount,
      applyUnitCount: true,
    });
  };

  const applySegmentEditorChanges = () => {
    if (!segmentEditor) return;
    const startDateKey = segmentEditor.draftStartDate.trim();
    if (!startDateKey) {
      setSegmentEditor(prev => (prev ? { ...prev, error: "Укажите дату старта сегмента." } : prev));
      return;
    }
    const parsedLoadHours = parseOptionalSegmentMetricInput(segmentEditor.draftLoadHours);
    if (parsedLoadHours === null) {
      setSegmentEditor(prev => (prev ? { ...prev, error: "Некорректные часы сегмента." } : prev));
      return;
    }
    const parsedUnitCount = parseOptionalSegmentMetricInput(segmentEditor.draftUnitCount);
    if (parsedUnitCount === null) {
      setSegmentEditor(prev => (prev ? { ...prev, error: "Некорректное количество единиц." } : prev));
      return;
    }

    updateTaskSegmentFields(segmentEditor.taskId, segmentEditor.segmentIndex, {
      startDate: parseDateKey(startDateKey),
      loadHours: parsedLoadHours,
      unitCount: parsedUnitCount,
      applyLoadHours: true,
      applyUnitCount: true,
    });
    setSegmentEditor(null);
  };

  const normalizeBreakDates = (breakDates: string[]) =>
    Array.from(new Set(breakDates)).sort();

  const shiftBreakDatesByDays = (breakDates: string[], shiftDays: number) =>
    normalizeBreakDates(
      breakDates.map(key => formatDateKey(addCalendarDays(parseDateKey(key), shiftDays)))
    );

  const normalizeManualWorkingDates = (manualWorkingDates: string[]) =>
    Array.from(new Set(manualWorkingDates)).sort();

  const collectWeekendKeysForDuration = (
    startDate: Date,
    duration: number,
    breakDates: string[]
  ) => {
    if (duration <= 0) return [];
    const breakSet = new Set(breakDates);
    const weekendKeys: string[] = [];
    const cursor = new Date(startDate);
    let workingCount = 0;
    let safety = 0;
    while (workingCount < duration && safety < 10000) {
      const key = formatDateKey(cursor);
      if (!breakSet.has(key)) {
        if (!isWorkingDay(cursor)) {
          weekendKeys.push(key);
        }
        workingCount += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
      safety += 1;
    }
    return weekendKeys;
  };

  const ensureWeekendWorkDates = (
    manualWorkingDates: string[],
    startDate: Date,
    duration: number,
    breakDates: string[]
  ) => {
    const weekendKeys = collectWeekendKeysForDuration(startDate, duration, breakDates);
    if (weekendKeys.length === 0) return manualWorkingDates;
    return normalizeManualWorkingDates([...manualWorkingDates, ...weekendKeys]);
  };

  const ensureManualWorkingDatesForDate = (
    manualWorkingDates: string[] | undefined,
    date: Date
  ) => {
    if (isWorkingDay(date)) return manualWorkingDates;
    const next = manualWorkingDates ? [...manualWorkingDates] : [];
    const key = formatDateKey(date);
    if (next.includes(key)) return manualWorkingDates ?? next;
    return normalizeManualWorkingDates([...next, key]);
  };

  const shiftManualWorkingDatesByDays = (manualWorkingDates: string[], shiftDays: number) =>
    normalizeManualWorkingDates(
      manualWorkingDates.map(key => formatDateKey(addCalendarDays(parseDateKey(key), shiftDays)))
    );

  const createSegmentId = (taskId: string, index: number) => `segment-${taskId}-${index + 1}`;
  const createSegmentUid = (taskId: string) => {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return `segment-${taskId}-${crypto.randomUUID()}`;
    }
    return `segment-${taskId}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  };

  const normalizeSegmentDuration = (value: number) => normalizeSegmentDurationModel(value);

  const normalizeTaskSegments = (taskId: string, segments: TaskSegment[]) =>
    normalizeTaskSegmentsModel(taskId, segments, createSegmentId);

  const buildSegmentsFromWorkingDates = (taskId: string, workingDates: Date[]) =>
    buildSegmentsFromWorkingDatesModel(taskId, workingDates, createSegmentId);

  const getTaskSegments = (task: Task) => {
    if (task.segments && task.segments.length > 0) {
      const normalized = normalizeTaskSegments(task.id, task.segments);
      return hydrateSegmentMetricsFromTask(task, normalized);
    }
    if (task.breakDates && task.breakDates.length > 0) {
      const workingDates = getTaskWorkingDates(task);
      const built = buildSegmentsFromWorkingDates(task.id, workingDates);
      const byProgress = distributeSegmentStatusesByProgress(built, task.progress ?? 0);
      return hydrateSegmentMetricsFromTask(task, byProgress);
    }
    const fallback: TaskSegment[] = [
      {
        id: createSegmentId(task.id, 0),
        startDate: new Date(task.startDate),
        duration: normalizeSegmentDuration(task.duration),
        status: "todo",
      },
    ];
    const byProgress = distributeSegmentStatusesByProgress(fallback, task.progress ?? 0);
    return hydrateSegmentMetricsFromTask(task, byProgress);
  };

  const collectSegmentWorkingDates = (
    segment: TaskSegment,
    manualSet: Set<string>,
    allowWeekend: boolean
  ) => collectSegmentWorkingDatesModel(segment, manualSet, allowWeekend);

  const getSegmentEndDate = (
    segment: TaskSegment,
    manualWorkingDates: string[],
    allowWeekend: boolean
  ) => getSegmentEndDateModel(segment, manualWorkingDates, allowWeekend);

  function buildTaskScheduleFromSegments(
    segments: TaskSegment[],
    existingManualWorkingDates: string[] | undefined
  ) {
    return buildTaskScheduleFromSegmentsModel(segments, existingManualWorkingDates);
  }

  const shiftSegmentsByDays = (segments: TaskSegment[], deltaDays: number) =>
    shiftSegmentsByDaysModel(segments, deltaDays);

  const mergeOverlappingSegmentsFromIndex = (
    segments: TaskSegment[],
    startIndex: number,
    manualWorkingDates: string[]
  ) => mergeOverlappingSegmentsFromIndexModel(segments, startIndex, manualWorkingDates);

  const buildSegmentsAfterMove = (
    task: Task,
    segments: TaskSegment[],
    movedIndex: number,
    proposedStartDate: Date,
    allowWeekend: boolean
  ) =>
    buildSegmentsAfterMoveModel({
      manualWorkingDates: task.manualWorkingDates ?? [],
      segments,
      movedIndex,
      proposedStartDate,
      allowWeekend,
    });

  const buildSegmentsAfterSplitShift = (
    task: Task,
    segments: TaskSegment[],
    segmentIndex: number,
    splitOffset: number,
    offsetDays: number,
    allowWeekend: boolean
  ) =>
    buildSegmentsAfterSplitShiftModel({
      taskId: task.id,
      manualWorkingDates: task.manualWorkingDates ?? [],
      segments,
      segmentIndex,
      splitOffset,
      offsetDays,
      allowWeekend,
      createSegmentUid,
    });

  const adjustBreaksForBoundary = (
    breakSet: Set<string>,
    leftEndDate: Date,
    offsetDays: number,
    manualSet: Set<string>
  ) => {
    if (offsetDays === 0) return;
    if (offsetDays > 0) {
      const cursor = new Date(leftEndDate);
      let added = 0;
      while (added < offsetDays && added < 5000) {
        cursor.setDate(cursor.getDate() + 1);
        if (!isTaskWorkingDate(cursor, breakSet, manualSet)) continue;
        const key = formatDateKey(cursor);
        if (breakSet.has(key)) continue;
        breakSet.add(key);
        added += 1;
      }
      return;
    }
    const candidates = Array.from(breakSet)
      .map(key => ({ key, date: parseDateKey(key) }))
      .filter(item =>
        item.date.getTime() > leftEndDate.getTime() &&
        (isWorkingDay(item.date) || manualSet.has(item.key))
      )
      .sort((a, b) => b.date.getTime() - a.date.getTime());
    const removeCount = Math.min(candidates.length, Math.abs(offsetDays));
    for (let i = 0; i < removeCount; i += 1) {
      breakSet.delete(candidates[i].key);
    }
  };

  const updateTaskBreakDates = (taskId: string, breakDates: string[]) => {
    const normalized = normalizeBreakDates(breakDates);
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        return syncTaskToCanonicalSchedule({ ...task, breakDates: normalized }).task;
      })
    );
  };

  const updateTaskTiming = (
    taskId: string,
    changes: Partial<
      Pick<
        Task,
        'startDate' | 'duration' | 'constraintType' | 'constraintDate' | 'breakDates' | 'manualWorkingDates'
      >
    >
  ) => {
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        const next = { ...task, ...changes };
        if (changes.breakDates) {
          next.breakDates = normalizeBreakDates(changes.breakDates);
        }
        if (changes.manualWorkingDates) {
          next.manualWorkingDates = normalizeManualWorkingDates(changes.manualWorkingDates);
        }
        return syncTaskToCanonicalSchedule(next).task;
      })
    );
  };

  const updateTaskSegments = (taskId: string, segments: TaskSegment[]) => {
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        const normalizedSegments = normalizeTaskSegments(task.id, segments);
        const hydratedSegments = hydrateSegmentMetricsFromTask(task, normalizedSegments);
        const schedule = buildTaskScheduleFromSegments(
          hydratedSegments,
          task.manualWorkingDates
        );
        const nextProgress = calculateTaskProgressFromSegments(schedule.segments);
        const nextWork = getSegmentMetricSum(schedule.segments, "loadHours");
        const nextWorkUnits = getSegmentMetricSum(schedule.segments, "unitCount");
        return {
          ...task,
          startDate: schedule.startDate,
          duration: schedule.duration,
          breakDates: schedule.breakDates,
          manualWorkingDates: schedule.manualWorkingDates,
          segments: schedule.segments,
          work: nextWork,
          workUnits: nextWorkUnits,
          progress: nextProgress,
          status: deriveTaskStatusFromProgress(nextProgress),
        };
      })
    );
  };

  const updateTaskSegmentsByProgress = (taskId: string, progress: number) => {
    const task = tasksData.find((item) => item.id === taskId);
    if (!task) return;
    const segments = getTaskSegments(task);
    const nextSegments = distributeSegmentStatusesByProgress(segments, progress);
    updateTaskSegments(taskId, nextSegments);
  };

  const cycleTaskSegmentStatus = (taskId: string, segmentIndex: number) => {
    const task = tasksData.find((item) => item.id === taskId);
    if (!task) return;
    const segments = getTaskSegments(task);
    const nextSegments = segments.map((segment, index) =>
      index === segmentIndex
        ? { ...segment, status: nextSegmentStatus(normalizeSegmentStatus(segment.status)) }
        : segment
    );
    updateTaskSegments(taskId, nextSegments);
  };

  const getSegmentStatusLabel = (status: TaskSegmentStatus) => {
    if (status === "done") return "Готово";
    if (status === "in-progress") return "В работе";
    return "Не начато";
  };

  const getSegmentStatusMark = (status: TaskSegmentStatus) => {
    if (status === "done") return "✓";
    if (status === "in-progress") return "−";
    return "";
  };

  function getTaskFinishDate(task: Task) {
    return getTaskFinishDateByDuration(task);
  }

  const normalizeDragStartDate = (
    date: Date,
    offsetDays: number,
    allowWeekend: boolean,
    breakSet: Set<string>,
    manualSet: Set<string>
  ) => {
    if (allowWeekend) return date;
    return offsetDays >= 0
      ? alignToTaskWorkingDayForward(date, breakSet, manualSet)
      : alignToTaskWorkingDayBackward(date, breakSet, manualSet);
  };

  const getDragPreview = (
    task: Task,
    interaction: NonNullable<typeof ganttInteraction>,
    offsetDays: number,
    allowWeekend: boolean
  ) => {
    const manualWorkingDates = interaction.originManualWorkingDates || [];
    const dragBreakSet = new Set<string>();

    if (interaction.mode === 'move') {
      const shiftedManualForAlign = shiftManualWorkingDatesByDays(manualWorkingDates, offsetDays);
      const manualSet = new Set(shiftedManualForAlign);
      const rawStart = addCalendarDays(interaction.originStartDate, offsetDays);
      const alignedStart = normalizeDragStartDate(
        rawStart,
        offsetDays,
        allowWeekend,
        dragBreakSet,
        manualSet
      );
      const alignDeltaDays = Math.round((alignedStart.getTime() - rawStart.getTime()) / DAY_MS);
      const totalShiftDays = offsetDays + alignDeltaDays;
      const shiftedBreaks = shiftBreakDatesByDays(interaction.originBreakDates, totalShiftDays);
      const shiftedManualWorkingDates = shiftManualWorkingDatesByDays(
        manualWorkingDates,
        totalShiftDays
      );
      const ensuredManualWorkingDates = allowWeekend
        ? ensureWeekendWorkDates(
            shiftedManualWorkingDates,
            alignedStart,
            interaction.originDuration,
            shiftedBreaks
          )
        : shiftedManualWorkingDates;
      return {
        startDate: alignedStart,
        duration: interaction.originDuration,
        breakDates: shiftedBreaks,
        manualWorkingDates: ensuredManualWorkingDates,
      };
    }

    if (interaction.mode === 'resize-start') {
      const manualSet = new Set(manualWorkingDates);
      const rawStart = addCalendarDays(interaction.originStartDate, offsetDays);
      const alignedStart = normalizeDragStartDate(
        rawStart,
        offsetDays,
      allowWeekend,
        dragBreakSet,
        manualSet
      );
      const finishDate = getTaskFinishDate(task);
      const duration = Math.max(
        1,
        countTaskWorkingDaysBetween(alignedStart, finishDate, dragBreakSet, manualSet)
      );
      const ensuredManualWorkingDates = isWorkingDay(alignedStart)
        ? manualWorkingDates
        : normalizeManualWorkingDates([
            ...manualWorkingDates,
            formatDateKey(alignedStart),
          ]);
      return {
        startDate: alignedStart,
        duration,
        breakDates: interaction.originBreakDates,
        manualWorkingDates: ensuredManualWorkingDates,
      };
    }

    const manualSet = new Set(manualWorkingDates);
    const finishDate = getTaskFinishDate(task);
    const newFinishDate = addCalendarDays(finishDate, offsetDays);
    const duration = Math.max(
      1,
      countTaskWorkingDaysBetween(interaction.originStartDate, newFinishDate, dragBreakSet, manualSet)
    );
    return {
      startDate: interaction.originStartDate,
      duration,
      breakDates: interaction.originBreakDates,
      manualWorkingDates,
    };
  };

  const getSuccessorIds = useCallback((taskId: string) => {
    const visited = new Set<string>();
    const stack = [taskId];
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;
      const successors = successorMap.get(current) || [];
      successors.forEach(successorId => {
        if (visited.has(successorId)) return;
        visited.add(successorId);
        stack.push(successorId);
      });
    }
    visited.delete(taskId);
    return Array.from(visited);
  }, [successorMap]);

  const shiftTasksByDelta = useCallback((taskIds: Set<string>, deltaDays: number) => {
    if (deltaDays === 0 || taskIds.size === 0) return;
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (!taskIds.has(task.id) || task.isParent) return task;
        const nextConstraintDate = task.constraintDate
          ? addCalendarDays(new Date(task.constraintDate), deltaDays)
          : task.constraintDate;

        if (task.segments && task.segments.length > 0) {
          const normalizedSegments = normalizeTaskSegments(task.id, task.segments);
          const shiftedSegments = shiftSegmentsByDays(normalizedSegments, deltaDays);
          const schedule = buildTaskScheduleFromSegments(shiftedSegments, task.manualWorkingDates);
          const nextProgress = calculateTaskProgressFromSegments(schedule.segments);
          return {
            ...task,
            startDate: schedule.startDate,
            duration: schedule.duration,
            breakDates: schedule.breakDates,
            manualWorkingDates: schedule.manualWorkingDates,
            segments: schedule.segments,
            progress: nextProgress,
            status: deriveTaskStatusFromProgress(nextProgress),
            constraintDate: nextConstraintDate,
          };
        }

        const nextStartDate = addCalendarDays(task.startDate, deltaDays);
        const nextBreakDates =
          task.breakDates && task.breakDates.length > 0
            ? shiftBreakDatesByDays(task.breakDates, deltaDays)
            : task.breakDates;
        const nextManualWorkingDates =
          task.manualWorkingDates && task.manualWorkingDates.length > 0
            ? shiftManualWorkingDatesByDays(task.manualWorkingDates, deltaDays)
            : task.manualWorkingDates;
        return {
          ...task,
          startDate: nextStartDate,
          breakDates: nextBreakDates,
          manualWorkingDates: nextManualWorkingDates,
          constraintDate: nextConstraintDate,
        };
      })
    );
  }, [
    buildTaskScheduleFromSegments,
    normalizeTaskSegments,
    setTasksData,
    shiftBreakDatesByDays,
    shiftManualWorkingDatesByDays,
    shiftSegmentsByDays,
  ]);

  const applyTaskTimingChange = useCallback((
    taskId: string,
    changes: Partial<
      Pick<Task, "startDate" | "duration" | "constraintType" | "constraintDate" | "breakDates" | "manualWorkingDates">
    >,
    mode: "move" | "resize-start" | "resize-end" | "manual-start" | "manual-duration"
  ) => {
    const task = tasks.find(item => item.id === taskId);
    if (!task) return false;
    const nextStart = changes.startDate ?? task.startDate;
    const nextDuration = changes.duration ?? task.duration;
    const nextBreakDates = changes.breakDates ?? task.breakDates;
    const nextManualWorkingDates = changes.manualWorkingDates ?? task.manualWorkingDates;
    const startDeltaDays = getCalendarDayDiff(nextStart, task.startDate);
    const oldFinish = getTaskFinishDateByDuration({
      ...task,
      breakDates: task.breakDates,
      manualWorkingDates: task.manualWorkingDates,
    });
    const newFinish = getTaskFinishDateByDuration({
      ...task,
      startDate: nextStart,
      duration: nextDuration,
      breakDates: nextBreakDates,
      manualWorkingDates: nextManualWorkingDates,
    });
    const finishDeltaDays = getCalendarDayDiff(newFinish, oldFinish);

    if (startDeltaDays < 0 && (mode === "move" || mode === "resize-start" || mode === "manual-start")) {
      const violations = getMoveViolationsForStart(task, nextStart, changes);
      
      // Разделяем нарушения на блокирующие и предупреждения
      const blockingViolations = violations.filter(v => v.kind !== "resource_overload");
      const overloadWarnings = violations.filter(v => v.kind === "resource_overload");
      
      // Блокирующие нарушения (dependency, constraint) - не разрешаем перенос
      if (blockingViolations.length > 0) {
        setMoveBlockedInfo({ taskId, proposedStart: nextStart, reasons: blockingViolations });
        return false;
      }
      
      // Мягкие предупреждения (resource_overload) - показываем попап, но разрешаем подтвердить
      if (overloadWarnings.length > 0) {
        const overloadViolation = overloadWarnings[0] as { kind: "resource_overload"; details: Array<{ resourceId: string; name: string; requiredHours: number; availableHours: number }> };
        setResourceOverloadWarning({
          taskId,
          proposedStart: nextStart,
          details: overloadViolation.details,
          pendingChanges: changes,
        });
        return false;
      }

      const successors = getSuccessorIds(taskId);
      if (successors.length > 0) {
        setChainMovePrompt({
          taskId,
          changes,
          mode,
          deltaDays: startDeltaDays,
        });
        return false;
      }
    }

    updateTaskTiming(taskId, changes);

    const successors = getSuccessorIds(taskId);
    if (successors.length > 0) {
      if (mode === "move" || mode === "manual-start") {
        if (startDeltaDays > 0) {
          shiftTasksByDelta(new Set(successors), startDeltaDays);
        }
      } else if (mode === "resize-end" || mode === "manual-duration") {
        if (finishDeltaDays > 0) {
          shiftTasksByDelta(new Set(successors), finishDeltaDays);
        }
      }
    }

    return true;
  }, [
    getCalendarDayDiff,
    getMoveViolationsForStart,
    getSuccessorIds,
    shiftTasksByDelta,
    tasks,
    updateTaskTiming,
  ]);

  const confirmChainMove = useCallback((applyChain: boolean) => {
    if (!chainMovePrompt) return;
    const { taskId, changes, deltaDays } = chainMovePrompt;
    const successors = getSuccessorIds(taskId);
    updateTaskTiming(taskId, changes);
    if (applyChain) {
      if (successors.length > 0) {
        shiftTasksByDelta(new Set(successors), deltaDays);
      }
    }
    setChainMovePrompt(null);
  }, [chainMovePrompt, getSuccessorIds, shiftTasksByDelta, updateTaskTiming]);

  const updateTaskType = (taskId: string, taskTypeId: string | null) => {
    const defaultResource = getDefaultResourceForTaskType(taskTypeId);
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        const norm = getWorkNormForTaskType(taskTypeId);
        const taskType = getTaskTypeById(taskTypeId);
        const shouldAutoAssign =
          !task.isParent &&
          (!task.assignedResources || task.assignedResources.length === 0) &&
          defaultResource;
        return {
          ...task,
          taskTypeId,
          workUnits: norm ? (taskType?.defaultUnits ?? task.workUnits ?? 1) : undefined,
          work: norm ? undefined : task.work,
          assignedResources: shouldAutoAssign ? [defaultResource.id] : task.assignedResources,
        };
      })
    );
    if (defaultResource) {
      setAssignments(prev => {
        const hasAssignment = prev.some(assignment => assignment.taskId === taskId);
        if (hasAssignment) return prev;
        return [
          ...prev,
          { taskId, resourceId: defaultResource.id, units: 100, actualHours: 0, actualDaily: undefined },
        ];
      });
    }
  };

  const updateTaskWorkUnits = (taskId: string, value: number) => {
    const units = Math.max(0.1, roundTo(value, 1));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, workUnits: units }
          : task
      )
    );
  };

  const updateTaskWorkHours = (taskId: string, value: number) => {
    const hours = Math.max(0, roundTo(value, 1));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, work: hours }
          : task
      )
    );
  };

  const isAutoDurationTask = (task: Task) => {
    const workHours = getTaskWorkHours(task);
    const hasAssignments = getTaskAssignments(task.id).length > 0;
    return !task.isParent && workHours > 0 && hasAssignments;
  };

  const updateTaskAutoDuration = (taskId: string, targetDuration: number) => {
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        const applySingleSegment = (next: Task) => {
          if (task.segments && task.segments.length === 1) {
            return {
              ...next,
              segments: [
                {
                  ...task.segments[0],
                  duration: targetDuration,
                  status: normalizeSegmentStatus(task.segments[0].status),
                },
              ],
            };
          }
          return next;
        };
        const dailyCapacity = getTaskDailyCapacityHours(taskId, task.startDate);
        if (dailyCapacity <= 0) {
          return applySingleSegment({ ...task, duration: targetDuration });
        }
        const norm = getWorkNormForTaskType(task.taskTypeId ?? null);
        if (norm) {
          const unitsPerDay = (dailyCapacity * 60) / norm.minutesPerUnit;
          const minUnits = Math.max(1, Math.floor((targetDuration - 1) * unitsPerDay) + 1);
          const maxUnits = Math.max(1, Math.floor(targetDuration * unitsPerDay));
          const currentUnits = Math.max(1, task.workUnits ?? 1);
          const units =
            maxUnits >= minUnits
              ? Math.min(Math.max(currentUnits, minUnits), maxUnits)
              : maxUnits;
          return applySingleSegment({ ...task, workUnits: units, duration: targetDuration });
        }
        const epsilon = 0.01;
        const targetHours = Math.max(0.1, targetDuration * dailyCapacity - epsilon);
        const hours = Math.round(targetHours * 10) / 10;
        return applySingleSegment({ ...task, work: hours, duration: targetDuration });
      })
    );
  };

  const adjustTaskDurationByDelta = (task: Task, delta: number, isAutoDuration: boolean) => {
    if (delta === 0) return;
    const nextDuration = Math.max(1, task.duration + delta);
    if (!isAutoDuration) {
      applyTaskTimingChange(task.id, { duration: nextDuration }, "manual-duration");
      return;
    }
    const dailyCapacity = getTaskDailyCapacityHours(task.id, task.startDate);
    if (dailyCapacity <= 0) {
      applyTaskTimingChange(task.id, { duration: nextDuration }, "manual-duration");
      return;
    }
    const norm = getWorkNormForTaskType(task.taskTypeId ?? null);
    if (norm) {
      const unitsPerHour = 60 / norm.minutesPerUnit;
      const minUnits = Math.max(1, Math.floor((nextDuration - 1) * dailyCapacity * unitsPerHour) + 1);
      const maxUnits = Math.max(1, Math.floor(nextDuration * dailyCapacity * unitsPerHour));
      const currentUnits = Math.max(1, task.workUnits ?? 1);
      let units: number;
      if (maxUnits >= minUnits) {
        units = Math.min(Math.max(currentUnits + delta, minUnits), maxUnits);
      } else {
        units = delta > 0 ? minUnits : maxUnits;
      }
      updateTaskWorkUnits(task.id, units);
    } else {
      const epsilon = 0.01;
      const targetHours =
        delta < 0
          ? Math.max(0.1, nextDuration * dailyCapacity - epsilon)
          : nextDuration * dailyCapacity;
      const hours = Math.round(targetHours * 10) / 10;
      updateTaskWorkHours(task.id, hours);
    }
    applyTaskTimingChange(task.id, { duration: nextDuration }, "manual-duration");
  };

  const setTaskAssignments = (taskId: string, nextAssignments: TaskAssignment[]) => {
    const normalizedAssignments = normalizeSingleAssignments(nextAssignments);
    setAssignments(normalizedAssignments);
    const assignedIds = normalizedAssignments
      .filter(assignment => assignment.taskId === taskId)
      .map(assignment => assignment.resourceId);
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, assignedResources: assignedIds }
          : task
      )
    );
  };

  const toggleAssignment = (taskId: string, resourceId: string) => {
    const resource = resources.find(item => item.id === resourceId);
    const existing = assignments.find(
      assignment => assignment.taskId === taskId && assignment.resourceId === resourceId
    );
    if (!resource || resource.isActive === false) {
      return;
    }
    const nextAssignments = existing
      ? assignments.filter(assignment => !(assignment.taskId === taskId && assignment.resourceId === resourceId))
      : [
          ...assignments.filter(assignment => assignment.taskId !== taskId),
          { taskId, resourceId, units: 100, actualHours: 0, actualDaily: undefined },
        ];
    setTaskAssignments(taskId, nextAssignments);
  };

  const updateAssignmentUnits = (taskId: string, resourceId: string, value: number) => {
    const units = Math.max(10, Math.min(200, Math.floor(value)));
    const nextAssignments = assignments.map(assignment =>
      assignment.taskId === taskId && assignment.resourceId === resourceId
        ? { ...assignment, units }
        : assignment
    );
    setTaskAssignments(taskId, nextAssignments);
  };

  const updateAssignmentActualHours = (taskId: string, resourceId: string, value: number) => {
    const actualHours = Math.max(0, Math.round(value * 10) / 10);
    setAssignments(prev => {
      const nextAssignments = prev.map(assignment =>
        assignment.taskId === taskId && assignment.resourceId === resourceId
          ? { ...assignment, actualHours, actualDaily: undefined }
          : assignment
      );
      setTasksData(prevTasks =>
        prevTasks.map(task => {
          if (task.id !== taskId) return task;
          return applyAutoProgressFromActual(task, nextAssignments);
        })
      );
      return nextAssignments;
    });
  };

  const addRole = () => {
    const newRole: Role = {
      id: `role-${Date.now()}`,
      name: "Новая роль",
      color: "#E5E7EB",
    };
    setRoles(prev => [...prev, newRole]);
  };

  const updateRole = (roleId: string, updates: Partial<Role>) => {
    setRoles(prev => prev.map(role => (role.id === roleId ? { ...role, ...updates } : role)));
    if (updates.color) {
      setResources(prev =>
        prev.map(resource =>
          resource.roleId === roleId ? { ...resource, color: updates.color as string } : resource
        )
      );
    }
  };

  const deleteRole = (roleId: string) => {
    setRoles(prev => prev.filter(role => role.id !== roleId));
    setResources(prev =>
      prev.map(resource => (resource.roleId === roleId ? { ...resource, roleId: null } : resource))
    );
    setTaskTypes(prev =>
      prev.map(taskType => ({
        ...taskType,
        preferredRoleIds: taskType.preferredRoleIds.filter(id => id !== roleId),
      }))
    );
  };

  const addTaskType = () => {
    const newTaskType: TaskType = {
      id: `type-${Date.now()}`,
      name: "Новый тип",
      preferredRoleIds: [],
      defaultUnits: 1,
    };
    setTaskTypes(prev => [...prev, newTaskType]);
  };

  const updateTaskTypeEntry = (taskTypeId: string, updates: Partial<TaskType>) => {
    setTaskTypes(prev =>
      prev.map(taskType => (taskType.id === taskTypeId ? { ...taskType, ...updates } : taskType))
    );
  };

  const deleteTaskType = (taskTypeId: string) => {
    setTaskTypes(prev => prev.filter(taskType => taskType.id !== taskTypeId));
    setWorkNorms(prev => prev.filter(norm => norm.taskTypeId !== taskTypeId));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.taskTypeId === taskTypeId
          ? { ...task, taskTypeId: null, workUnits: undefined, work: undefined }
          : task
      )
    );
  };

  const upsertWorkNorm = (taskTypeId: string, updates: Partial<WorkNorm>) => {
    setWorkNorms(prev => {
      const existing = prev.find(norm => norm.taskTypeId === taskTypeId);
      if (!existing) {
        return [
          ...prev,
          {
            id: `norm-${Date.now()}`,
            taskTypeId,
            unitCount: typeof updates.unitCount === "number" ? Math.max(0, updates.unitCount) : 1,
            unitName: (updates.unitName || "").slice(0, 15),
            minutesPerUnit: updates.minutesPerUnit || 0,
          },
        ];
      }
      return prev.map(norm =>
        norm.taskTypeId === taskTypeId ? { ...norm, ...updates } : norm
      );
    });
  };

  const deleteWorkNorm = (taskTypeId: string) => {
    setWorkNorms(prev => prev.filter(norm => norm.taskTypeId !== taskTypeId));
  };

  // Функции управления каталогом сценария удалены - сценарии теперь используют каталог проекта

  const addEpicTemplate = () => {
    const newTemplate: EpicTemplate = {
      id: `epic-template-${Date.now()}`,
      name: "Новый тип эпика",
      tasks: [],
    };
    setEpicTemplates(prev => [...prev, newTemplate]);
    if (!epicTemplateToCreateId) {
      setEpicTemplateToCreateId(newTemplate.id);
    }
  };

  const updateEpicTemplate = (templateId: string, updates: Partial<EpicTemplate>) => {
    setEpicTemplates(prev =>
      prev.map(template => (template.id === templateId ? { ...template, ...updates } : template))
    );
  };

  const deleteEpicTemplate = (templateId: string) => {
    setEpicTemplates(prev => prev.filter(template => template.id !== templateId));
  };

  const addEpicTemplateTask = (templateId: string) => {
    const newTask: EpicTemplateTask = {
      id: `epic-task-${Date.now()}`,
      title: "Новая задача",
      taskTypeId: null,
    };
    setEpicTemplates(prev =>
      prev.map(template =>
        template.id === templateId
          ? { ...template, tasks: [...template.tasks, newTask] }
          : template
      )
    );
  };

  const updateEpicTemplateTask = (
    templateId: string,
    taskId: string,
    updates: Partial<EpicTemplateTask>
  ) => {
    setEpicTemplates(prev =>
      prev.map(template =>
        template.id === templateId
          ? {
              ...template,
              tasks: template.tasks.map(task => (task.id === taskId ? { ...task, ...updates } : task)),
            }
          : template
      )
    );
  };

  const deleteEpicTemplateTask = (templateId: string, taskId: string) => {
    setEpicTemplates(prev =>
      prev.map(template =>
        template.id === templateId
          ? { ...template, tasks: template.tasks.filter(task => task.id !== taskId) }
          : template
      )
    );
  };

  const getDefaultWorkUnitsForTaskType = (taskTypeId: string | null) => {
    if (!taskTypeId) return undefined;
    const taskType = getTaskTypeById(taskTypeId);
    const norm = getWorkNormForTaskType(taskTypeId);
    if (!norm) return undefined;
    return taskType?.defaultUnits ?? 1;
  };

  const createEpicFromTemplateAtPosition = (
    templateId: string,
    lessonNumberInput: string,
    groupId: string,
    afterTaskId: string | null
  ) => {
    const lessonNumber = normalizeTextValue(lessonNumberInput);
    if (!lessonNumber) {
      setEpicInsertPrompt(prev => (prev ? { ...prev, error: "Введите номер урока." } : prev));
      return;
    }
    const template = epicTemplates.find(item => item.id === templateId);
    if (!template) {
      setEpicInsertPrompt(prev => (prev ? { ...prev, error: "Выберите тип эпика." } : prev));
      return;
    }

    const getRootTaskId = (taskId: string | null): string | null => {
      if (!taskId) return null;
      let current = tasksById.get(taskId) || null;
      while (current && current.parentId) {
        current = tasksById.get(current.parentId) || null;
      }
      return current ? current.id : taskId;
    };

    const resolvedAfterId = getRootTaskId(afterTaskId);
    const siblings = tasksData
      .filter(t => t.groupId === groupId && t.parentId === null)
      .slice()
      .sort((a, b) => a.order - b.order);

    let newOrder = 0;
    if (resolvedAfterId === null) {
      newOrder = siblings.length > 0 ? siblings[0].order - 1 : 0;
    } else {
      const index = siblings.findIndex(t => t.id === resolvedAfterId);
      if (index >= 0) {
        const afterTask = siblings[index];
        const nextTask = siblings[index + 1];
        newOrder = nextTask ? (afterTask.order + nextTask.order) / 2 : afterTask.order + 1;
      } else {
        newOrder = siblings.length > 0 ? Math.max(...siblings.map(t => t.order)) + 1 : 0;
      }
    }

    const baseId = Date.now();
    const epicId = `epic-${baseId}`;
    const epicName = normalizeTextValue(`${template.name} ${lessonNumber}`);

    const epicTask: Task = {
      id: epicId,
      name: epicName,
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId,
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: newOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };

    const createdTasks: Task[] = [];
    const createdAssignments: TaskAssignment[] = [];
    let previousTaskId: string | null = null;

    template.tasks.forEach((templateTask, index) => {
      const taskId = `task-${baseId}-${index}`;
      const taskTypeId = templateTask.taskTypeId ?? null;
      const defaultResource = getDefaultResourceForTaskType(taskTypeId);
      const workUnits = getDefaultWorkUnitsForTaskType(taskTypeId);
      const dependencies: Dependency[] = previousTaskId
        ? [{ predecessorId: previousTaskId, type: "FS", lag: 0 }]
        : [];
      const taskName = normalizeTextValue(`${lessonNumber} ${templateTask.title}`);

      createdTasks.push({
        id: taskId,
        name: taskName,
        startDate: new Date(projectStartDate),
        duration: 1,
        dependencies,
        status: "todo",
        groupId,
        parentId: epicId,
        isParent: false,
        isCollapsed: false,
        level: 1,
        order: index,
        taskTypeId,
        workUnits,
        work: undefined,
        assignedResources: defaultResource ? [defaultResource.id] : [],
        constraintType: "ASAP",
        constraintDate: null,
        progress: 0,
        actualStart: null,
        actualFinish: null,
        breakDates: [],
      });

      if (defaultResource) {
        createdAssignments.push({
          taskId,
          resourceId: defaultResource.id,
          units: 100,
          actualHours: 0,
        });
      }

      previousTaskId = taskId;
    });

    setTasksData(prev => [...prev, epicTask, ...createdTasks]);
    if (createdAssignments.length > 0) {
      setAssignments(prev => [...prev, ...createdAssignments]);
    }
    setEpicInsertPrompt(null);
    setTimeout(() => setEditingNameId(epicId), 0);
  };

  const createEpicFromTemplate = () => {
    const lessonNumber = normalizeTextValue(epicLessonNumberDraft);
    if (!lessonNumber) {
      setEpicCreateError("Введите номер урока.");
      return;
    }
    const template = epicTemplates.find(item => item.id === epicTemplateToCreateId);
    if (!template) {
      setEpicCreateError("Выберите тип эпика.");
      return;
    }
    setEpicCreateError(null);

    const sortedGroups = [...groups].sort((a, b) => a.order - b.order);
    let targetGroup = sortedGroups[0];
    if (!targetGroup) {
      const fallbackGroup: Group = {
        id: `group-${Date.now()}`,
        name: "Новая группа",
        color: "#FFD200",
        isCollapsed: false,
        order: groups.length,
      };
      targetGroup = fallbackGroup;
      setGroups(prev => [...prev, fallbackGroup]);
    }

    const rootTasks = tasksData.filter(task => task.groupId === targetGroup.id && task.parentId === null);
    const nextOrder =
      rootTasks.length > 0 ? Math.max(...rootTasks.map(task => task.order)) + 1 : 0;

    const baseId = Date.now();
    const epicId = `epic-${baseId}`;
    const epicName = normalizeTextValue(`${template.name} ${lessonNumber}`);

    const epicTask: Task = {
      id: epicId,
      name: epicName,
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: targetGroup.id,
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: nextOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };

    const createdTasks: Task[] = [];
    const createdAssignments: TaskAssignment[] = [];
    let previousTaskId: string | null = null;

    template.tasks.forEach((templateTask, index) => {
      const taskId = `task-${baseId}-${index}`;
      const taskTypeId = templateTask.taskTypeId ?? null;
      const defaultResource = getDefaultResourceForTaskType(taskTypeId);
      const workUnits = getDefaultWorkUnitsForTaskType(taskTypeId);
      const dependencies: Dependency[] = previousTaskId
        ? [{ predecessorId: previousTaskId, type: "FS", lag: 0 }]
        : [];
      const taskName = normalizeTextValue(`${lessonNumber} ${templateTask.title}`);

      createdTasks.push({
        id: taskId,
        name: taskName,
        startDate: new Date(projectStartDate),
        duration: 1,
        dependencies,
        status: "todo",
        groupId: targetGroup.id,
        parentId: epicId,
        isParent: false,
        isCollapsed: false,
        level: 1,
        order: index,
        taskTypeId,
        workUnits,
        work: undefined,
        assignedResources: defaultResource ? [defaultResource.id] : [],
        constraintType: "ASAP",
        constraintDate: null,
        progress: 0,
        actualStart: null,
        actualFinish: null,
        breakDates: [],
      });

      if (defaultResource) {
        createdAssignments.push({
          taskId,
          resourceId: defaultResource.id,
          units: 100,
          actualHours: 0,
        });
      }

      previousTaskId = taskId;
    });

    setTasksData(prev => [...prev, epicTask, ...createdTasks]);
    if (createdAssignments.length > 0) {
      setAssignments(prev => [...prev, ...createdAssignments]);
    }
    setEpicLessonNumberDraft("");
  };

  const addResource = () => {
    const newResource: Resource = {
      id: `res-${Date.now()}`,
      firstName: "Новый",
      lastName: "Сотрудник",
      nickname: "",
      roleId: null,
      color: "#E5E7EB",
      maxUnits: 40,
      hourlyRate: 1000,
      isActive: true,
    };
    setResources(prev => [...prev, newResource]);
    setResourceRates(prev => [
      ...prev,
      {
        id: `rate-${Date.now()}`,
        resourceId: newResource.id,
        effectiveDate: new Date(),
        hourlyRate: newResource.hourlyRate ?? 0,
      },
    ]);
    setResourceLoads(prev => [
      ...prev,
      {
        id: `load-${Date.now()}`,
        resourceId: newResource.id,
        effectiveDate: new Date(),
        maxUnits: newResource.maxUnits ?? HOURS_PER_DAY * 5,
      },
    ]);
    setResourceCalendars(prev => [
      ...prev,
      {
        resourceId: newResource.id,
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: HOURS_PER_DAY,
        exceptions: [],
      },
    ]);
  };

  const addScenarioResource = () => {
    const newResource: Resource = {
      id: `res-${Date.now()}`,
      firstName: "Новый",
      lastName: "Сотрудник",
      nickname: "",
      roleId: null,
      color: "#E5E7EB",
      maxUnits: 40,
      hourlyRate: 1000,
      isActive: true,
    };
    // Функция addScenarioResource удалена - сценарии используют каталог проекта
  };

  const updateResource = (resourceId: string, updates: Partial<Resource>) => {
    setResources(prev =>
      prev.map(resource => {
        if (resource.id !== resourceId) return resource;
        const roleChanged = updates.roleId !== undefined && updates.roleId !== resource.roleId;
        if (roleChanged && updates.roleId) {
          const role = roles.find(item => item.id === updates.roleId) || null;
          if (role) {
            return { ...resource, ...updates, color: role.color };
          }
        }
        return { ...resource, ...updates };
      })
    );
  };

  const upsertResourceRate = (resourceId: string, hourlyRate: number, effectiveDate: Date) => {
    const normalizedDate = normalizeDate(effectiveDate);
    setResourceRates(prev => {
      const next = prev.filter(
        entry =>
          entry.resourceId !== resourceId ||
          normalizeDate(entry.effectiveDate).getTime() !== normalizedDate.getTime()
      );
      return [
        ...next,
        {
          id: `rate-${Date.now()}`,
          resourceId,
          effectiveDate: normalizedDate,
          hourlyRate,
        },
      ];
    });
  };


  const upsertResourceLoad = (resourceId: string, maxUnits: number, effectiveDate: Date) => {
    if (!Number.isFinite(maxUnits) || maxUnits < 0) return;
    const normalizedDate = normalizeDate(effectiveDate);
    setResourceLoads(prev => {
      const next = prev.filter(
        entry =>
          entry.resourceId !== resourceId ||
          normalizeDate(entry.effectiveDate).getTime() !== normalizedDate.getTime()
      );
      return [
        ...next,
        {
          id: `load-${Date.now()}`,
          resourceId,
          effectiveDate: normalizedDate,
          maxUnits,
        },
      ];
    });
  };


  const addResourcePayment = (resourceId: string, amount: number, date: Date, note?: string) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const normalizedDate = normalizeDate(date);
    setResourcePayments(prev => [
      ...prev,
      {
        id: `payment-${Date.now()}`,
        resourceId,
        date: normalizedDate,
        amount,
        note,
      },
    ]);
  };


  const addServiceExpense = (kind: ServiceExpenseKind) => {
    const createdAt = Date.now();
    setServiceExpenses(prev => [
      ...prev,
      {
        id: `service-${createdAt}`,
        name: "Новый сервис",
        date: normalizeDate(new Date()),
        amount: 0,
        kind,
        note: "",
      },
    ]);
  };

  const updateServiceExpense = (expenseId: string, updates: Partial<ServiceExpense>) => {
    setServiceExpenses(prev =>
      prev.map(expense => {
        if (expense.id !== expenseId) return expense;
        const nextDate = updates.date ? normalizeDate(updates.date) : expense.date;
        const nextAmount =
          updates.amount === undefined ? expense.amount : Math.max(0, updates.amount || 0);
        return { ...expense, ...updates, date: nextDate, amount: nextAmount };
      })
    );
  };

  const deleteServiceExpense = (expenseId: string) => {
    setServiceExpenses(prev => prev.filter(expense => expense.id !== expenseId));
  };

  const updateRateDraft = (resourceId: string, updates: Partial<{ rate: string; date: string }>) => {
    setRateDrafts(prev => {
      const base = prev[resourceId] || { rate: "", date: formatShortDateWithYear(new Date()) };
      return { ...prev, [resourceId]: { ...base, ...updates } };
    });
  };

  const updateLoadDraft = (resourceId: string, updates: Partial<{ load: string; date: string }>) => {
    setLoadDrafts(prev => {
      const base = prev[resourceId] || { load: "", date: formatShortDateWithYear(new Date()) };
      return { ...prev, [resourceId]: { ...base, ...updates } };
    });
  };

  const updatePaymentDraft = (resourceId: string, updates: Partial<{ amount: string; date: string }>) => {
    setPaymentDrafts(prev => {
      const base = prev[resourceId] || { amount: "", date: formatShortDateWithYear(new Date()) };
      return { ...prev, [resourceId]: { ...base, ...updates } };
    });
  };

  const updateScenarioRateDraft = (resourceId: string, updates: Partial<{ rate: string; date: string }>) => {
    setScenarioRateDrafts(prev => {
      const base = prev[resourceId] || { rate: "", date: formatShortDateWithYear(new Date()) };
      return { ...prev, [resourceId]: { ...base, ...updates } };
    });
  };

  const updateScenarioLoadDraft = (resourceId: string, updates: Partial<{ load: string; date: string }>) => {
    setScenarioLoadDrafts(prev => {
      const base = prev[resourceId] || { load: "", date: formatShortDateWithYear(new Date()) };
      return { ...prev, [resourceId]: { ...base, ...updates } };
    });
  };

  const updateScenarioPaymentDraft = (resourceId: string, updates: Partial<{ amount: string; date: string }>) => {
    setScenarioPaymentDrafts(prev => {
      const base = prev[resourceId] || { amount: "", date: formatShortDateWithYear(new Date()) };
      return { ...prev, [resourceId]: { ...base, ...updates } };
    });
  };

  const applyRateDraft = (resourceId: string) => {
    const draft = rateDrafts[resourceId];
    if (!draft) return;
    const rate = parseFloat(draft.rate);
    if (!Number.isFinite(rate)) return;
    const effectiveDate = draft.date ? parseDateInput(draft.date) : new Date();
    if (isCrewEntryBackdatedForNew(resourceId, "rate", effectiveDate)) {
      setCrewHistoryConfirm({
        kind: "rate",
        mode: "create",
        resourceId,
        updates: { hourlyRate: rate, effectiveDate },
        isBackdated: true,
      });
      return;
    }
    upsertResourceRate(resourceId, rate, effectiveDate);
    updateResource(resourceId, { hourlyRate: rate });
    updateRateDraft(resourceId, { rate: "" });
  };

  const applyLoadDraft = (resourceId: string) => {
    const draft = loadDrafts[resourceId];
    if (!draft) return;
    const parsed = parseLocaleNumber(draft.load);
    if (parsed === null) return;
    const maxUnits = roundUpTo(parsed, 2);
    const effectiveDate = draft.date ? parseDateInput(draft.date) : new Date();
    if (isCrewEntryBackdatedForNew(resourceId, "load", effectiveDate)) {
      setCrewHistoryConfirm({
        kind: "load",
        mode: "create",
        resourceId,
        updates: { maxUnits, effectiveDate },
        isBackdated: true,
      });
      return;
    }
    upsertResourceLoad(resourceId, maxUnits, effectiveDate);
    updateResource(resourceId, { maxUnits });
    updateLoadDraft(resourceId, { load: "" });
  };

  const applyPaymentDraft = (resourceId: string) => {
    const draft = paymentDrafts[resourceId];
    if (!draft) return;
    const amount = parseFloat(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const paymentDate = draft.date ? parseDateInput(draft.date) : new Date();
    if (isCrewEntryBackdatedForNew(resourceId, "payment", paymentDate)) {
      setCrewHistoryConfirm({
        kind: "payment",
        mode: "create",
        resourceId,
        updates: { amount, date: paymentDate },
        isBackdated: true,
      });
      return;
    }
    addResourcePayment(resourceId, amount, paymentDate);
    updatePaymentDraft(resourceId, { amount: "" });
  };

  // Функции applyScenarioRateDraft, applyScenarioLoadDraft, applyScenarioPaymentDraft удалены
  // Сценарии теперь используют каталог проекта

  const updateResourceRateEntry = (entryId: string, updates: Partial<ResourceRateEntry>) => {
    setResourceRates(prev =>
      prev.map(entry => {
        if (entry.id !== entryId) return entry;
        const nextDate = updates.effectiveDate ? normalizeDate(updates.effectiveDate) : entry.effectiveDate;
        return { ...entry, ...updates, effectiveDate: nextDate };
      })
    );
  };


  const updateResourceLoadEntry = (entryId: string, updates: Partial<ResourceLoadEntry>) => {
    setResourceLoads(prev =>
      prev.map(entry => {
        if (entry.id !== entryId) return entry;
        const nextDate = updates.effectiveDate ? normalizeDate(updates.effectiveDate) : entry.effectiveDate;
        return { ...entry, ...updates, effectiveDate: nextDate };
      })
    );
  };


  const updateResourcePaymentEntry = (entryId: string, updates: Partial<ResourcePayment>) => {
    setResourcePayments(prev =>
      prev.map(entry => {
        if (entry.id !== entryId) return entry;
        const nextDate = updates.date ? normalizeDate(updates.date) : entry.date;
        return { ...entry, ...updates, date: nextDate };
      })
    );
  };


  const deleteResourceRateEntry = (entryId: string) => {
    setResourceRates(prev => prev.filter(entry => entry.id !== entryId));
  };

  const deleteResourceLoadEntry = (entryId: string) => {
    setResourceLoads(prev => prev.filter(entry => entry.id !== entryId));
  };

  const deleteResourcePaymentEntry = (entryId: string) => {
    setResourcePayments(prev => prev.filter(entry => entry.id !== entryId));
  };

  const getCrewEntriesForResource = (resourceId: string, kind: CrewHistoryKind) => {
    if (kind === "rate") return resourceRatesByResource.get(resourceId) || [];
    if (kind === "load") return resourceLoadsByResource.get(resourceId) || [];
    return resourcePaymentsByResource.get(resourceId) || [];
  };

  const getCrewEntryDate = (
    entry: ResourceRateEntry | ResourceLoadEntry | ResourcePayment,
    kind: CrewHistoryKind
  ) => {
    if (kind === "payment") {
      return (entry as ResourcePayment).date;
    }
    return (entry as ResourceRateEntry | ResourceLoadEntry).effectiveDate;
  };

  const isCrewEntryBackdated = (
    resourceId: string,
    kind: CrewHistoryKind,
    entryId: string,
    nextDate: Date
  ) => {
    const entries = getCrewEntriesForResource(resourceId, kind);
    const today = normalizeDate(new Date()).getTime();
    const nextTime = normalizeDate(nextDate).getTime();
    const latestTime = Math.max(
      ...entries.map(entry => {
        if (entry.id === entryId) return nextTime;
        return normalizeDate(getCrewEntryDate(entry, kind)).getTime();
      })
    );
    return nextTime < today || nextTime < latestTime;
  };

  const isCrewEntryBackdatedForNew = (
    resourceId: string,
    kind: CrewHistoryKind,
    nextDate: Date
  ) => {
    const entries = getCrewEntriesForResource(resourceId, kind);
    const today = normalizeDate(new Date()).getTime();
    const nextTime = normalizeDate(nextDate).getTime();
    const latestTime = entries.length
      ? Math.max(...entries.map(entry => normalizeDate(getCrewEntryDate(entry, kind)).getTime()))
      : -Infinity;
    return nextTime < today || nextTime < latestTime;
  };

  const requestCrewEntryUpdate = (
    kind: CrewHistoryKind,
    resourceId: string,
    entryId: string,
    updates: Partial<ResourceRateEntry | ResourceLoadEntry | ResourcePayment>
  ) => {
    const entries = getCrewEntriesForResource(resourceId, kind);
    const entry = entries.find(item => item.id === entryId);
    if (!entry) return;
    const nextDate =
      kind === "payment"
        ? (updates as Partial<ResourcePayment>).date ?? (entry as ResourcePayment).date
        : (updates as Partial<ResourceRateEntry | ResourceLoadEntry>).effectiveDate ??
          (entry as ResourceRateEntry | ResourceLoadEntry).effectiveDate;
    const isBackdated = isCrewEntryBackdated(resourceId, kind, entryId, nextDate);
    if (isBackdated) {
      setCrewHistoryConfirm({ kind, mode: "update", resourceId, entryId, updates, isBackdated });
      return;
    }
    if (kind === "rate") {
      updateResourceRateEntry(entryId, updates as Partial<ResourceRateEntry>);
    } else if (kind === "load") {
      updateResourceLoadEntry(entryId, updates as Partial<ResourceLoadEntry>);
    } else {
      updateResourcePaymentEntry(entryId, updates as Partial<ResourcePayment>);
    }
  };

  const requestCrewEntryDelete = (kind: CrewHistoryKind, resourceId: string, entryId: string) => {
    setCrewHistoryConfirm({ kind, mode: "delete", resourceId, entryId, isBackdated: false });
  };

  const confirmCrewHistoryChange = () => {
    if (!crewHistoryConfirm) return;
    const { kind, mode, entryId, updates, resourceId } = crewHistoryConfirm;
    if (mode === "update" && updates) {
      if (kind === "rate") {
        updateResourceRateEntry(entryId as string, updates as Partial<ResourceRateEntry>);
      } else if (kind === "load") {
        updateResourceLoadEntry(entryId as string, updates as Partial<ResourceLoadEntry>);
      } else {
        updateResourcePaymentEntry(entryId as string, updates as Partial<ResourcePayment>);
      }
    }
    if (mode === "delete") {
      if (kind === "rate") {
        deleteResourceRateEntry(entryId as string);
      } else if (kind === "load") {
        deleteResourceLoadEntry(entryId as string);
      } else {
        deleteResourcePaymentEntry(entryId as string);
      }
    }
    if (mode === "create" && updates) {
      if (kind === "rate") {
        const next = updates as Partial<ResourceRateEntry>;
        if (next.hourlyRate !== undefined && next.effectiveDate) {
          upsertResourceRate(resourceId, next.hourlyRate, next.effectiveDate);
          updateResource(resourceId, { hourlyRate: next.hourlyRate });
          updateRateDraft(resourceId, { rate: "" });
        }
      } else if (kind === "load") {
        const next = updates as Partial<ResourceLoadEntry>;
        if (next.maxUnits !== undefined && next.effectiveDate) {
          upsertResourceLoad(resourceId, next.maxUnits, next.effectiveDate);
          updateResource(resourceId, { maxUnits: next.maxUnits });
          updateLoadDraft(resourceId, { load: "" });
        }
      } else {
        const next = updates as Partial<ResourcePayment>;
        if (next.amount !== undefined && next.date) {
          addResourcePayment(resourceId, next.amount, next.date);
          updatePaymentDraft(resourceId, { amount: "" });
        }
      }
    }
    setCrewHistoryConfirm(null);
  };

  // Функции управления историей сотрудников сценария удалены - сценарии используют каталог проекта

  const deleteResource = (resourceId: string) => {
    setResources(prev => prev.filter(resource => resource.id !== resourceId));
    setResourceRates(prev => prev.filter(entry => entry.resourceId !== resourceId));
    setResourceLoads(prev => prev.filter(entry => entry.resourceId !== resourceId));
    setResourcePayments(prev => prev.filter(payment => payment.resourceId !== resourceId));
    setAssignments(prev => prev.filter(assignment => assignment.resourceId !== resourceId));
    setResourceCalendars(prev => prev.filter(calendar => calendar.resourceId !== resourceId));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.assignedResources && task.assignedResources.includes(resourceId)
          ? { ...task, assignedResources: task.assignedResources.filter(id => id !== resourceId) }
          : task
      )
    );
  };

  const getResourceUsageSummary = (resourceId: string) => {
    const relatedAssignments = assignments.filter(assignment => assignment.resourceId === resourceId);
    const taskIds = new Set(relatedAssignments.map(assignment => assignment.taskId));
    const assignedTasks = tasksData.filter(task => taskIds.has(task.id) && !task.isParent);
    const completedTasks = assignedTasks.filter(task => task.status === "done");
    const actualHours = relatedAssignments.reduce((sum, assignment) => {
      if (assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0) {
        return (
          sum +
          Object.values(assignment.actualDaily).reduce((daySum, value) => daySum + value, 0)
        );
      }
      return sum + (assignment.actualHours || 0);
    }, 0);
    const payments = resourcePayments.filter(payment => payment.resourceId === resourceId);
    const paymentTotal = payments.reduce((sum, payment) => sum + (payment.amount || 0), 0);
    return {
      assignedTasks,
      completedTasks,
      actualHours,
      payments,
      paymentTotal,
    };
  };

  const confirmResourceDeletion = (resourceId: string) => {
    deleteResource(resourceId);
    setResourceDeletePrompt(null);
  };

  const deactivateResource = (resourceId: string) => {
    updateResource(resourceId, { isActive: false });
    setResourceDeletePrompt(null);
  };

  // Функции confirmScenarioResourceDeletion и deactivateScenarioResource удалены - сценарии используют каталог проекта

  const updateResourceCalendar = (resourceId: string, updates: Partial<ResourceCalendar>) => {
    setResourceCalendars(prev => {
      const existing = prev.find(calendar => calendar.resourceId === resourceId);
      if (!existing) {
        return [
          ...prev,
          {
            resourceId,
            workingDays: [1, 2, 3, 4, 5],
            workingHoursPerDay: HOURS_PER_DAY,
            exceptions: [],
            ...updates,
          },
        ];
      }
      return prev.map(calendar =>
        calendar.resourceId === resourceId ? { ...calendar, ...updates } : calendar
      );
    });
  };


  const addCalendarException = (resourceId: string) => {
    const newException: CalendarException = {
      id: `ex-${Date.now()}`,
      startDate: new Date(),
      endDate: new Date(),
      type: "vacation",
      description: "",
    };
    const calendar = getResourceCalendar(resourceId, new Date());
    updateResourceCalendar(resourceId, {
      exceptions: [...calendar.exceptions, newException],
    });
  };

  const updateCalendarException = (
    resourceId: string,
    exceptionId: string,
    updates: Partial<CalendarException>
  ) => {
    const calendar = getResourceCalendar(resourceId, new Date());
    const nextExceptions = calendar.exceptions.map(exception =>
      exception.id === exceptionId ? { ...exception, ...updates } : exception
    );
    updateResourceCalendar(resourceId, { exceptions: nextExceptions });
  };

  const deleteCalendarException = (resourceId: string, exceptionId: string) => {
    const calendar = getResourceCalendar(resourceId, new Date());
    updateResourceCalendar(resourceId, {
      exceptions: calendar.exceptions.filter(exception => exception.id !== exceptionId),
    });
  };

  // Функции addScenarioCalendarException, updateScenarioCalendarException, deleteScenarioCalendarException удалены
  // Сценарии теперь используют каталог проекта

  // Функция для добавления новой задачи (в конец первой группы)
  const addTask = () => {
    const firstGroup = groups[0];
    const groupTasks = tasksData.filter(t => t.groupId === firstGroup.id && t.parentId === null);
    const maxOrder = groupTasks.length > 0 ? Math.max(...groupTasks.map(t => t.order)) + 1 : 0;
    
    const newTask: Task = {
      id: `task-${Date.now()}`,
      name: "Новая задача",
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: firstGroup.id,
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: maxOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };
    setTasksData([...tasksData, newTask]);
    // Автоматически начинаем редактирование названия
    setTimeout(() => setEditingNameId(newTask.id), 0);
  };

  // Функция для вставки задачи в определенную позицию
  const insertTaskAt = useCallback((
    afterTaskId: string | null,
    groupId: string,
    parentId: string | null,
    level: number,
    isEpic: boolean = false
  ) => {
    // Находим задачи на том же уровне (в той же группе и с тем же родителем)
    const siblingTasks = tasksData.filter(t => 
      t.groupId === groupId && t.parentId === parentId
    ).sort((a, b) => a.order - b.order);
    
    let newOrder: number;
    
    if (afterTaskId === null) {
      // Вставляем в начало
      newOrder = siblingTasks.length > 0 ? siblingTasks[0].order - 1 : 0;
    } else {
      // Находим индекс задачи, после которой вставляем
      const afterTaskIndex = siblingTasks.findIndex(t => t.id === afterTaskId);
      if (afterTaskIndex >= 0) {
        const afterTask = siblingTasks[afterTaskIndex];
        const nextTask = siblingTasks[afterTaskIndex + 1];
        if (nextTask) {
          // Вставляем между двумя задачами
          newOrder = (afterTask.order + nextTask.order) / 2;
        } else {
          // Вставляем в конец
          newOrder = afterTask.order + 1;
        }
      } else {
        newOrder = siblingTasks.length > 0 ? Math.max(...siblingTasks.map(t => t.order)) + 1 : 0;
      }
    }
    
    const newTask: Task = {
      id: `task-${Date.now()}`,
      name: isEpic ? "Новый эпик" : "Новая задача",
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: groupId,
      parentId: isEpic ? null : parentId, // Эпики всегда корневые
      isParent: isEpic, // Эпики создаются как родительские задачи сразу
      isCollapsed: false,
      level: isEpic ? 0 : level,
      order: newOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };
    
    setTasksData(prev => [...prev, newTask]);
    
    // Автоматически начинаем редактирование названия
    setTimeout(() => setEditingNameId(newTask.id), 0);
  }, [tasksData, projectStartDate]);

  const reorderGroups = useCallback((sourceGroupId: string, targetGroupId: string, position: "before" | "after") => {
    setGroups(prevGroups => {
      const ordered = [...prevGroups].sort((a, b) => a.order - b.order);
      const sourceIndex = ordered.findIndex(group => group.id === sourceGroupId);
      const targetIndex = ordered.findIndex(group => group.id === targetGroupId);
      if (sourceIndex === -1 || targetIndex === -1) return prevGroups;
      if (sourceGroupId === targetGroupId) return prevGroups;

      const [moved] = ordered.splice(sourceIndex, 1);
      let insertIndex = targetIndex + (position === "after" ? 1 : 0);
      if (sourceIndex < insertIndex) insertIndex -= 1;
      ordered.splice(insertIndex, 0, moved);

      return ordered.map((group, index) => ({ ...group, order: index }));
    });
  }, []);


  // === Drag-and-Drop обработчики ===
  
  // Начало перетаскивания
  const handleDragStart = useCallback((e: React.DragEvent, task: Task) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
    setDraggedTask(task);
  }, []);

  // Конец перетаскивания
  const handleDragEnd = useCallback(() => {
    setDraggedTask(null);
    setDropTarget(null);
  }, []);

  // Перетаскивание над задачей - определяем позицию drop
  const handleDragOver = useCallback((e: React.DragEvent, targetTask: Task) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!draggedTask || draggedTask.id === targetTask.id) return;
    
    // Нельзя перетащить задачу в собственного потомка
    const isDescendant = (parentId: string | null, childId: string): boolean => {
      if (!parentId) return false;
      if (parentId === childId) return true;
      const parent = tasksData.find(t => t.id === parentId);
      return parent ? isDescendant(parent.parentId, childId) : false;
    };
    
    if (isDescendant(targetTask.parentId, draggedTask.id) || targetTask.parentId === draggedTask.id) {
      return;
    }
    
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    const height = rect.height;
    
    // Определяем позицию: верхняя треть = before, нижняя треть = after, середина = child
    let position: 'before' | 'after' | 'child';
    if (y < height * 0.25) {
      position = 'before';
    } else if (y > height * 0.75) {
      position = 'after';
    } else {
      // Ограничение 2-уровневой иерархии: не позволяем вложение в подзадачу
      // Если целевая задача уже подзадача (level > 0), переводим в 'after'
      if (targetTask.parentId !== null) {
        position = 'after'; // Не показываем 'child' для подзадач
      } else {
        position = 'child';
      }
    }
    
    setDropTarget({ taskId: targetTask.id, position });
  }, [draggedTask, tasksData]);

  // Перетаскивание над группой
  const handleGroupDragOver = useCallback((e: React.DragEvent, groupId: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!draggedTask) return;
    
    setDropTarget({ taskId: null, position: 'group', groupId });
  }, [draggedTask]);

  // Drop на задачу
  const handleDrop = useCallback((e: React.DragEvent, targetTask: Task | null, groupId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!draggedTask || !dropTarget) {
      handleDragEnd();
      return;
    }
    
    moveTask(draggedTask.id, dropTarget);
    handleDragEnd();
  }, [draggedTask, dropTarget]);

  const handleGroupDragStart = useCallback((event: React.DragEvent, groupId: string) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", groupId);
    setDraggedGroupId(groupId);
  }, []);

  const handleGroupDragEnd = useCallback(() => {
    setDraggedGroupId(null);
    setGroupDropTarget(null);
  }, []);

  const handleGroupHeaderDragOver = useCallback((event: React.DragEvent, groupId: string) => {
    if (draggedGroupId) {
      event.preventDefault();
      event.stopPropagation();
      if (draggedGroupId === groupId) {
        setGroupDropTarget(null);
        return;
      }
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      const y = event.clientY - rect.top;
      const position = y < rect.height / 2 ? "before" : "after";
      setGroupDropTarget({ groupId, position });
      return;
    }

    if (draggedTask) {
      handleGroupDragOver(event, groupId);
    }
  }, [draggedGroupId, draggedTask, handleGroupDragOver]);

  const handleGroupHeaderDrop = useCallback((event: React.DragEvent, groupId: string) => {
    if (draggedGroupId) {
      event.preventDefault();
      event.stopPropagation();
      const target = groupDropTarget?.groupId === groupId
        ? groupDropTarget
        : { groupId, position: "after" as const };
      reorderGroups(draggedGroupId, target.groupId, target.position);
      setDraggedGroupId(null);
      setGroupDropTarget(null);
      return;
    }

    if (draggedTask) {
      handleDrop(event, null, groupId);
    }
  }, [draggedGroupId, groupDropTarget, draggedTask, handleDrop, reorderGroups]);

  // Функция перемещения задачи
  const moveTask = useCallback((taskId: string, target: typeof dropTarget) => {
    if (!target) return;
    
    setTasksData(prevTasks => {
      const tasks = [...prevTasks];
      const taskIndex = tasks.findIndex(t => t.id === taskId);
      if (taskIndex === -1) return prevTasks;
      
      const task = { ...tasks[taskIndex] };
      
      if (target.position === 'group' && target.groupId) {
        // Перемещение в группу (в конец)
        const groupTasks = tasks.filter(t => t.groupId === target.groupId && t.parentId === null);
        const maxOrder = groupTasks.length > 0 ? Math.max(...groupTasks.map(t => t.order)) + 1 : 0;
        
        task.groupId = target.groupId;
        task.parentId = null;
        task.level = 0;
        task.order = maxOrder;
        
        // Если задача была родителем, обновляем детей
        const updateChildrenGroup = (parentId: string) => {
          tasks.forEach((t, i) => {
            if (t.parentId === parentId) {
              tasks[i] = { ...t, groupId: target.groupId! };
              updateChildrenGroup(t.id);
            }
          });
        };
        if (task.isParent) {
          updateChildrenGroup(taskId);
        }
        
      } else if (target.taskId) {
        const targetIndex = tasks.findIndex(t => t.id === target.taskId);
        if (targetIndex === -1) return prevTasks;
        
        const targetTask = tasks[targetIndex];
        
        if (target.position === 'child') {
          // Ограничение: не позволяем вложенность глубже 2 уровней (Epic -> Subtask)
          // Если целевая задача уже является подзадачей (имеет parentId), отменяем операцию
          if (targetTask.parentId !== null) {
            return prevTasks; // Не разрешаем вложение в подзадачу
          }
          
          // Сделать подзадачей
          const siblings = tasks.filter(t => t.parentId === target.taskId);
          const maxOrder = siblings.length > 0 ? Math.max(...siblings.map(t => t.order)) + 1 : 0;
          
          task.parentId = target.taskId;
          task.groupId = targetTask.groupId;
          task.level = targetTask.level + 1;
          task.order = maxOrder;
          
          // Обновляем целевую задачу как родителя
          tasks[targetIndex] = { ...targetTask, isParent: true };
          
          // Обновляем детей перемещаемой задачи - при 2-уровневом ограничении детей быть не должно
          // но оставляем логику на случай если перетаскиваем задачу с детьми
          const updateChildrenLevel = (parentId: string, levelDiff: number) => {
            tasks.forEach((t, i) => {
              if (t.parentId === parentId) {
                tasks[i] = { ...t, level: t.level + levelDiff, groupId: targetTask.groupId };
                updateChildrenLevel(t.id, levelDiff);
              }
            });
          };
          if (task.isParent) {
            const levelDiff = targetTask.level + 1 - (task.level);
            updateChildrenLevel(taskId, levelDiff);
          }
          
        } else {
          // before или after - вставить рядом
          const siblings = tasks.filter(t => 
            t.groupId === targetTask.groupId && t.parentId === targetTask.parentId
          ).sort((a, b) => a.order - b.order);
          
          const targetOrder = targetTask.order;
          const siblingIndex = siblings.findIndex(s => s.id === target.taskId);
          
          let newOrder: number;
          if (target.position === 'before') {
            const prevSibling = siblings[siblingIndex - 1];
            newOrder = prevSibling ? (prevSibling.order + targetOrder) / 2 : targetOrder - 1;
          } else {
            const nextSibling = siblings[siblingIndex + 1];
            newOrder = nextSibling ? (targetOrder + nextSibling.order) / 2 : targetOrder + 1;
          }
          
          task.parentId = targetTask.parentId;
          task.groupId = targetTask.groupId;
          task.level = targetTask.level;
          task.order = newOrder;
          
          // Обновляем детей если есть
          const updateChildrenGroup = (parentId: string) => {
            tasks.forEach((t, i) => {
              if (t.parentId === parentId) {
                tasks[i] = { ...t, groupId: targetTask.groupId };
                updateChildrenGroup(t.id);
              }
            });
          };
          if (task.isParent) {
            updateChildrenGroup(taskId);
          }
        }
      }
      
      tasks[taskIndex] = task;
      
      // Проверяем, остались ли дети у старого родителя
      if (tasks[taskIndex].parentId !== task.parentId) {
        const oldParentId = prevTasks[taskIndex].parentId;
        if (oldParentId) {
          const hasChildren = tasks.some(t => t.parentId === oldParentId && t.id !== taskId);
          if (!hasChildren) {
            const oldParentIndex = tasks.findIndex(t => t.id === oldParentId);
            if (oldParentIndex >= 0) {
              tasks[oldParentIndex] = { ...tasks[oldParentIndex], isParent: false };
            }
          }
        }
      }
      
      return tasks;
    });
  }, []);

  // Функция для удаления задачи
  const deleteTask = (taskId: string, deleteChildren: boolean = true) => {
    if (deleteChildren) {
      // Каскадное удаление - удаляем задачу и все её подзадачи
      const toDelete = new Set([taskId]);
      const findChildren = (id: string) => {
        tasksData.forEach(t => {
          if (t.parentId === id) {
            toDelete.add(t.id);
            findChildren(t.id); // Рекурсивно ищем потомков
          }
        });
      };
      findChildren(taskId);
      
      const updatedTasks = tasksData.filter(t => !toDelete.has(t.id));
      
      // Очищаем зависимости в других задачах
      const cleaned = updatedTasks.map(t => ({
        ...t,
        dependencies: t.dependencies.filter(dep => !toDelete.has(dep.predecessorId))
      }));
      
      setTasksData(cleaned);
      setAssignments(prev => prev.filter(assignment => !toDelete.has(assignment.taskId)));
    } else {
      // Делаем детей корневыми задачами
      const updatedTasks = tasksData
        .filter(t => t.id !== taskId)
        .map(t => t.parentId === taskId 
          ? { ...t, parentId: null, level: 0 } 
          : t
        );
      
      // Очищаем зависимости
      const cleaned = updatedTasks.map(t => ({
        ...t,
        dependencies: t.dependencies.filter(dep => dep.predecessorId !== taskId)
      }));
      
      setTasksData(cleaned);
      setAssignments(prev => prev.filter(assignment => assignment.taskId !== taskId));
    }
    
    setTaskToDelete(null);
  };

  // Получить всех потомков задачи
  const getChildrenCount = (taskId: string): number => {
    let count = 0;
    const findChildren = (id: string) => {
      tasksData.forEach(t => {
        if (t.parentId === id) {
          count++;
          findChildren(t.id);
        }
      });
    };
    findChildren(taskId);
    return count;
  };

  // Проверка зависимостей перед удалением
  const getDependentTasks = (taskId: string): Task[] => {
    return tasksData.filter(t => t.dependencies.some(dep => dep.predecessorId === taskId));
  };

  // Проверка на циклические зависимости
  const wouldCreateCycle = (taskId: string, newDepId: string): boolean => {
    if (taskId === newDepId) return true;
    
    const visited = new Set<string>();
    
    const dfs = (currentId: string): boolean => {
      if (currentId === taskId) return true;
      if (visited.has(currentId)) return false;
      visited.add(currentId);
      
      const task = tasksData.find(t => t.id === currentId);
      return task?.dependencies.some(dep => dfs(dep.predecessorId)) || false;
    };
    
    return dfs(newDepId);
  };

  // Обновление зависимостей задачи
  const updateDependencies = (taskId: string, newDeps: Dependency[]) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, dependencies: newDeps }
          : task
      )
    );
  };

  // Обновление ограничений дат задачи
  const updateConstraint = (taskId: string, constraintType: ConstraintType, constraintDate: Date | null) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, constraintType, constraintDate }
          : task
      )
    );
  };

  // Получить название ограничения на русском
  const getConstraintName = (type: ConstraintType): string => {
    const names: Record<ConstraintType, string> = {
      'ASAP': 'Как можно раньше',
      'ALAP': 'Как можно позже',
      'SNET': 'Начать не раньше',
      'SNLT': 'Начать не позже',
      'FNET': 'Закончить не раньше',
      'FNLT': 'Закончить не позже',
      'MSO': 'Начать точно',
      'MFO': 'Закончить точно',
    };
    return names[type] || type;
  };

  const formatViolationText = (violation: TaskViolation) => {
    if (violation.kind === "dependency") {
      const predecessor = tasksById.get(violation.predecessorId);
      const predecessorName = predecessor?.name || violation.predecessorId;
      const lagText = violation.lag !== 0 ? `, lag ${violation.lag}` : "";
      return `Зависимость ${violation.dependencyType}${lagText} от «${predecessorName}» требует старт не раньше ${formatShortDate(violation.requiredStart)}.`;
    }

    if (violation.kind === "calendar") {
      return `Работа в выходной: ${formatShortDate(violation.date)}.`;
    }

    if (violation.kind === "resource_overload") {
      const details = violation.details
        .map(detail => {
          const required = Math.round(detail.requiredHours * 10) / 10;
          const available = Math.round(detail.availableHours * 10) / 10;
          return `${detail.name}: нужно ${required.toFixed(1)}ч, доступно ${available.toFixed(1)}ч`;
        })
        .join("; ");
      return `Перегрузка ресурсов на ${formatShortDate(violation.date)}. ${details}.`;
    }

    const constraintName = getConstraintName(violation.constraintType);
    switch (violation.constraintType) {
      case "SNET":
      case "SNLT":
      case "MSO":
        return `Ограничение «${constraintName}» требует старт ${formatShortDate(violation.constraintDate)}.`;
      case "FNET":
      case "FNLT":
      case "MFO":
        return `Ограничение «${constraintName}» требует финиш ${formatShortDate(violation.constraintDate)}.`;
      default:
        return `Ограничение «${constraintName}» нарушено.`;
    }
  };

  // Проверяет, требует ли тип ограничения указания даты
  const constraintRequiresDate = (type: ConstraintType): boolean => {
    return type !== 'ASAP' && type !== 'ALAP';
  };

  const normalizeProgressValue = (progress: number) =>
    Math.max(0, Math.min(100, Math.round(progress)));

  const applyAutoProgressFromActual = (task: Task, list: TaskAssignment[]) => {
    if (task.isParent) return task;
    if (task.status === "done") return task;
    const planHours = getTaskWorkHours(task);
    if (planHours <= 0) return task;
    const actualHours = getTaskActualHours(task.id, list);
    const progress = normalizeProgressValue((actualHours / planHours) * 100);
    let newStatus: Task["status"] = task.status;
    if (progress === 0) newStatus = "todo";
    else if (progress === 100) newStatus = "done";
    else newStatus = "in-progress";
    const norm = getWorkNormForTaskType(task.taskTypeId);
    const lockedWork = newStatus === "done" ? calculateWorkHoursFromNorm(task, norm ?? null) : (task.work ?? 0);

    const nextTask: Task = {
      ...task,
      progress,
      status: newStatus,
      work: newStatus === "done" && lockedWork > 0 ? lockedWork : task.work,
    };
    if (task.segments && task.segments.length > 0) {
      const normalizedSegments = normalizeTaskSegments(task.id, task.segments);
      const segmentsByProgress = distributeSegmentStatusesByProgress(normalizedSegments, progress);
      const schedule = buildTaskScheduleFromSegments(segmentsByProgress, task.manualWorkingDates);
      const nextProgress = calculateTaskProgressFromSegments(schedule.segments);
      return {
        ...nextTask,
        startDate: schedule.startDate,
        duration: schedule.duration,
        breakDates: schedule.breakDates,
        manualWorkingDates: schedule.manualWorkingDates,
        segments: schedule.segments,
        progress: nextProgress,
        status: deriveTaskStatusFromProgress(nextProgress),
      };
    }
    return nextTask;
  };

  const roundProgressUpToStep = (progress: number, step: number) => {
    if (!Number.isFinite(progress)) return 0;
    const rounded = Math.ceil(progress / step) * step;
    return Math.max(0, Math.min(100, rounded));
  };

  const commitProgressInput = (taskId: string) => {
    const rawValue = parseFloat(progressInputValue.replace(",", "."));
    if (Number.isNaN(rawValue)) {
      setEditingProgressId(null);
      return;
    }
    const normalized = roundProgressUpToStep(rawValue, 5);
    updateProgress(taskId, normalized);
    setEditingProgressId(null);
  };

  // Обновление прогресса задачи (0-100%)
  const updateProgress = (taskId: string, progress: number) => {
    const validProgress = normalizeProgressValue(progress);
    const task = tasksData.find(item => item.id === taskId);
    if (!task) return;

    const segments = getTaskSegments(task);
    if (segments.length > 0) {
      updateTaskSegmentsByProgress(taskId, validProgress);
      return;
    }

    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        
        // Автоматически обновляем статус на основе прогресса
        let newStatus: Task['status'] = task.status;
        if (validProgress === 0) newStatus = 'todo';
        else if (validProgress === 100) newStatus = 'done';
        else newStatus = 'in-progress';
        const norm = getWorkNormForTaskType(task.taskTypeId);
        const lockedWork =
          newStatus === "done" ? calculateWorkHoursFromNorm(task, norm ?? null) : (task.work ?? 0);

        return {
          ...task,
          progress: validProgress,
          status: newStatus,
          work: newStatus === "done" && lockedWork > 0 ? lockedWork : task.work,
        };
      })
    );
  };

  const toggleTaskStatus = (task: Task) => {
    if (task.isParent) return;
    const actualHours = getTaskActualHours(task.id);
    if (task.status === "done") {
      const plannedHours = getTaskWorkHours(task);
      const computedProgress =
        plannedHours > 0 ? normalizeProgressValue((actualHours / plannedHours) * 100) : 0;
      const safeProgress = computedProgress >= 100 ? 99 : computedProgress;
      updateProgress(task.id, safeProgress);
      setTasksData(prevTasks =>
        prevTasks.map(item =>
          item.id === task.id
            ? {
                ...item,
                actualFinish: null,
              }
            : item
        )
      );
      return;
    }

    updateProgress(task.id, 100);
    setTasksData(prevTasks =>
      prevTasks.map(item => {
        if (item.id !== task.id) return item;
        const norm = getWorkNormForTaskType(item.taskTypeId);
        const lockedWork = calculateWorkHoursFromNorm(item, norm ?? null);
        return {
          ...item,
          work: lockedWork > 0 ? lockedWork : item.work,
          actualFinish: new Date(),
        };
      })
    );
  };

  // Переключение состояния collapse группы
  const toggleGroupCollapse = (groupId: string) => {
    setGroups(prevGroups =>
      prevGroups.map(g =>
        g.id === groupId ? { ...g, isCollapsed: !g.isCollapsed } : g
      )
    );
  };

  // Добавление новой группы
  const addGroup = () => {
    const newGroup: Group = {
      id: `group-${Date.now()}`,
      name: "Новая группа",
      color: "#FFD200",
      isCollapsed: false,
      order: groups.length,
    };
    setGroups([...groups, newGroup]);
    setTimeout(() => setEditingGroupId(newGroup.id), 0);
  };

  // Обновление названия группы
  const updateGroupName = (groupId: string, newName: string) => {
    const validName = newName.trim();
    if (validName.length === 0) return;
    
    setGroups(prevGroups =>
      prevGroups.map(g =>
        g.id === groupId ? { ...g, name: validName } : g
      )
    );
  };

  // Обновление цвета группы
  const updateGroupColor = (groupId: string, newColor: string) => {
    setGroups(prevGroups =>
      prevGroups.map(g =>
        g.id === groupId ? { ...g, color: newColor } : g
      )
    );
  };

  const openGroupDeletePrompt = (group: Group) => {
    const availableGroups = groups.filter(item => item.id !== group.id);
    setGroupDeletePrompt(group);
    setGroupDeleteAction("delete");
    setGroupDeleteConfirmChecked(false);
    setGroupDeleteTargetId(availableGroups[0]?.id ?? "");
  };

  const closeGroupDeletePrompt = () => {
    setGroupDeletePrompt(null);
    setGroupDeleteAction("delete");
    setGroupDeleteConfirmChecked(false);
    setGroupDeleteTargetId("");
  };

  const buildGroupRootOrderMap = (sourceGroupId: string, startOrder: number) => {
    const rootTasks = tasksData
      .filter(task => task.groupId === sourceGroupId && task.parentId === null)
      .sort((a, b) => a.order - b.order);
    const map = new Map<string, number>();
    let order = startOrder;
    rootTasks.forEach(task => {
      map.set(task.id, order);
      order += 1;
    });
    return map;
  };

  const deleteGroupAndTasks = (groupId: string) => {
    const groupTaskIds = new Set(tasksData.filter(task => task.groupId === groupId).map(task => task.id));
    const remainingTasks = tasksData.filter(task => !groupTaskIds.has(task.id));
    const cleanedTasks = remainingTasks.map(task => ({
      ...task,
      dependencies: task.dependencies.filter(dep => !groupTaskIds.has(dep.predecessorId)),
    }));

    setTasksData(cleanedTasks);
    setAssignments(prev => prev.filter(assignment => !groupTaskIds.has(assignment.taskId)));
    setGroups(prev => prev.filter(group => group.id !== groupId));
  };

  const moveGroupTasksTo = (sourceGroupId: string, targetGroupId: string) => {
    const targetRootTasks = tasksData.filter(
      task => task.groupId === targetGroupId && task.parentId === null
    );
    const startOrder =
      targetRootTasks.length > 0 ? Math.max(...targetRootTasks.map(task => task.order)) + 1 : 0;
    const rootOrderMap = buildGroupRootOrderMap(sourceGroupId, startOrder);

    setTasksData(prev =>
      prev.map(task => {
        if (task.groupId !== sourceGroupId) return task;
        if (task.parentId === null) {
          const nextOrder = rootOrderMap.get(task.id);
          return { ...task, groupId: targetGroupId, order: nextOrder ?? task.order };
        }
        return { ...task, groupId: targetGroupId };
      })
    );
    setGroups(prev => prev.filter(group => group.id !== sourceGroupId));
  };

  const ungroupGroupTasks = (group: Group) => {
    const timestamp = Date.now();
    const nextOrder =
      groups.length > 0 ? Math.max(...groups.map(item => item.order)) + 1 : 0;
    const newGroup: Group = {
      id: `group-ungroup-${timestamp}`,
      name: `Без группы — ${formatShortDateWithYear(new Date())}`,
      color: "#FFD200",
      isCollapsed: false,
      order: nextOrder,
    };
    const rootOrderMap = buildGroupRootOrderMap(group.id, 0);

    setTasksData(prev =>
      prev.map(task => {
        if (task.groupId !== group.id) return task;
        if (task.parentId === null) {
          const nextOrderValue = rootOrderMap.get(task.id);
          return { ...task, groupId: newGroup.id, order: nextOrderValue ?? task.order };
        }
        return { ...task, groupId: newGroup.id };
      })
    );
    setGroups(prev => [...prev.filter(item => item.id !== group.id), newGroup]);
  };

  const confirmGroupDelete = () => {
    if (!groupDeletePrompt) return;

    if (groupDeleteAction === "delete") {
      if (!groupDeleteConfirmChecked) return;
      deleteGroupAndTasks(groupDeletePrompt.id);
      closeGroupDeletePrompt();
      return;
    }

    if (groupDeleteAction === "ungroup") {
      ungroupGroupTasks(groupDeletePrompt);
      closeGroupDeletePrompt();
      return;
    }

    if (groupDeleteAction === "move" && groupDeleteTargetId) {
      moveGroupTasksTo(groupDeletePrompt.id, groupDeleteTargetId);
      closeGroupDeletePrompt();
    }
  };

  // Добавление подзадачи
  const addSubtask = (parentId: string) => {
    const parent = tasksData.find(t => t.id === parentId);
    if (!parent) return;
    
    const siblingTasks = tasksData.filter(t => t.parentId === parentId);
    const maxOrder = siblingTasks.length > 0 ? Math.max(...siblingTasks.map(t => t.order)) + 1 : 0;
    
    const newSubtask: Task = {
      id: `task-${Date.now()}`,
      name: "Подзадача",
      startDate: parent.startDate,
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: parent.groupId,
      parentId: parentId,
      isParent: false,
      isCollapsed: false,
      level: parent.level + 1,
      order: maxOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };
    
    // Обновляем родителя
    const updated = tasksData.map(t => 
      t.id === parentId ? { ...t, isParent: true } : t
    );
    
    setTasksData([...updated, newSubtask]);
    setTimeout(() => setEditingNameId(newSubtask.id), 0);
  };

  // Переключение состояния collapse задачи
  const toggleTaskCollapse = (taskId: string) => {
    setTasksData(prevTasks =>
      prevTasks.map(t =>
        t.id === taskId ? { ...t, isCollapsed: !t.isCollapsed } : t
      )
    );
  };

  // Вычисляем общую длительность проекта для корректного отображения
  const totalProjectDays = useMemo(() => {
    if (tasks.length === 0) return TOTAL_DAYS;
    const maxEndDate = Math.max(
      ...tasks.map(t => (t.earlyFinish ? t.earlyFinish.getTime() : t.startDate.getTime() + t.duration * DAY_MS))
    );
    const days = Math.max(
      0,
      getCalendarDaySpanInclusive(projectStartDate, new Date(maxEndDate)) - 1
    );
    return Math.max(days + 2, TOTAL_DAYS); // +2 дня запаса
  }, [tasks, projectStartDate]);

  const [visibleDayRange, setVisibleDayRange] = useState(() => {
    const initialEnd = Math.min(totalProjectDays - 1, 30);
    return { start: 0, end: Math.max(0, initialEnd) };
  });

  const todayDayIndexForPositions = getDayIndexFromDate(new Date());
  const yesterdayDayIndexForPositions = Math.max(0, todayDayIndexForPositions - 1);
  const dayBeforeYesterdayIndexForPositions = Math.max(0, todayDayIndexForPositions - 2);
  const lastWeekStartDayIndexForPositions = Math.max(0, dayBeforeYesterdayIndexForPositions - 6);

  const dayIndexToColumnIndexForPositions = (() => {
    const mapping = new Array(totalProjectDays).fill(0);
    let columnIndex = 0;
    let collapsedKind: "lastWeek" | "older" | null = null;
    for (let dayIndex = 0; dayIndex < totalProjectDays; dayIndex += 1) {
      let hiddenKind: "lastWeek" | "older" | null = null;
      if (dayIndex < yesterdayDayIndexForPositions) {
        if (dayIndex >= lastWeekStartDayIndexForPositions && dayIndex <= dayBeforeYesterdayIndexForPositions) {
          hiddenKind = collapseLastWeek ? "lastWeek" : null;
        } else {
          hiddenKind = collapseOlderPeriod ? "older" : null;
        }
      }

      if (hiddenKind) {
        if (collapsedKind !== hiddenKind) {
          collapsedKind = hiddenKind;
          mapping[dayIndex] = columnIndex;
          columnIndex += 1;
        } else {
          mapping[dayIndex] = Math.max(0, columnIndex - 1);
        }
      } else {
        collapsedKind = null;
        mapping[dayIndex] = columnIndex;
        columnIndex += 1;
      }
    }
    return mapping;
  })();

  // Функция для вычисления колонки таймлайна с учетом сворачивания периодов
  const getTimelineColumnIndexFromDate = (taskStartDate: Date): number => {
    if (!taskStartDate || isNaN(taskStartDate.getTime())) return 0;
    if (!projectStartDate || isNaN(projectStartDate.getTime())) return 0;

    // Нормализуем даты до полуночи для корректного вычисления разницы в днях
    const normalizedTaskDate = new Date(taskStartDate.getFullYear(), taskStartDate.getMonth(), taskStartDate.getDate());
    const normalizedProjectStart = new Date(projectStartDate.getFullYear(), projectStartDate.getMonth(), projectStartDate.getDate());
    
    const days = Math.max(
      0,
      getCalendarDaySpanInclusive(normalizedProjectStart, normalizedTaskDate) - 1
    );
    const clampedDayIndex = Math.min(totalProjectDays - 1, days);
    return dayIndexToColumnIndexForPositions[clampedDayIndex] ?? clampedDayIndex;
  };

  type RenderSegment = {
    left: number;
    width: number;
    days: number;
    segmentIndex: number;
    segmentDayOffset: number;
    segmentId: string;
  };

  const buildRenderSegments = (
    segments: TaskSegment[],
    manualWorkingDates: string[]
  ): RenderSegment[] => {
    const renderSegments: RenderSegment[] = [];
    segments.forEach((segment, segmentIndex) => {
      const workingDates = collectSegmentWorkingDates(
        segment,
        new Set(manualWorkingDates),
        !isWorkingDay(segment.startDate)
      );
      if (workingDates.length === 0) return;
      let blockStartIndex = 0;
      for (let i = 1; i <= workingDates.length; i += 1) {
        const prev = workingDates[i - 1];
        const current = workingDates[i];
        const isBreak = !current || (current.getTime() - prev.getTime()) / DAY_MS !== 1;
        if (!isBreak) continue;
        const segmentDays = i - blockStartIndex;
        const segmentStartDate = workingDates[blockStartIndex];
        const segmentEndDate = workingDates[i - 1];
        const startColumnIndex = getTimelineColumnIndexFromDate(segmentStartDate);
        const endColumnIndex = getTimelineColumnIndexFromDate(segmentEndDate);
        const left = startColumnIndex * DAY_WIDTH;
        const width = (Math.max(startColumnIndex, endColumnIndex) - startColumnIndex + 1) * DAY_WIDTH;
        renderSegments.push({
          left,
          width,
          days: segmentDays,
          segmentIndex,
          segmentDayOffset: blockStartIndex,
          segmentId: segment.id,
        });
        blockStartIndex = i;
      }
    });
    return renderSegments;
  };

  const getTaskRenderSegments = (
    task: Task,
    segmentsOverride?: TaskSegment[],
    manualOverride?: string[]
  ) => {
    const segments = segmentsOverride ?? getTaskSegments(task);
    const manualWorkingDates = manualOverride ?? task.manualWorkingDates ?? [];
    if (segments.length === 0) {
      const fallbackDate = alignToTaskWorkingDayForward(
        task.startDate,
        getTaskBreakDateSet(task),
        getTaskManualWorkingDateSet(task)
      );
      const left = getTimelineColumnIndexFromDate(fallbackDate) * DAY_WIDTH;
      return [
        {
          left,
          width: DAY_WIDTH,
          days: 1,
          segmentIndex: 0,
          segmentDayOffset: 0,
          segmentId: createSegmentId(task.id, 0),
        },
      ];
    }

    const renderSegments = buildRenderSegments(segments, manualWorkingDates);
    if (renderSegments.length > 0) return renderSegments;

    const fallbackDate = alignToTaskWorkingDayForward(
      task.startDate,
      getTaskBreakDateSet(task),
      getTaskManualWorkingDateSet(task)
    );
    const left = getTimelineColumnIndexFromDate(fallbackDate) * DAY_WIDTH;
    return [
      {
        left,
        width: DAY_WIDTH,
        days: 1,
        segmentIndex: 0,
        segmentDayOffset: 0,
        segmentId: createSegmentId(task.id, 0),
      },
    ];
  };

  const getTaskPosition = (task: Task, segmentsOverride?: TaskSegment[], manualOverride?: string[]) => {
    const segments = getTaskRenderSegments(task, segmentsOverride, manualOverride);
    const first = segments[0];
    const last = segments[segments.length - 1];
    return { left: first.left, width: last.left + last.width - first.left, right: last.left + last.width };
  };

  // Закрытие календаря при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = datePickerTriggerRef.current;
      if (trigger && trigger.contains(target)) return;
      if (datePickerRef.current && datePickerRef.current.contains(target)) return;
      setShowDatePicker(false);
    };

    if (showDatePicker) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showDatePicker]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = scenarioDatePickerTriggerRef.current;
      if (trigger && trigger.contains(target)) return;
      if (scenarioDatePickerRef.current && scenarioDatePickerRef.current.contains(target)) return;
      setScenarioShowDatePicker(false);
    };

    if (scenarioShowDatePicker) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [scenarioShowDatePicker]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger =
        teamDatePickerOpen ? teamDateTriggerRefs.current.get(teamDatePickerOpen) : null;
      if (trigger && trigger.contains(target)) return;
      if (teamDatePickerRef.current && teamDatePickerRef.current.contains(target)) return;
      setTeamDatePickerOpen(null);
    };

    if (teamDatePickerOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [teamDatePickerOpen]);

  // Закрытие календаря задачи при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = taskDatePickerOpenId
        ? taskDateTriggerRefs.current.get(taskDatePickerOpenId)
        : null;
      if (trigger && trigger.contains(target)) return;
      if (taskDatePickerRef.current && taskDatePickerRef.current.contains(target)) return;
      if (taskDatePickerOpenId) {
        setTaskDatePickerOpenId(null);
      }
    };

    if (taskDatePickerOpenId) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [taskDatePickerOpenId]);

  // Закрытие dropdown зависимостей при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = dependencyDropdownOpen
        ? dependencyTriggerRefs.current.get(dependencyDropdownOpen)
        : null;
      if (trigger && trigger.contains(target)) return;
      if (dependencyDropdownRef.current && dependencyDropdownRef.current.contains(target)) return;
      if (dependencyDropdownOpen) {
        setDependencyDropdownOpen(null);
      }
    };

    if (dependencyDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dependencyDropdownOpen]);

  // Закрытие dropdown ограничений при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = constraintDropdownOpen
        ? constraintTriggerRefs.current.get(constraintDropdownOpen)
        : null;
      if (trigger && trigger.contains(target)) return;
      if (constraintDropdownRef.current && constraintDropdownRef.current.contains(target)) return;
      if (constraintDropdownOpen) {
        setConstraintDropdownOpen(null);
      }
    };

    if (constraintDropdownOpen) {
      // Добавляем listener с задержкой, чтобы избежать немедленного закрытия
      const timeoutId = setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 0);
      return () => {
        clearTimeout(timeoutId);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [constraintDropdownOpen]);

  // Закрытие dropdown назначений при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = assigneeDropdownOpen
        ? assigneeTriggerRefs.current.get(assigneeDropdownOpen)
        : null;
      if (trigger && trigger.contains(target)) return;
      if (assigneeDropdownRef.current && assigneeDropdownRef.current.contains(target)) return;
      if (assigneeDropdownOpen) {
        setAssigneeDropdownOpen(null);
      }
    };

    if (assigneeDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [assigneeDropdownOpen]);

  // Закрытие popup нарушений при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = violationsPopupOpenId
        ? violationsTriggerRefs.current.get(violationsPopupOpenId)
        : null;
      if (trigger && trigger.contains(target)) return;
      if (violationsPopupRef.current && violationsPopupRef.current.contains(target)) return;
      if (violationsPopupOpenId) {
        setViolationsPopupOpenId(null);
      }
    };

    if (violationsPopupOpenId) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [violationsPopupOpenId]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (epicInsertPromptRef.current && epicInsertPromptRef.current.contains(target)) return;
      if (epicInsertPrompt) {
        setEpicInsertPrompt(null);
      }
    };

    if (epicInsertPrompt) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [epicInsertPrompt]);

  useEffect(() => {
    if (!segmentEditor) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (segmentEditorRef.current && segmentEditorRef.current.contains(target)) return;
      setSegmentEditor(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSegmentEditor(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [segmentEditor]);

  useEffect(() => {
    if (!ganttDragState) return;

    const applyPreviewSegments = (taskId: string, segments: TaskSegment[]) => {
      const schedule = buildTaskScheduleFromSegments(
        segments,
        ganttDragState.originalManualWorkingDates
      );
      setSegmentDragPreview({
        taskId,
        segments,
        manualWorkingDates: schedule.manualWorkingDates,
      });
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (!ganttDragMovedRef.current) {
        const moved =
          Math.abs(event.clientX - ganttDragState.startClientX) > SEGMENT_CLICK_DRAG_THRESHOLD_PX ||
          Math.abs(event.clientY - ganttDragState.startClientY) > SEGMENT_CLICK_DRAG_THRESHOLD_PX;
        if (moved) {
          ganttDragMovedRef.current = true;
        }
      }
      const task = tasks.find(item => item.id === ganttDragState.taskId);
      if (!task) return;
      const pointerDayIndex = getPointerDayIndex(event.clientX, ganttDragState.timelineLeft);
      if (ganttDragState.mode === "segment-move") {
        const newStartDayIndex = pointerDayIndex - (ganttDragState.pointerDayOffset ?? 0);
        const newStartDate = getDateFromDayIndex(newStartDayIndex);
        const allowWeekend = event.altKey || isAltPressedRef.current;
        const moveResult = buildSegmentsAfterMove(
          task,
          ganttDragState.originalSegments,
          ganttDragState.segmentIndex,
          newStartDate,
          allowWeekend
        );
        applyPreviewSegments(task.id, moveResult.segments);
        return;
      }
      const offsetDays = pointerDayIndex - ganttDragState.startPointerDayIndex;
      const allowWeekend = event.altKey || isAltPressedRef.current;
      const splitResult = buildSegmentsAfterSplitShift(
        task,
        ganttDragState.originalSegments,
        ganttDragState.segmentIndex,
        ganttDragState.splitOffset ?? 1,
        offsetDays,
        allowWeekend
      );
      if (!splitResult) return;
      applyPreviewSegments(task.id, splitResult.segments);
    };

    const handleMouseUp = (event: MouseEvent) => {
      const task = tasks.find(item => item.id === ganttDragState.taskId);
      if (!task) {
        setGanttDragState(null);
        setSegmentDragPreview(null);
        segmentClickCandidateRef.current = null;
        ganttDragMovedRef.current = false;
        return;
      }
      if (ganttDragState.mode === "segment-move" && !ganttDragMovedRef.current) {
        const clickCandidate = segmentClickCandidateRef.current;
        if (clickCandidate && clickCandidate.taskId === task.id) {
          openSegmentEditor(
            clickCandidate.taskId,
            clickCandidate.segmentIndex,
            clickCandidate.clientX,
            clickCandidate.clientY
          );
        }
        setGanttDragState(null);
        setSegmentDragPreview(null);
        segmentClickCandidateRef.current = null;
        ganttDragMovedRef.current = false;
        return;
      }
      const pointerDayIndex = getPointerDayIndex(event.clientX, ganttDragState.timelineLeft);
      if (ganttDragState.mode === "segment-move") {
        const newStartDayIndex = pointerDayIndex - (ganttDragState.pointerDayOffset ?? 0);
        const newStartDate = getDateFromDayIndex(newStartDayIndex);
        const allowWeekend = event.altKey || isAltPressedRef.current;
        const moveResult = buildSegmentsAfterMove(
          task,
          ganttDragState.originalSegments,
          ganttDragState.segmentIndex,
          newStartDate,
          allowWeekend
        );
        if (moveResult.overlapsNext) {
          setSegmentOverlapPrompt({
            taskId: task.id,
            originalSegments: ganttDragState.originalSegments,
            proposedSegments: moveResult.segments,
            movedIndex: ganttDragState.segmentIndex,
            deltaDays: moveResult.deltaDays,
          });
          setSegmentDragPreview({
            taskId: task.id,
            segments: moveResult.segments,
            manualWorkingDates: buildTaskScheduleFromSegments(
              moveResult.segments,
              ganttDragState.originalManualWorkingDates
            ).manualWorkingDates,
          });
          setGanttDragState(null);
          segmentClickCandidateRef.current = null;
          ganttDragMovedRef.current = false;
          return;
        }
        updateTaskSegments(task.id, moveResult.segments);
        setSegmentDragPreview(null);
        setGanttDragState(null);
        segmentClickCandidateRef.current = null;
        ganttDragMovedRef.current = false;
        return;
      }

      const offsetDays = pointerDayIndex - ganttDragState.startPointerDayIndex;
      const allowWeekend = event.altKey || isAltPressedRef.current;
      const splitResult = buildSegmentsAfterSplitShift(
        task,
        ganttDragState.originalSegments,
        ganttDragState.segmentIndex,
        ganttDragState.splitOffset ?? 1,
        offsetDays,
        allowWeekend
      );
      if (!splitResult) {
        setSegmentDragPreview(null);
        setGanttDragState(null);
        segmentClickCandidateRef.current = null;
        ganttDragMovedRef.current = false;
        return;
      }
      if (splitResult.overlapsNext) {
        setSegmentOverlapPrompt({
          taskId: task.id,
          originalSegments: ganttDragState.originalSegments,
          proposedSegments: splitResult.segments,
          movedIndex: splitResult.movedIndex,
          deltaDays: splitResult.deltaDays,
        });
        setSegmentDragPreview({
          taskId: task.id,
          segments: splitResult.segments,
          manualWorkingDates: buildTaskScheduleFromSegments(
            splitResult.segments,
            ganttDragState.originalManualWorkingDates
          ).manualWorkingDates,
        });
        setGanttDragState(null);
        segmentClickCandidateRef.current = null;
        ganttDragMovedRef.current = false;
        return;
      }
      updateTaskSegments(task.id, splitResult.segments);
      setSegmentDragPreview(null);
      setGanttDragState(null);
      segmentClickCandidateRef.current = null;
      ganttDragMovedRef.current = false;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGanttDragState(null);
        setSegmentDragPreview(null);
        segmentClickCandidateRef.current = null;
        ganttDragMovedRef.current = false;
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    buildSegmentsAfterMove,
    buildSegmentsAfterSplitShift,
    buildTaskScheduleFromSegments,
    ganttDragState,
    getPointerDayIndex,
    getDateFromDayIndex,
    openSegmentEditor,
    tasks,
    updateTaskSegments,
  ]);

  useEffect(() => {
    if (!ganttInteraction) return;

    const handleMouseMove = (event: MouseEvent) => {
      if (!ganttInteractionMovedRef.current) {
        const moved =
          Math.abs(event.clientX - ganttInteraction.startClientX) > SEGMENT_CLICK_DRAG_THRESHOLD_PX ||
          Math.abs(event.clientY - ganttInteraction.startClientY) > SEGMENT_CLICK_DRAG_THRESHOLD_PX;
        if (moved) {
          ganttInteractionMovedRef.current = true;
        }
      }
      const task = tasks.find(item => item.id === ganttInteraction.taskId);
      if (!task) return;
      const pointerDayIndex = getPointerDayIndex(event.clientX, ganttInteraction.timelineLeft);
      const offsetDays = pointerDayIndex - ganttInteraction.startPointerDayIndex;
      const allowWeekend = ganttInteraction.mode === "move" ? event.altKey || isAltPressedRef.current : false;
      const preview = getDragPreview(task, ganttInteraction, offsetDays, allowWeekend);
      setGanttPreview({
        taskId: task.id,
        startDate: preview.startDate,
        duration: preview.duration,
        breakDates: preview.breakDates,
        manualWorkingDates: preview.manualWorkingDates,
      });
    };

    const handleMouseUp = (event: MouseEvent) => {
      const task = tasks.find(item => item.id === ganttInteraction.taskId);
      if (!task) {
        setGanttInteraction(null);
        setGanttPreview(null);
        segmentClickCandidateRef.current = null;
        ganttInteractionMovedRef.current = false;
        return;
      }
      if (ganttInteraction.mode === "move" && !ganttInteractionMovedRef.current) {
        const clickCandidate = segmentClickCandidateRef.current;
        if (clickCandidate && clickCandidate.taskId === task.id) {
          openSegmentEditor(
            clickCandidate.taskId,
            clickCandidate.segmentIndex,
            clickCandidate.clientX,
            clickCandidate.clientY
          );
        }
        setGanttInteraction(null);
        setGanttPreview(null);
        segmentClickCandidateRef.current = null;
        ganttInteractionMovedRef.current = false;
        return;
      }
      const pointerDayIndex = getPointerDayIndex(event.clientX, ganttInteraction.timelineLeft);
      const offsetDays = pointerDayIndex - ganttInteraction.startPointerDayIndex;
      const allowWeekend = ganttInteraction.mode === "move" ? event.altKey || isAltPressedRef.current : false;
      const computedPreview = getDragPreview(task, ganttInteraction, offsetDays, allowWeekend);
      const preview = selectDropPreview({
        mode: ganttInteraction.mode,
        taskId: task.id,
        moved: ganttInteractionMovedRef.current,
        computedPreview,
        livePreview: ganttPreviewRef.current,
      });
      const baseTask = tasksData.find(item => item.id === task.id) ?? task;
      const autoDuration = isAutoDurationTask(baseTask);
      const breaksChanged =
        normalizeBreakDates(preview.breakDates).join("|") !==
        normalizeBreakDates(task.breakDates || []).join("|");
      const manualWorkingChanged =
        normalizeManualWorkingDates(preview.manualWorkingDates).join("|") !==
        normalizeManualWorkingDates(task.manualWorkingDates || []).join("|");
      const startChanged = preview.startDate.getTime() !== task.startDate.getTime();
      const durationChanged = preview.duration !== task.duration;
      if (!startChanged && !durationChanged && !breaksChanged && !manualWorkingChanged) {
        setGanttInteraction(null);
        setGanttPreview(null);
        segmentClickCandidateRef.current = null;
        ganttInteractionMovedRef.current = false;
        return;
      }

      if (ganttInteraction.mode === "move") {
        applyTaskTimingChange(
          task.id,
          {
            startDate: preview.startDate,
            constraintType: "MSO",
            constraintDate: preview.startDate,
            breakDates: preview.breakDates,
            manualWorkingDates: preview.manualWorkingDates,
          },
          "move"
        );
      } else if (ganttInteraction.mode === "resize-start") {
        if (autoDuration) {
          updateTaskAutoDuration(task.id, preview.duration);
        }
        applyTaskTimingChange(
          task.id,
          {
            startDate: preview.startDate,
            duration: preview.duration,
            constraintType: "MSO",
            constraintDate: preview.startDate,
            manualWorkingDates: preview.manualWorkingDates,
          },
          "resize-start"
        );
      } else {
        if (autoDuration) {
          updateTaskAutoDuration(task.id, preview.duration);
        }
        applyTaskTimingChange(
          task.id,
          {
            duration: preview.duration,
            manualWorkingDates: preview.manualWorkingDates,
          },
          "resize-end"
        );
      }
      setGanttInteraction(null);
      setGanttPreview(null);
      segmentClickCandidateRef.current = null;
      ganttInteractionMovedRef.current = false;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGanttInteraction(null);
        setGanttPreview(null);
        segmentClickCandidateRef.current = null;
        ganttInteractionMovedRef.current = false;
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    applyTaskTimingChange,
    ganttInteraction,
    getDragPreview,
    getPointerDayIndex,
    isAutoDurationTask,
    openSegmentEditor,
    tasks,
    tasksData,
    updateTaskAutoDuration,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
        return;
      }
      setIsSpacePressed(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setIsSpacePressed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Alt') {
        setIsAltPressed(true);
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Alt') {
        setIsAltPressed(false);
      }
    };
    const handleBlur = () => setIsAltPressed(false);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    if (!isPanning) return;
    const container = ganttScrollRef.current;
    if (!container) return;

    const handleMouseMove = (event: MouseEvent) => {
      if (!panStateRef.current) return;
      panStateRef.current.lastDelta = event.clientX - panStateRef.current.startX;
      if (panStateRef.current.rafId) return;
      panStateRef.current.rafId = window.requestAnimationFrame(() => {
        if (!panStateRef.current || !ganttScrollRef.current) return;
        ganttScrollRef.current.scrollLeft =
          panStateRef.current.startScrollLeft - panStateRef.current.lastDelta;
        if (panStateRef.current) {
          panStateRef.current.rafId = null;
        }
      });
    };

    const handleMouseUp = () => {
      if (panStateRef.current?.rafId) {
        cancelAnimationFrame(panStateRef.current.rafId);
      }
      panStateRef.current = null;
      setIsPanning(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (panStateRef.current?.rafId) {
        cancelAnimationFrame(panStateRef.current.rafId);
      }
      panStateRef.current = null;
    };
  }, [isPanning]);

  // Календарь - состояние для текущего отображаемого месяца
  const [calendarDate, setCalendarDate] = useState(new Date());

  // Функция для получения дней месяца
  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startingDayOfWeek = (firstDay.getDay() - CALENDAR_WEEK_START + 7) % 7;

    const days: (number | null)[] = [];
    
    // Добавляем пустые ячейки для выравнивания
    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push(null);
    }
    
    // Добавляем дни месяца
    for (let i = 1; i <= daysInMonth; i++) {
      days.push(i);
    }
    
    return days;
  };

  // Функция для выбора даты
  const selectDate = (day: number) => {
    const newDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      day
    );
    setProjectStartDate(newDate);
    setShowDatePicker(false);
  };

  const openScenarioStartDatePicker = () => {
    setCalendarDate(new Date(scenarioStartDateDraft || new Date()));
    setScenarioShowDatePicker(true);
  };

  const selectScenarioStartDate = (day: number) => {
    const newDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), day);
    setScenarioStartDateDraft(newDate);
    setCalendarDate(newDate);
    setScenarioShowDatePicker(false);
  };

  const openTeamDatePicker = (target: "start" | "end") => {
    const currentValue = target === "start" ? teamIntervalStart : teamIntervalEnd;
    setCalendarDate(new Date(currentValue || new Date()));
    setTeamDatePickerOpen(target);
  };

  const selectTeamIntervalDate = (day: number) => {
    if (!teamDatePickerOpen) return;
    const newDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      day
    );
    if (teamDatePickerOpen === "start") {
      setTeamIntervalStart(newDate);
    } else {
      setTeamIntervalEnd(newDate);
    }
    setTeamDatePickerOpen(null);
  };

  const openAnalyticsDatePicker = (target: "start" | "end", event: React.MouseEvent) => {
    event.stopPropagation();
    setAnalyticsDatePickerAnchor(event.currentTarget as HTMLElement);
    const currentValue = target === "start" ? analyticsIntervalStart : analyticsIntervalEnd;
    setCalendarDate(new Date(currentValue || new Date()));
    setAnalyticsDatePickerOpen(target);
  };

  const selectAnalyticsIntervalDate = (day: number) => {
    if (!analyticsDatePickerOpen) return;
    const newDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      day
    );
    if (analyticsDatePickerOpen === "start") {
      setAnalyticsIntervalStart(newDate);
    } else {
      setAnalyticsIntervalEnd(newDate);
    }
    setAnalyticsIntervalIsDefault(false);
    setCalendarDate(newDate);
    setAnalyticsDatePickerOpen(null);
    setAnalyticsDatePickerAnchor(null);
  };

  const openAnalyticsRolePopup = () => {
    setAnalyticsRoleDraftIds(analyticsRoleIds);
    setAnalyticsRolePopupOpen(true);
  };

  const closeAnalyticsRolePopup = () => {
    setAnalyticsRolePopupOpen(false);
  };

  const toggleAnalyticsRoleDraft = (roleId: string) => {
    setAnalyticsRoleDraftIds(prev =>
      prev.includes(roleId) ? prev.filter(id => id !== roleId) : [...prev, roleId]
    );
  };

  const applyAnalyticsRoleSelection = () => {
    if (analyticsRoleDraftIds.length === 0) return;
    setAnalyticsRoleIds(analyticsRoleDraftIds);
    setAnalyticsRolePopupOpen(false);
  };

  const openAnalyticsResourcePopup = () => {
    setAnalyticsResourceDraftIds(analyticsResourceIds);
    setAnalyticsResourcePopupOpen(true);
  };

  const closeAnalyticsResourcePopup = () => {
    setAnalyticsResourcePopupOpen(false);
  };

  const toggleAnalyticsResourceDraft = (resourceId: string) => {
    setAnalyticsResourceDraftIds(prev =>
      prev.includes(resourceId) ? prev.filter(id => id !== resourceId) : [...prev, resourceId]
    );
  };

  const applyAnalyticsResourceSelection = () => {
    if (analyticsResourceDraftIds.length === 0) return;
    setAnalyticsResourceIds(analyticsResourceDraftIds);
    setAnalyticsResourcePopupOpen(false);
  };

  const openGanttResourceFilter = () => {
    setGanttGroupFilterDraftIds(ganttGroupFilterIds);
    setGanttGroupFilterDraftImplicitAll(ganttGroupFilterImplicitAll);
    setGanttResourceFilterDraftIds(ganttResourceFilterIds);
    setGanttResourceFilterDraftImplicitAll(ganttResourceFilterImplicitAll);
    setGanttIncludeUnassignedDraft(
      ganttResourceFilterImplicitAll ? false : ganttIncludeUnassigned
    );
    setGanttResourceFilterOpen(true);
  };

  const closeGanttResourceFilter = () => {
    setGanttResourceFilterOpen(false);
  };

  const toggleGanttGroupFilterDraft = (groupId: string) => {
    const allGroupIds = allGanttGroupIds;
    const selected = ganttGroupFilterDraftImplicitAll
      ? new Set(allGroupIds)
      : new Set(ganttGroupFilterDraftIds.filter(id => allGroupIds.includes(id)));

    if (selected.has(groupId)) {
      selected.delete(groupId);
    } else {
      selected.add(groupId);
    }

    const nextIds = allGroupIds.filter(id => selected.has(id));
    if (nextIds.length === allGroupIds.length) {
      setGanttGroupFilterDraftIds([]);
      setGanttGroupFilterDraftImplicitAll(true);
      return;
    }
    setGanttGroupFilterDraftIds(nextIds);
    setGanttGroupFilterDraftImplicitAll(false);
  };

  const toggleGanttResourceFilterDraft = (resourceId: string) => {
    const allResourceIds = allGanttResourceIds;
    const selected = ganttResourceFilterDraftImplicitAll
      ? new Set(allResourceIds)
      : new Set(ganttResourceFilterDraftIds.filter(id => allResourceIds.includes(id)));
    const nextIncludeUnassigned = ganttResourceFilterDraftImplicitAll
      ? true
      : ganttIncludeUnassignedDraft;

    if (selected.has(resourceId)) {
      selected.delete(resourceId);
    } else {
      selected.add(resourceId);
    }

    const nextIds = allResourceIds.filter(id => selected.has(id));
    if (nextIds.length === allResourceIds.length && nextIncludeUnassigned) {
      setGanttResourceFilterDraftIds([]);
      setGanttIncludeUnassignedDraft(false);
      setGanttResourceFilterDraftImplicitAll(true);
      return;
    }
    setGanttResourceFilterDraftIds(nextIds);
    setGanttIncludeUnassignedDraft(nextIncludeUnassigned);
    setGanttResourceFilterDraftImplicitAll(false);
  };

  const toggleGanttIncludeUnassignedDraft = () => {
    const allResourceIds = allGanttResourceIds;

    if (ganttResourceFilterDraftImplicitAll) {
      setGanttResourceFilterDraftIds(allResourceIds);
      setGanttIncludeUnassignedDraft(false);
      setGanttResourceFilterDraftImplicitAll(false);
      return;
    }

    const nextIncludeUnassigned = !ganttIncludeUnassignedDraft;
    if (ganttResourceFilterDraftIds.length === allResourceIds.length && nextIncludeUnassigned) {
      setGanttResourceFilterDraftIds([]);
      setGanttIncludeUnassignedDraft(false);
      setGanttResourceFilterDraftImplicitAll(true);
      return;
    }
    setGanttIncludeUnassignedDraft(nextIncludeUnassigned);
  };

  const clearGanttGroupFilterDraft = () => {
    setGanttGroupFilterDraftIds([]);
    setGanttGroupFilterDraftImplicitAll(false);
  };

  const selectAllGanttGroupFilterDraft = () => {
    setGanttGroupFilterDraftIds([]);
    setGanttGroupFilterDraftImplicitAll(true);
  };

  const clearGanttResourceFilterDraft = () => {
    setGanttResourceFilterDraftIds([]);
    setGanttIncludeUnassignedDraft(false);
    setGanttResourceFilterDraftImplicitAll(false);
  };

  const selectAllGanttResourceFilterDraft = () => {
    setGanttResourceFilterDraftIds([]);
    setGanttIncludeUnassignedDraft(false);
    setGanttResourceFilterDraftImplicitAll(true);
  };

  const resetGanttResourceFilterDraft = () => {
    setGanttGroupFilterDraftIds([]);
    setGanttGroupFilterDraftImplicitAll(true);
    setGanttResourceFilterDraftIds([]);
    setGanttIncludeUnassignedDraft(false);
    setGanttResourceFilterDraftImplicitAll(true);
  };

  const applyGanttResourceFilter = () => {
    setGanttGroupFilterIds(ganttGroupFilterDraftIds);
    setGanttGroupFilterImplicitAll(ganttGroupFilterDraftImplicitAll);
    setGanttResourceFilterIds(ganttResourceFilterDraftIds);
    setGanttIncludeUnassigned(
      ganttResourceFilterDraftImplicitAll ? false : ganttIncludeUnassignedDraft
    );
    setGanttResourceFilterImplicitAll(ganttResourceFilterDraftImplicitAll);
    setGanttResourceFilterOpen(false);
  };

  const resetAnalyticsInterval = () => {
    setAnalyticsIntervalStart(new Date(projectStartDate));
    setAnalyticsIntervalEnd(new Date(projectDeadline));
    setAnalyticsIntervalIsDefault(true);
    setAnalyticsDatePickerOpen(null);
    setAnalyticsDatePickerAnchor(null);
  };

  const openTaskDatePicker = (task: Task) => {
    const baseDate =
      task.constraintType === "MSO" && task.constraintDate
        ? new Date(task.constraintDate)
        : task.startDate || new Date();
    setCalendarDate(new Date(baseDate));
    setTaskDatePickerOpenId(task.id);
  };

  const toggleTaskDatePicker = (task: Task, event?: React.MouseEvent) => {
    event?.stopPropagation();
    taskDatePickerOpenId === task.id
      ? setTaskDatePickerOpenId(null)
      : openTaskDatePicker(task);
  };

  const updateTaskStartDateInline = (task: Task, value: string) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const nextDate = parseDateInput(value);
    if (Number.isNaN(nextDate.getTime())) return;
    const manualWorkingDates = ensureManualWorkingDatesForDate(
      task.manualWorkingDates,
      nextDate
    );
    applyTaskTimingChange(
      task.id,
      {
        startDate: nextDate,
        constraintType: "MSO",
        constraintDate: nextDate,
        manualWorkingDates,
      },
      "manual-start"
    );
  };

  const jumpToTaskStartDate = (task: Task) => {
    if (Number.isNaN(task.startDate.getTime())) return;
    scrollToDayIndex(getDayIndexFromDate(task.startDate));
  };

  const selectTaskDate = (taskId: string, day: number) => {
    const newDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      day
    );
    const task = tasks.find(item => item.id === taskId);
    const manualWorkingDates = ensureManualWorkingDatesForDate(
      task?.manualWorkingDates,
      newDate
    );
    applyTaskTimingChange(
      taskId,
      {
        startDate: newDate,
        constraintType: "MSO",
        constraintDate: newDate,
        manualWorkingDates,
      },
      "manual-start"
    );
    setTaskDatePickerOpenId(null);
  };

  // Навигация по месяцам
  const prevMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1));
  };

  const nextMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1));
  };

  // Вычисляем дату окончания проекта (дедлайн) - конец последней задачи
  const projectDeadline = useMemo(() => {
    if (tasks.length === 0) return new Date();
    
    const maxEndDate = Math.max(
      ...tasks.map(t => (t.earlyFinish ? t.earlyFinish.getTime() : t.startDate.getTime() + t.duration * DAY_MS))
    );
    
    return new Date(maxEndDate);
  }, [tasks]);

  useEffect(() => {
    if (!analyticsIntervalIsDefault) return;
    setAnalyticsIntervalStart(new Date(projectStartDate));
    setAnalyticsIntervalEnd(new Date(projectDeadline));
  }, [analyticsIntervalIsDefault, projectDeadline, projectStartDate]);

  const deadlineDayIndex = useMemo(() => {
    return Math.max(
      0,
      getCalendarDaySpanInclusive(
        normalizeDate(projectStartDate),
        normalizeDate(projectDeadline)
      ) - 1
    );
  }, [projectDeadline, projectStartDate]);

  // Вычисляем статистику критического пути
  const criticalPathStats = useMemo(() => {
    const criticalTasks = tasks.filter(t => t.isCritical);
    const totalTasks = tasks.length;
    const criticalCount = criticalTasks.length;
    const criticalPercentage = totalTasks > 0 ? Math.round((criticalCount / totalTasks) * 100) : 0;
    
    // Длина критического пути в текущей модели считается до exclusive projectDeadline.
    const projectLengthDays = Math.max(
      0,
      getCalendarDaySpanInclusive(
        normalizeDate(projectStartDate),
        normalizeDate(projectDeadline)
      ) - 1
    );
    
    return {
      criticalCount,
      totalTasks,
      criticalPercentage,
      projectLengthDays
    };
  }, [tasks, projectDeadline, projectStartDate]);

  const plannedResourceLoad = useMemo(() => {
    const load = new Map<string, Record<string, number>>();
    activeResources.forEach(resource => load.set(resource.id, {}));
    const taskResourceLoadMap = new Map<string, Map<string, Record<string, number>>>();
    const spilloverByTaskId = new Map<string, number>();
    if (shouldUseLightweightResourceCalcs) {
      return { resourceLoadMap: load, taskResourceLoadMap, spilloverByTaskId };
    }
    return calculatePlannedResourceAllocation({
      activeResources,
      tasks,
      groups,
      assignmentsByResourceIdMap,
      assignmentsByTaskIdMap,
      resourceByIdMap: resourceById,
      getTaskWorkHours,
      getResourceCalendar,
      isResourceAvailableOnDate,
      maxAllocationDays: MAX_LEVELING_ALLOCATION_DAYS,
      skipParentTasks: true,
    });
  }, [
    activeResources,
    assignmentsByResourceIdMap,
    assignmentsByTaskIdMap,
    groups,
    resourceById,
    resourceCalendars,
    resourceLoads,
    resources,
    shouldUseLightweightResourceCalcs,
    tasks,
  ]);

  const resourceLoadMap = plannedResourceLoad.resourceLoadMap;
  const taskResourceLoadMap = plannedResourceLoad.taskResourceLoadMap;
  const plannedSpilloverByTaskId = plannedResourceLoad.spilloverByTaskId;

  const resourceActualDailyMap = useMemo(() => {
    const load = new Map<string, Record<string, number>>();
    resources.forEach(resource => load.set(resource.id, {}));

    assignments.forEach(assignment => {
      const resource = resourceById.get(assignment.resourceId);
      if (!resource) return;
      const task = tasksById.get(assignment.taskId);
      if (!task || task.isParent) return;

      const actualDaily = assignment.actualDaily;
      if (actualDaily && Object.keys(actualDaily).length > 0) {
        const resourceLoad = load.get(resource.id) ?? {};
        Object.entries(actualDaily).forEach(([dateKey, hours]) => {
          if (!hours || hours <= 0) return;
          resourceLoad[dateKey] = (resourceLoad[dateKey] || 0) + hours;
        });
        load.set(resource.id, resourceLoad);
        return;
      }

      const actualHours = assignment.actualHours || 0;
      if (actualHours <= 0) return;

      const breakSet = getTaskBreakDateSet(task);
      const manualSet = getTaskManualWorkingDateSet(task);
      const currentDate = alignToTaskWorkingDayForward(task.actualStart ?? task.startDate, breakSet, manualSet);
      let remainingHours = actualHours;
      let safety = 0;
      const maxIterations = 10000;

      while (remainingHours > 0 && safety < maxIterations) {
        safety += 1;
        const dateKey = formatDateKey(currentDate);
        const isTaskDay = isTaskWorkingDate(currentDate, breakSet, manualSet);
        const isAvailable = isResourceWorkingOnDate(resource.id, currentDate);
        if (isTaskDay && isAvailable) {
          const calendar = getResourceCalendar(resource.id, currentDate);
          const dailyCapacity = (assignment.units / 100) * calendar.workingHoursPerDay;
          if (dailyCapacity <= 0) {
            currentDate.setDate(currentDate.getDate() + 1);
            continue;
          }
          const resourceLoad = load.get(resource.id) ?? {};
          const allocation = Math.min(remainingHours, dailyCapacity);
          resourceLoad[dateKey] = (resourceLoad[dateKey] || 0) + allocation;
          load.set(resource.id, resourceLoad);
          remainingHours -= allocation;
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }
    });

    return load;
  }, [assignments, resourceById, resourceCalendars, resourceLoads, resources, tasksById]);

  const getResourceLoadForDate = (resourceId: string, date: Date) => {
    const dailyCapacity = getResourceMaxUnitsForDate(resourceId, date) / 5;
    if (dailyCapacity <= 0) return { totalHours: 0, percent: 0 };
    const dateKey = formatDateKey(date);
    const actualLoad = resourceActualDailyMap.get(resourceId) || {};
    const plannedLoad = resourceLoadMap.get(resourceId) || {};
    const hasActualOnDate = Object.prototype.hasOwnProperty.call(actualLoad, dateKey);
    const totalHours = (hasActualOnDate ? actualLoad[dateKey] : plannedLoad[dateKey]) || 0;
    return {
      totalHours,
      percent: (totalHours / dailyCapacity) * 100,
    };
  };

  const getResourceLoadPercent = (resourceId: string, date: Date) =>
    getResourceLoadForDate(resourceId, date).percent;

  const getTaskAssignmentRequiredHoursOnDate = (
    task: Task,
    assignment: TaskAssignment,
    date: Date,
    ownHoursForDate?: number
  ) => {
    const taskAssignments = getTaskAssignments(task.id);
    if (taskAssignments.length === 0) return 0;
    if (Number.isFinite(ownHoursForDate) && (ownHoursForDate || 0) > 0) {
      return ownHoursForDate || 0;
    }

    const taskWorkHours = getTaskWorkHours(task);
    const dailyCapacities = taskAssignments.map((item) => {
      const taskResource = resourceById.get(item.resourceId);
      if (!taskResource || taskResource.isActive === false) return 0;
      const calendar = getResourceCalendar(item.resourceId, date);
      return (item.units / 100) * calendar.workingHoursPerDay;
    });
    const totalDailyCapacity = dailyCapacities.reduce((sum, value) => sum + value, 0);

    const assignmentResource = resourceById.get(assignment.resourceId);
    if (!assignmentResource || assignmentResource.isActive === false) return 0;
    const assignmentCalendar = getResourceCalendar(assignment.resourceId, date);
    const assignmentDailyCapacity = (assignment.units / 100) * assignmentCalendar.workingHoursPerDay;
    if (assignmentDailyCapacity <= 0) return 0;

    if (taskWorkHours > 0 && totalDailyCapacity > 0) {
      const assignmentTotalHours = taskWorkHours * (assignmentDailyCapacity / totalDailyCapacity);
      return Math.min(assignmentTotalHours, assignmentDailyCapacity);
    }
    if (taskWorkHours <= 0) {
      return assignmentDailyCapacity;
    }
    return 0;
  };

  // Проверяет, есть ли у исполнителей задачи свободное время в указанный день
  // с учетом того, что собственная нагрузка этой задачи не должна считаться "чужой" занятостью.
  const getResourceFreeTimeOnDate = (task: Task, date: Date): {
    hasFreeTime: boolean;
    details: Array<{ resourceId: string; name: string; available: number; required: number }>;
  } => {
    const taskAssignments = getTaskAssignments(task.id);
    if (taskAssignments.length === 0) return { hasFreeTime: true, details: [] };
    const dateKey = formatDateKey(date);

    const details = taskAssignments.map(assignment => {
      const resource = resourceById.get(assignment.resourceId);
      const calendar = getResourceCalendar(assignment.resourceId, date);
      const loadData = getResourceLoadForDate(assignment.resourceId, date);
      const taskLoadByResource = taskResourceLoadMap.get(task.id);
      const ownHoursForDate = taskLoadByResource?.get(assignment.resourceId)?.[dateKey] || 0;
      const occupiedByOthers = Math.max(0, loadData.totalHours - ownHoursForDate);
      const isAvailable = isResourceAvailableOnDate(assignment.resourceId, date);
      const available = isAvailable ? Math.max(0, calendar.workingHoursPerDay - occupiedByOthers) : 0;
      const required = getTaskAssignmentRequiredHoursOnDate(task, assignment, date, ownHoursForDate);
      return {
        resourceId: assignment.resourceId,
        name: resource ? `${resource.firstName} ${resource.lastName}` : 'Неизвестный',
        available: Math.round(available * 100) / 100,
        required: Math.round(required * 100) / 100
      };
    });

    const hasFreeTime = details.every(d => d.required <= 0 || d.available + 0.0001 >= d.required);
    return { hasFreeTime, details };
  };

  // Проверка перегрузки ресурса в текущем стартовом дне задачи.
  // Этот useMemo должен быть после getResourceFreeTimeOnDate
  const resourceOverloadByTaskId = useMemo(() => {
    const map = new Map<string, TaskViolation>();
    tasks.forEach(task => {
      if (task.isParent) return;
      const taskAssignments = getTaskAssignments(task.id);
      if (taskAssignments.length === 0) return;
      const actualStart = new Date(task.startDate);
      const resourceCheck = getResourceFreeTimeOnDate(task, actualStart);
      if (resourceCheck.hasFreeTime) return;
      map.set(task.id, {
        kind: "resource_overload",
        date: actualStart,
        isBlocking: false,
        details: resourceCheck.details.map(d => ({
          resourceId: d.resourceId,
          name: d.name,
          requiredHours: d.required,
          availableHours: d.available,
        })),
      });
    });
    return map;
  }, [
    assignmentsByTaskIdMap,
    resourceActualDailyMap,
    resourceById,
    resourceCalendars,
    resourceLoads,
    resourceLoadMap,
    resources,
    taskResourceLoadMap,
    tasks,
  ]);

  const formatHoursLabel = (hours: number) => {
    const rounded = Math.round(hours * 10) / 10;
    // Всегда показываем десятые (1 знак после запятой)
    return `${rounded.toFixed(1)}ч`;
  };

  const formatHoursValue = (hours: number) => {
    const rounded = Math.round(hours * 10) / 10;
    // Всегда показываем десятые (1 знак после запятой)
    return rounded.toFixed(1);
  };

  const formatLoadValue = (hours: number) => {
    const rounded = Math.round(hours * 10) / 10;
    // Загрузка ч/нед - всегда с десятыми (1 знак после запятой)
    return rounded.toFixed(1);
  };

  const roundScenarioNumber = (value: number) => roundHoursValue(value, 1);

  const formatMoney = (value: number) => {
    const rounded = Math.round((value || 0) * 10) / 10;
    // Всегда показываем десятые (1 знак после запятой)
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(rounded);
  };

  const getComparisonDeltaClassName = (delta: number) => {
    if (delta > 0.0001) return "text-red-600";
    if (delta < -0.0001) return "text-green-700";
    return "text-brand-black/50";
  };

  const formatComparisonSigned = (value: number, fractionDigits = 0) => {
    const rounded = roundHoursValue(value, fractionDigits);
    if (Math.abs(rounded) < 0.0001) return "0";
    const sign = rounded > 0 ? "+" : "";
    return `${sign}${rounded.toFixed(fractionDigits)}`;
  };

  const formatComparisonDaysDelta = (delta: number) => `${formatComparisonSigned(delta, 0)} дн`;

  const formatComparisonMoneyDelta = (delta: number) => {
    if (Math.abs(delta) < 0.0001) return formatMoney(0);
    const sign = delta > 0 ? "+" : "-";
    return `${sign}${formatMoney(Math.abs(delta))}`;
  };

  const formatRate = (value: number) => {
    const rounded = Math.round((value || 0) * 10) / 10;
    // Всегда показываем десятые (1 знак после запятой)
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(rounded);
  };

  function formatSelectionLabel(selectedIds: string[], getLabel: (id: string) => string) {
    if (selectedIds.length === 0) return "Не выбрано";
    const labels = selectedIds
      .map(id => getLabel(id))
      .filter(label => label && label !== "—");
    if (labels.length === 0) return "Не выбрано";
    if (labels.length <= 2) return labels.join(", ");
    return `Выбрано: ${labels.length}`;
  }

  const getTableAlignClass = (align?: "left" | "center" | "right") => {
    if (align === "center") return "text-center";
    if (align === "right") return "text-right";
    return "text-left";
  };

  const getTableHeaderJustify = (align?: "left" | "center" | "right") => {
    if (align === "center") return "justify-center";
    if (align === "right") return "justify-end";
    return "justify-start";
  };

  const normalizeTableFilterValue = (value: unknown) => String(value ?? "").trim().toLowerCase();

  const compareTableValues = (left: unknown, right: unknown) => {
    if (left instanceof Date && right instanceof Date) {
      return left.getTime() - right.getTime();
    }
    if (typeof left === "number" && typeof right === "number") {
      return left - right;
    }
    return String(left ?? "").localeCompare(String(right ?? ""), "ru", { sensitivity: "base" });
  };

  const applyTableSortAndFilter = <T,>(
    rows: T[],
    columns: TableColumn<T>[],
    sortState: TableSortState,
    filtersState: TableFiltersState | undefined
  ) => {
    const activeFilters = Object.entries(filtersState ?? {}).filter(([, value]) => value.trim().length > 0);
    let nextRows = rows;

    if (activeFilters.length > 0) {
      nextRows = rows.filter(row =>
        activeFilters.every(([key, value]) => {
          const column = columns.find(item => item.key === key);
          if (!column) return true;
          const rawValue = column.getFilterValue
            ? column.getFilterValue(row)
            : column.getSortValue
            ? column.getSortValue(row)
            : "";
          return normalizeTableFilterValue(rawValue).includes(normalizeTableFilterValue(value));
        })
      );
    }

    if (sortState) {
      const column = columns.find(item => item.key === sortState.key);
      if (column) {
        const direction = sortState.direction === "asc" ? 1 : -1;
        nextRows = [...nextRows].sort((left, right) => {
          const leftValue = column.getSortValue
            ? column.getSortValue(left)
            : column.getFilterValue
            ? column.getFilterValue(left)
            : "";
          const rightValue = column.getSortValue
            ? column.getSortValue(right)
            : column.getFilterValue
            ? column.getFilterValue(right)
            : "";
          return compareTableValues(leftValue, rightValue) * direction;
        });
      }
    }

    return nextRows;
  };

  const toggleTableSort = (tableId: string, columnKey: string) => {
    setTableSorts(prev => {
      const current = prev[tableId];
      if (!current || current.key !== columnKey) {
        return { ...prev, [tableId]: { key: columnKey, direction: "asc" } };
      }
      if (current.direction === "asc") {
        return { ...prev, [tableId]: { key: columnKey, direction: "desc" } };
      }
      return { ...prev, [tableId]: null };
    });
  };

  const updateTableFilter = (tableId: string, columnKey: string, value: string) => {
    setTableFilters(prev => ({
      ...prev,
      [tableId]: {
        ...(prev[tableId] ?? {}),
        [columnKey]: value,
      },
    }));
  };

  const renderTableHead = <T,>(tableId: string, columns: TableColumn<T>[]) => {
    const filters = tableFilters[tableId] ?? {};
    const sortState = tableSorts[tableId] ?? null;

    return (
      <thead className="text-[10px] text-brand-black/60 bg-white">
        <tr className="border-b border-brand-gray">
          {columns.map(column => {
            const alignClass = getTableAlignClass(column.align);
            const justifyClass = getTableHeaderJustify(column.align);
            const isSorted = sortState?.key === column.key;
            return (
              <th key={column.key} className={`px-3 py-2 ${alignClass}`}>
                <button
                  type="button"
                  onClick={() => toggleTableSort(tableId, column.key)}
                  className={`w-full flex items-center gap-1 ${justifyClass} hover:text-brand-black`}
                >
                  <span>{column.label}</span>
                  {isSorted && sortState?.direction === "asc" && (
                    <ChevronUp className="w-3 h-3 text-brand-black/60" />
                  )}
                  {isSorted && sortState?.direction === "desc" && (
                    <ChevronDown className="w-3 h-3 text-brand-black/60" />
                  )}
                </button>
              </th>
            );
          })}
        </tr>
        <tr className="border-b border-brand-gray/60 bg-surface-muted/60">
          {columns.map(column => {
            const alignClass = getTableAlignClass(column.align);
            const value = filters[column.key] ?? "";
            return (
              <th key={`${tableId}-${column.key}-filter`} className={`px-3 py-1 ${alignClass}`}>
                <input
                  type="text"
                  value={value}
                  onChange={(event) => updateTableFilter(tableId, column.key, event.target.value)}
                  placeholder="Фильтр"
                  className={`w-full rounded border border-brand-gray/60 bg-white px-2 py-1 text-[9px] ${alignClass}`}
                />
              </th>
            );
          })}
        </tr>
      </thead>
    );
  };

  function getResourceMaxUnitsForDate(resourceId: string, date: Date) {
    const entries = resourceLoadsByResource.get(resourceId) || [];
    const defaultUnits = resourceById.get(resourceId)?.maxUnits ?? HOURS_PER_DAY * 5;
    const matched = findEffectiveEntry(entries, date, entry => entry.effectiveDate);
    return typeof matched?.maxUnits === "number" ? matched.maxUnits : defaultUnits;
  }

  function getScenarioResourceMaxUnitsForDate(resourceId: string, date: Date) {
    const entries = scenarioResourceLoadsByResource.get(resourceId) || [];
    const defaultUnits = scenarioResourceById.get(resourceId)?.maxUnits ?? HOURS_PER_DAY * 5;
    const matched = findEffectiveEntry(entries, date, entry => entry.effectiveDate);
    return typeof matched?.maxUnits === "number" ? matched.maxUnits : defaultUnits;
  }

  function getResourceRateForDate(resourceId: string, date: Date) {
    const entries = resourceRatesByResource.get(resourceId) || [];
    const defaultRate = resourceById.get(resourceId)?.hourlyRate ?? 0;
    const matched = findEffectiveEntry(entries, date, entry => entry.effectiveDate);
    return typeof matched?.hourlyRate === "number" ? matched.hourlyRate : defaultRate;
  }

  function getScenarioResourceRateForDate(resourceId: string, date: Date) {
    const entries = scenarioResourceRatesByResource.get(resourceId) || [];
    const defaultRate = scenarioResourceById.get(resourceId)?.hourlyRate ?? 0;
    const matched = findEffectiveEntry(entries, date, entry => entry.effectiveDate);
    return typeof matched?.hourlyRate === "number" ? matched.hourlyRate : defaultRate;
  }

  const reportingWeekPeriods = useMemo(
    () =>
      reportingPeriods
        .filter(period => period.kind === "week")
        .slice()
        .sort((a, b) => a.order - b.order),
    [reportingPeriods]
  );

  const reportingCyclePeriods = useMemo(
    () =>
      reportingPeriods
        .filter(period => period.kind === "cycle")
        .slice()
        .sort((a, b) => a.order - b.order),
    [reportingPeriods]
  );

  const periodReportPeriods = useMemo(
    () =>
      reportingPeriods
        .filter(period => period.kind === periodReportKind)
        .slice()
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [periodReportKind, reportingPeriods]
  );

  useEffect(() => {
    if (periodReportKind === "day") {
      if (periodReportPeriodId) setPeriodReportPeriodId("");
      return;
    }
    if (periodReportPeriods.length === 0) {
      if (periodReportPeriodId) setPeriodReportPeriodId("");
      return;
    }
    const hasSelected = periodReportPeriods.some(period => period.id === periodReportPeriodId);
    if (!hasSelected) {
      setPeriodReportPeriodId(periodReportPeriods[0].id);
    }
  }, [periodReportKind, periodReportPeriodId, periodReportPeriods]);

  const selectedPeriodReportRange = useMemo<PeriodReportRange | null>(() => {
    const dayDate = /^\\d{4}-\\d{2}-\\d{2}$/.test(periodReportDay) ? parseDateKey(periodReportDay) : null;
    return resolveReportRange({
      kind: periodReportKind,
      reportingPeriods,
      periodId: periodReportKind === "day" ? undefined : periodReportPeriodId || undefined,
      dayDate,
    });
  }, [periodReportDay, periodReportKind, periodReportPeriodId, reportingPeriods]);

  const cycleOrderById = useMemo(() => {
    const map = new Map<string, number>();
    reportingPeriods
      .filter(period => period.kind === "cycle")
      .forEach(period => map.set(period.id, period.order));
    return map;
  }, [reportingPeriods]);

  const getWeekCycleLabelByDate = (date: Date) => {
    const normalized = normalizeDate(date).getTime();
    const matchedWeek = reportingWeekPeriods.find((period) => {
      if (period.kind !== "week") return false;
      const start = normalizeDate(new Date(period.startDate)).getTime();
      const end = normalizeDate(new Date(period.endDate)).getTime();
      return normalized >= start && normalized <= end;
    });
    if (!matchedWeek) return "";
    const cycleOrder = cycleOrderById.get(matchedWeek.parentId ?? "");
    if (!cycleOrder) return "";
    const weekIndex = ((matchedWeek.order - 1) % 4) + 1;
    return `${weekIndex}/${String(cycleOrder).padStart(2, "0")}`;
  };

  const calendarRows = useMemo(() => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const offset = (firstDay.getDay() - CALENDAR_WEEK_START + 7) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = offset + daysInMonth;
    const rowCount = Math.ceil(totalCells / 7);
    return Array.from({ length: rowCount }, (_, rowIndex) => {
      const rowStartDayNumber = rowIndex * 7 - offset + 1;
      const rowStartDate = new Date(year, month, rowStartDayNumber);
      const cells = Array.from({ length: 7 }, (_, cellIndex) => {
        const dayNumber = rowStartDayNumber + cellIndex;
        if (dayNumber < 1 || dayNumber > daysInMonth) return null;
        return dayNumber;
      });
      return {
        label: getWeekCycleLabelByDate(rowStartDate),
        cells,
      };
    });
  }, [calendarDate, reportingWeekPeriods, cycleOrderById]);

  const resourceActualEntries = useMemo(() => {
    const map = new Map<string, Array<{ date: Date; hours: number; cost: number }>>();
    resources.forEach(resource => map.set(resource.id, []));
    resourceActualDailyMap.forEach((daily, resourceId) => {
      const entries = map.get(resourceId) ?? [];
      Object.entries(daily).forEach(([dateKey, hours]) => {
        const date = parseDateKey(dateKey);
        const rate = getResourceRateForDate(resourceId, date);
        entries.push({ date, hours, cost: hours * rate });
      });
      map.set(resourceId, entries);
    });
    return map;
  }, [resourceActualDailyMap, resources, resourceById, resourceRatesByResource]);

  const resourcePlannedEntries = useMemo(() => {
    const map = new Map<string, Array<{ date: Date; hours: number; cost: number }>>();
    resources.forEach(resource => map.set(resource.id, []));
    resources.forEach(resource => {
      const planned = resourceLoadMap.get(resource.id) || {};
      const entries = map.get(resource.id) ?? [];
      Object.entries(planned).forEach(([dateKey, hours]) => {
        if (!hours || hours <= 0) return;
        const date = parseDateKey(dateKey);
        const rate = getResourceRateForDate(resource.id, date);
        entries.push({ date, hours, cost: hours * rate });
      });
      map.set(resource.id, entries);
    });
    return map;
  }, [resourceLoadMap, resources, getResourceRateForDate]);

  const lastActualDate = useMemo(() => {
    let lastTime: number | null = null;
    resourceActualEntries.forEach(entries => {
      entries.forEach(entry => {
        const entryTime = normalizeDate(entry.date).getTime();
        if (lastTime === null || entryTime > lastTime) {
          lastTime = entryTime;
        }
      });
    });
    return lastTime !== null ? new Date(lastTime) : null;
  }, [resourceActualEntries]);

  const isPeriodInAnalyticsRange = (period: ReportingPeriod) => {
    const start = analyticsIntervalStart ? normalizeDate(analyticsIntervalStart) : null;
    const end = analyticsIntervalEnd ? normalizeDate(analyticsIntervalEnd) : null;
    const periodStart = normalizeDate(new Date(period.startDate));
    const periodEnd = normalizeDate(new Date(period.endDate));
    if (start && periodEnd < start) return false;
    if (end && periodStart > end) return false;
    return true;
  };

  const buildPeriodMetrics = (periods: ReportingPeriod[], resourceIds: string[]) =>
    periods.filter(isPeriodInAnalyticsRange).map(period => {
      let actualHours = 0;
      let actualCost = 0;
      let planHours = 0;
      let planCost = 0;
      const planBoundary = lastActualDate ? normalizeDate(lastActualDate).getTime() : null;

      resourceIds.forEach(resourceId => {
        const actualEntries = resourceActualEntries.get(resourceId) || [];
        actualEntries.forEach(entry => {
          if (isDateInRange(entry.date, period.startDate, period.endDate)) {
            actualHours += entry.hours;
            actualCost += entry.cost;
          }
        });

        const plannedEntries = resourcePlannedEntries.get(resourceId) || [];
        plannedEntries.forEach(entry => {
          if (!isDateInRange(entry.date, period.startDate, period.endDate)) return;
          const entryTime = normalizeDate(entry.date).getTime();
          if (planBoundary !== null && entryTime <= planBoundary) return;
          planHours += entry.hours;
          planCost += entry.cost;
        });
      });

      const hours = actualHours + planHours;
      const cost = actualCost + planCost;
      const cycleOrder =
        period.kind === "week" ? cycleOrderById.get(period.parentId ?? "") ?? null : null;
      const weekIndex = period.kind === "week" ? ((period.order - 1) % 4) + 1 : null;
      const hasPlan =
        planBoundary === null
          ? true
          : normalizeDate(new Date(period.endDate)).getTime() > planBoundary;
      return {
        period,
        hours,
        cost,
        averageRate: hours > 0 ? cost / hours : 0,
        cycleWeekLabel:
          cycleOrder && weekIndex ? `${weekIndex}/${String(cycleOrder).padStart(2, "0")}` : "",
        hasPlan,
      };
    });

  const analyticsWeekTotals = useMemo(
    () => buildPeriodMetrics(reportingWeekPeriods, resources.map(resource => resource.id)),
    [reportingWeekPeriods, resources, resourceActualEntries, resourcePlannedEntries, lastActualDate]
  );

  const analyticsCycleTotals = useMemo(
    () => buildPeriodMetrics(reportingCyclePeriods, resources.map(resource => resource.id)),
    [reportingCyclePeriods, resources, resourceActualEntries, resourcePlannedEntries, lastActualDate]
  );

  const analyticsRoleResources = useMemo(
    () => resources.filter(resource => resource.roleId && analyticsRoleIds.includes(resource.roleId)),
    [analyticsRoleIds, resources]
  );

  const analyticsRoleWeekTotals = useMemo(
    () => buildPeriodMetrics(reportingWeekPeriods, analyticsRoleResources.map(resource => resource.id)),
    [
      analyticsRoleResources,
      reportingWeekPeriods,
      resourceActualEntries,
      resourcePlannedEntries,
      lastActualDate,
    ]
  );

  const analyticsRoleCycleTotals = useMemo(
    () => buildPeriodMetrics(reportingCyclePeriods, analyticsRoleResources.map(resource => resource.id)),
    [
      analyticsRoleResources,
      reportingCyclePeriods,
      resourceActualEntries,
      resourcePlannedEntries,
      lastActualDate,
    ]
  );

  const analyticsResourceWeekTotals = useMemo(
    () => buildPeriodMetrics(reportingWeekPeriods, analyticsResourceIds),
    [analyticsResourceIds, reportingWeekPeriods, resourceActualEntries, resourcePlannedEntries, lastActualDate]
  );

  const analyticsResourceCycleTotals = useMemo(
    () => buildPeriodMetrics(reportingCyclePeriods, analyticsResourceIds),
    [analyticsResourceIds, reportingCyclePeriods, resourceActualEntries, resourcePlannedEntries, lastActualDate]
  );

  const bottleneckAnalysis = useMemo(() => {
    return buildBottleneckAnalysis({
      mode: bottleneckMode,
      pastPeriodKind: bottleneckPastPeriodKind,
      selectedPastPeriodId: bottleneckPastPeriodId || null,
      reportingPeriods,
      analyticsIntervalStart,
      analyticsIntervalEnd,
      tasks,
      tasksForSchedule,
      assignments,
      resources,
      resourceCalendars,
      resourceLoads,
      projectStartDate,
      projectDeadline,
      resourceLoadMap,
      taskResourceLoadMap,
      resourceActualDailyMap,
      getTaskWorkHours,
    });
  }, [
    analyticsIntervalEnd,
    analyticsIntervalStart,
    assignments,
    bottleneckMode,
    bottleneckPastPeriodId,
    bottleneckPastPeriodKind,
    getTaskWorkHours,
    projectDeadline,
    projectStartDate,
    reportingPeriods,
    resourceActualDailyMap,
    resourceCalendars,
    resourceLoadMap,
    resourceLoads,
    resources,
    taskResourceLoadMap,
    tasks,
    tasksForSchedule,
  ]);

  const currentSnapshotForAnalytics = useMemo<ProjectSnapshot>(() => {
    return {
      tasksData,
      groups,
      roles,
      taskTypes,
      workNorms,
      epicTemplates,
      resources,
      resourceRates,
      resourceLoads,
      resourcePayments,
      serviceExpenses,
      assignments,
      resourceCalendars,
      reportingPeriods,
      projectStartDate,
      projectName,
    };
  }, [
    assignments,
    epicTemplates,
    groups,
    projectName,
    projectStartDate,
    reportingPeriods,
    resourceCalendars,
    resourceLoads,
    resourcePayments,
    resourceRates,
    resources,
    roles,
    serviceExpenses,
    taskTypes,
    tasksData,
    workNorms,
  ]);

  const reconciliationData = useMemo(() => {
    if (!selectedPlanBaseline) return null;
    if (!analyticsIntervalStart || !analyticsIntervalEnd) return null;
    return reconcilePlanVsFact({
      baseline: selectedPlanBaseline,
      current: currentSnapshotForAnalytics,
      intervalStart: analyticsIntervalStart,
      intervalEnd: analyticsIntervalEnd,
    });
  }, [
    analyticsIntervalEnd,
    analyticsIntervalStart,
    currentSnapshotForAnalytics,
    selectedPlanBaseline,
  ]);

  const planFactPeriodRows = useMemo(() => {
    if (!selectedPlanBaseline) return [];
    const periods = (reportingPeriods || [])
      .filter(p => p.kind === planFactPeriodKind)
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return buildPlanFactByPeriods({
      baseline: selectedPlanBaseline,
      current: currentSnapshotForAnalytics,
      periods,
      dimension: planFactDimension,
    });
  }, [currentSnapshotForAnalytics, planFactDimension, planFactPeriodKind, reportingPeriods, selectedPlanBaseline]);

  const planFactServicePeriodRows = useMemo(() => {
    if (!selectedPlanBaseline) return [];
    const periods = (reportingPeriods || [])
      .filter(p => p.kind === planFactPeriodKind)
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return periods.map(period => {
      const start = new Date(period.startDate);
      const end = new Date(period.endDate);
      const planned = (selectedPlanBaseline.serviceExpenses || []).reduce((sum, e) => {
        const d = e?.date ? new Date(e.date) : null;
        if (!d) return sum;
        return d.getTime() >= start.getTime() && d.getTime() <= end.getTime() ? sum + (e.amount || 0) : sum;
      }, 0);
      const actual = (currentSnapshotForAnalytics.serviceExpenses || [])
        .filter(e => (e?.kind as any) === "actual")
        .reduce((sum, e) => {
          const d = e?.date ? new Date(e.date) : null;
          if (!d) return sum;
          return d.getTime() >= start.getTime() && d.getTime() <= end.getTime() ? sum + (e.amount || 0) : sum;
        }, 0);
      return {
        periodId: period.id,
        periodLabel: period.label,
        planned,
        actual,
        delta: actual - planned,
      };
    });
  }, [currentSnapshotForAnalytics.serviceExpenses, planFactPeriodKind, reportingPeriods, selectedPlanBaseline]);

  const pastPeriodReport = useMemo(() => {
    if (!pastPeriodDataset?.analysisMarkdown) {
      return {
        loaded: false,
        error: pastPeriodDatasetError,
        rows: [],
      };
    }
    const currentSnapshot: ProjectSnapshot = {
      tasksData,
      groups,
      roles,
      taskTypes,
      workNorms,
      epicTemplates,
      resources,
      resourceRates,
      resourceLoads,
      resourcePayments,
      serviceExpenses,
      assignments,
      resourceCalendars,
      reportingPeriods,
      projectStartDate,
      projectName,
    };
    return comparePastPeriod({
      snapshot: currentSnapshot,
      reportingPeriods,
      analysisMarkdown: pastPeriodDataset.analysisMarkdown,
    });
  }, [
    assignments,
    epicTemplates,
    groups,
    pastPeriodDataset?.analysisMarkdown,
    pastPeriodDatasetError,
    projectName,
    projectStartDate,
    reportingPeriods,
    resourceCalendars,
    resourceLoads,
    resourcePayments,
    resourceRates,
    resources,
    roles,
    serviceExpenses,
    taskTypes,
    tasksData,
    workNorms,
  ]);

  const analyticsCycleColumns: TableColumn<AnalyticsMetricRow>[] = [
    {
      key: "cycle",
      label: "Цикл",
      align: "left",
      getSortValue: row => row.period.label,
      getFilterValue: row => row.period.label,
      render: row => <span className="text-brand-black">{row.period.label}</span>,
    },
    {
      key: "endDate",
      label: "Дата конца",
      align: "left",
      getSortValue: row => new Date(row.period.endDate),
      getFilterValue: row => formatShortDateWithYear(new Date(row.period.endDate)),
      render: row => formatShortDateWithYear(new Date(row.period.endDate)),
    },
    {
      key: "hours",
      label: "Часы",
      align: "right",
      getSortValue: row => row.hours,
      getFilterValue: row => formatHoursValue(row.hours),
      render: row => formatHoursValue(row.hours),
    },
    {
      key: "cost",
      label: "Сумма",
      align: "right",
      getSortValue: row => row.cost,
      getFilterValue: row => formatMoney(row.cost),
      render: row => formatMoney(row.cost),
    },
    {
      key: "averageRate",
      label: "Ср. ставка",
      align: "right",
      getSortValue: row => row.averageRate,
      getFilterValue: row => formatRate(row.averageRate),
      render: row => formatRate(row.averageRate),
    },
  ];

  const analyticsWeekColumns: TableColumn<AnalyticsMetricRow>[] = [
    {
      key: "cycleWeekLabel",
      label: "Н/ЦЦ",
      align: "left",
      getSortValue: row => row.cycleWeekLabel || "",
      getFilterValue: row => row.cycleWeekLabel || "—",
      render: row => row.cycleWeekLabel || "—",
    },
    {
      key: "week",
      label: "Неделя",
      align: "left",
      getSortValue: row => row.period.label,
      getFilterValue: row => row.period.label,
      render: row => <span className="text-brand-black">{row.period.label}</span>,
    },
    {
      key: "endDate",
      label: "Дата конца",
      align: "left",
      getSortValue: row => new Date(row.period.endDate),
      getFilterValue: row => formatShortDateWithYear(new Date(row.period.endDate)),
      render: row => formatShortDateWithYear(new Date(row.period.endDate)),
    },
    {
      key: "hours",
      label: "Часы",
      align: "right",
      getSortValue: row => row.hours,
      getFilterValue: row => formatHoursValue(row.hours),
      render: row => formatHoursValue(row.hours),
    },
    {
      key: "cost",
      label: "Сумма",
      align: "right",
      getSortValue: row => row.cost,
      getFilterValue: row => formatMoney(row.cost),
      render: row => formatMoney(row.cost),
    },
    {
      key: "averageRate",
      label: "Ср. ставка",
      align: "right",
      getSortValue: row => row.averageRate,
      getFilterValue: row => formatRate(row.averageRate),
      render: row => formatRate(row.averageRate),
    },
  ];

  const analyticsCycleRows = applyTableSortAndFilter(
    analyticsCycleTotals,
    analyticsCycleColumns,
    tableSorts.analyticsCycles,
    tableFilters.analyticsCycles
  );
  const analyticsWeekRows = applyTableSortAndFilter(
    analyticsWeekTotals,
    analyticsWeekColumns,
    tableSorts.analyticsWeeks,
    tableFilters.analyticsWeeks
  );
  const analyticsRoleCycleRows = applyTableSortAndFilter(
    analyticsRoleCycleTotals,
    analyticsCycleColumns,
    tableSorts.analyticsRoleCycles,
    tableFilters.analyticsRoleCycles
  );
  const analyticsRoleWeekRows = applyTableSortAndFilter(
    analyticsRoleWeekTotals,
    analyticsWeekColumns,
    tableSorts.analyticsRoleWeeks,
    tableFilters.analyticsRoleWeeks
  );
  const analyticsResourceCycleRows = applyTableSortAndFilter(
    analyticsResourceCycleTotals,
    analyticsCycleColumns,
    tableSorts.analyticsResourceCycles,
    tableFilters.analyticsResourceCycles
  );
  const analyticsResourceWeekRows = applyTableSortAndFilter(
    analyticsResourceWeekTotals,
    analyticsWeekColumns,
    tableSorts.analyticsResourceWeeks,
    tableFilters.analyticsResourceWeeks
  );

  const teamIntervalRange = useMemo(() => {
    const startValue = teamIntervalStart ?? projectStartDate;
    const endValue = teamIntervalEnd ?? new Date();
    const normalizedStart = normalizeDate(startValue);
    const normalizedEnd = normalizeDate(endValue);
    return normalizedStart.getTime() <= normalizedEnd.getTime()
      ? { start: normalizedStart, end: normalizedEnd }
      : { start: normalizedEnd, end: normalizedStart };
  }, [projectStartDate, teamIntervalEnd, teamIntervalStart]);

  const resourceActualMetrics = useMemo(() => {
    const metrics = new Map<
      string,
      {
        totalHours: number;
        totalCost: number;
        intervalHours: number;
        intervalCost: number;
        intervalPaid: number;
        intervalDelta: number;
      }
    >();
    const { start, end } = teamIntervalRange;

    resources.forEach(resource => {
      const daily = resourceActualDailyMap.get(resource.id) || {};
      let totalHours = 0;
      let totalCost = 0;
      let intervalHours = 0;
      let intervalCost = 0;

      Object.entries(daily).forEach(([dateKey, hours]) => {
        const date = parseDateKey(dateKey);
        const rate = getResourceRateForDate(resource.id, date);
        totalHours += hours;
        totalCost += hours * rate;
        if (isDateInRange(date, start, end)) {
          intervalHours += hours;
          intervalCost += hours * rate;
        }
      });

      const intervalPaid = resourcePayments
        .filter(payment => payment.resourceId === resource.id)
        .filter(payment => isDateInRange(payment.date, start, end))
        .reduce((sum, payment) => sum + (payment.amount || 0), 0);

      const intervalDelta = intervalCost - intervalPaid;

      metrics.set(resource.id, {
        totalHours,
        totalCost,
        intervalHours,
        intervalCost,
        intervalPaid,
        intervalDelta,
      });
    });

    return metrics;
  }, [resourceActualDailyMap, resourcePayments, resourceRatesByResource, resources, teamIntervalRange]);

  const scenarioResourceMetrics = useMemo(() => {
    const metrics = new Map<
      string,
      {
        totalHours: number;
        totalCost: number;
        intervalHours: number;
        intervalCost: number;
        intervalPaid: number;
        intervalDelta: number;
      }
    >();
    const { start, end } = teamIntervalRange;

    scenarioResourcesView.forEach(resource => {
      metrics.set(resource.id, {
        totalHours: 0,
        totalCost: 0,
        intervalHours: 0,
        intervalCost: 0,
        intervalPaid: 0,
        intervalDelta: 0,
      });
    });

    scenarioLines.forEach(line => {
      const taskType = scenarioTaskTypesView.find(tt => tt.id === line.taskTypeId) ?? null;
      const norm = taskType ? scenarioWorkNormsView.find(wn => wn.taskTypeId === taskType.id) || null : null;
      const hours = getScenarioLineTotalHours(line, norm, scenarioWorkNormsView);
      if (hours <= 0) return;
      const explicitAssigneeId = line.assignments?.[0]?.resourceId ?? null;
      const preferredRoleId = taskType?.preferredRoleIds?.[0] ?? null;
      const defaultResourceId = preferredRoleId
        ? scenarioResourcesView.find(r => r.roleId === preferredRoleId && r.isActive)?.id ?? null
        : null;
      const resolvedResourceId = explicitAssigneeId || defaultResourceId;
      if (!resolvedResourceId) return;
      const resource = scenarioResourcesView.find(r => r.id === resolvedResourceId) || null;
      if (!resource) return;
      // Ставка теперь всегда берется из каталога (resource.hourlyRate)
      const rate = resource.hourlyRate ?? 0;
      const cost = hours * rate;
      const entry = metrics.get(resource.id);
      if (!entry) return;
      entry.totalHours += hours;
      entry.totalCost += cost;
      entry.intervalHours += hours;
      entry.intervalCost += cost;
    });

    scenarioResourcePaymentsView.forEach(payment => {
      const entry = metrics.get(payment.resourceId);
      if (!entry) return;
      if (isDateInRange(payment.date, start, end)) {
        entry.intervalPaid += payment.amount || 0;
      }
    });

    metrics.forEach(entry => {
      entry.intervalDelta = entry.intervalCost - entry.intervalPaid;
    });

    return metrics;
  }, [
    scenarioLines,
    scenarioResourcePaymentsView,
    scenarioResourcesView,
    scenarioTaskTypesView,
    scenarioWorkNormsView,
    teamIntervalRange,
  ]);

  // Функция для получения даты дня на таймлайне (День 0 = projectStartDate)
  const getTimelineDate = (dayIndex: number): string => {
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayIndex);
    
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    
    return `${day}.${month}`;
  };

  // Функция для получения дня недели (двухбуквенное обозначение)
  const getDayOfWeek = (dayIndex: number): string => {
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayIndex);
    
    const days = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    return days[date.getDay()];
  };

  const isWeekendIndex = (dayIndex: number) => {
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayIndex);
    return !isWorkingDay(date);
  };

  const timelineDays = useMemo(() => {
    return Array.from({ length: totalProjectDays }, (_, index) => {
      const date = new Date(projectStartDate);
      date.setDate(date.getDate() + index);
      return {
        index,
        date,
        dateLabel: getTimelineDate(index),
        dayOfWeek: getDayOfWeek(index),
        isWeekend: !isWorkingDay(date),
        isDeadline: index === deadlineDayIndex,
        isToday: index === todayDayIndex,
      };
    });
  }, [projectStartDate, totalProjectDays, deadlineDayIndex, todayDayIndex]);

  const isTimelineDayHidden = useCallback(
    (dayIndex: number) => {
      if (dayIndex >= yesterdayDayIndex) return null;
      if (dayIndex >= lastWeekStartDayIndex && dayIndex <= dayBeforeYesterdayIndex) {
        return collapseLastWeek ? "lastWeek" : null;
      }
      return collapseOlderPeriod ? "older" : null;
    },
    [
      collapseLastWeek,
      collapseOlderPeriod,
      yesterdayDayIndex,
      lastWeekStartDayIndex,
      dayBeforeYesterdayIndex,
    ]
  );

  const { timelineColumns, dayIndexToColumnIndex } = useMemo(() => {
    const columns: Array<
      | { kind: "day"; day: typeof timelineDays[number] }
      | {
          kind: "collapsed";
          startIndex: number;
          endIndex: number;
          hiddenKind: "lastWeek" | "older";
          label: string;
          rangeLabel: string;
        }
    > = [];
    const mapping = new Array<number>(timelineDays.length).fill(0);
    let collapsed: { startIndex: number; endIndex: number; hiddenKind: "lastWeek" | "older" } | null = null;

    const pushCollapsed = () => {
      if (!collapsed) return;
      const dayCount = collapsed.endIndex - collapsed.startIndex + 1;
      const label = collapsed.hiddenKind === "lastWeek" ? `${dayCount} дн.` : "Ранее";
      const rangeStart = timelineDays[collapsed.startIndex]?.date;
      const rangeEnd = timelineDays[collapsed.endIndex]?.date;
      const rangeLabel =
        rangeStart && rangeEnd ? `${formatShortDate(rangeStart)}–${formatShortDate(rangeEnd)}` : "";
      columns.push({
        kind: "collapsed",
        startIndex: collapsed.startIndex,
        endIndex: collapsed.endIndex,
        hiddenKind: collapsed.hiddenKind,
        label,
        rangeLabel,
      });
      collapsed = null;
    };

    timelineDays.forEach((day, index) => {
      const hiddenKind = isTimelineDayHidden(index);
      if (hiddenKind) {
        if (!collapsed || collapsed.hiddenKind !== hiddenKind) {
          pushCollapsed();
          collapsed = { startIndex: index, endIndex: index, hiddenKind };
        } else {
          collapsed.endIndex = index;
        }
        mapping[index] = columns.length;
        return;
      }

      pushCollapsed();
      columns.push({ kind: "day", day });
      mapping[index] = columns.length - 1;
    });

    pushCollapsed();
    return { timelineColumns: columns, dayIndexToColumnIndex: mapping };
  }, [timelineDays, isTimelineDayHidden]);

  const totalTimelineColumns = timelineColumns.length;

  function getDateFromDayIndex(dayIndex: number) {
    const clampedIndex = Math.max(0, Math.min(dayIndex, totalProjectDays - 1));
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + clampedIndex);
    return date;
  }

  function getTimelineLeftOffset() {
    const container = ganttScrollRef.current;
    if (!container) {
      const timelineStart = ganttTimelineStartRef.current;
      return timelineStart ? timelineStart.getBoundingClientRect().left : 0;
    }
    const rect = container.getBoundingClientRect();
    return rect.left + TASK_NAME_WIDTH;
  }

  function getPointerDayIndex(clientX: number, timelineLeft: number) {
    const container = ganttScrollRef.current;
    if (!container) return 0;
    const rawX = clientX - timelineLeft + container.scrollLeft;
    const columnIndex = Math.max(
      0,
      Math.min(totalTimelineColumns - 1, Math.floor(rawX / DAY_WIDTH))
    );
    const column = timelineColumns[columnIndex];
    if (!column) return 0;
    return column.kind === "day" ? column.day.index : column.startIndex;
  }

  const updateVisibleDayRange = useCallback(() => {
    const container = ganttScrollRef.current;
    if (!container) return;
    const viewportWidth = Math.max(0, container.clientWidth - TASK_NAME_WIDTH);
    const start = Math.max(0, Math.floor(container.scrollLeft / DAY_WIDTH) - 6);
    const end = Math.min(
      Math.max(0, totalTimelineColumns - 1),
      Math.ceil((container.scrollLeft + viewportWidth) / DAY_WIDTH) + 6
    );
    setVisibleDayRange(prev =>
      prev.start === start && prev.end === end ? prev : { start, end }
    );
  }, [totalTimelineColumns]);

  useEffect(() => {
    updateVisibleDayRange();
    const container = ganttScrollRef.current;
    if (!container) return;
    const handleUpdate = () => {
      if (visibleRangeRafRef.current) return;
      visibleRangeRafRef.current = window.requestAnimationFrame(() => {
        visibleRangeRafRef.current = null;
        updateVisibleDayRange();
      });
    };
    container.addEventListener('scroll', handleUpdate);
    window.addEventListener('resize', handleUpdate);
    return () => {
      container.removeEventListener('scroll', handleUpdate);
      window.removeEventListener('resize', handleUpdate);
      if (visibleRangeRafRef.current) {
        cancelAnimationFrame(visibleRangeRafRef.current);
      }
      visibleRangeRafRef.current = null;
    };
  }, [updateVisibleDayRange]);

  const visibleTimelineColumns = useMemo(() => {
    const start = Math.max(0, visibleDayRange.start);
    const end = Math.min(Math.max(0, totalTimelineColumns - 1), visibleDayRange.end);
    if (start > end || timelineColumns.length === 0) return [];
    return timelineColumns.slice(start, end + 1);
  }, [timelineColumns, totalTimelineColumns, visibleDayRange]);

  const leftSpacerWidth = Math.max(0, visibleDayRange.start) * DAY_WIDTH;
  const rightSpacerWidth =
    Math.max(0, totalTimelineColumns - visibleDayRange.end - 1) * DAY_WIDTH;

  const resourceOverview = useMemo(() => {
    const overview = {
      totalResources: activeResources.length,
      overloadedResources: 0,
      overloadedDays: 0,
      averageLoadPercent: 0,
      perResource: [] as Array<{
        resource: Resource;
        overloadDays: number;
        workDays: number;
        averagePercent: number;
      }>,
    };
    if (activeResources.length === 0 || timelineDays.length === 0) return overview;

    let totalPercent = 0;
    let totalWorkDays = 0;

    activeResources.forEach(resource => {
      let overloadDays = 0;
      let workDays = 0;
      let percentSum = 0;

      timelineDays.forEach(day => {
        if (!isResourceAvailableOnDate(resource.id, day.date)) return;
        workDays += 1;
        const percent = getResourceLoadPercent(resource.id, day.date);
        percentSum += percent;
        if (percent > 100) overloadDays += 1;
      });

      if (overloadDays > 0) overview.overloadedResources += 1;
      overview.overloadedDays += overloadDays;
      totalPercent += percentSum;
      totalWorkDays += workDays;
      overview.perResource.push({
        resource,
        overloadDays,
        workDays,
        averagePercent: workDays > 0 ? percentSum / workDays : 0,
      });
    });

    overview.averageLoadPercent = totalWorkDays > 0 ? totalPercent / totalWorkDays : 0;
    return overview;
  }, [activeResources, timelineDays, resourceCalendars, resourceLoadMap]);

  const serviceExpensesByKind = useMemo(() => {
    const plan: ServiceExpense[] = [];
    const actual: ServiceExpense[] = [];
    serviceExpenses.forEach(expense => {
      if (expense.kind === "plan") {
        plan.push(expense);
      } else {
        actual.push(expense);
      }
    });
    const sorter = (a: ServiceExpense, b: ServiceExpense) => {
      const diff = normalizeDate(a.date).getTime() - normalizeDate(b.date).getTime();
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, "ru");
    };
    plan.sort(sorter);
    actual.sort(sorter);
    return { plan, actual };
  }, [serviceExpenses]);

  const serviceTotals = useMemo(() => {
    let plan = 0;
    let actual = 0;
    serviceExpenses.forEach(expense => {
      if (expense.kind === "plan") {
        plan += expense.amount;
      } else {
        actual += expense.amount;
      }
    });
    return { plan, actual, variance: actual - plan };
  }, [serviceExpenses]);

  const budgetRows = useMemo(() => {
    const assignmentsByTask = new Map<string, TaskAssignment[]>();
    assignments.forEach(assignment => {
      if (!assignmentsByTask.has(assignment.taskId)) {
        assignmentsByTask.set(assignment.taskId, []);
      }
      assignmentsByTask.get(assignment.taskId)!.push(assignment);
    });

    const groupOrder = new Map(groups.map(group => [group.id, group.order]));
    const rows = assignments
      .map(assignment => {
        const task = tasksById.get(assignment.taskId);
        const resource = resources.find(item => item.id === assignment.resourceId);
        if (!task || !resource || task.isParent) return null;
        const taskAssignments = assignmentsByTask.get(task.id) || [];
        const totalUnits = taskAssignments.reduce((sum, item) => sum + item.units, 0);
        const taskWorkHours = getTaskWorkHours(task);
        const taskStartDate = task.earlyStart ?? task.startDate;
        const plannedHours = totalUnits > 0 ? (taskWorkHours * assignment.units) / totalUnits : 0;
        const hourlyRate = resource.hourlyRate || 0;
        const actualHours = assignment.actualHours || 0;
        const plannedCost = plannedHours * hourlyRate;
        const actualCost = actualHours * hourlyRate;
        return {
          assignment,
          task,
          resource,
          date: new Date(taskStartDate),
          plannedHours,
          actualHours,
          plannedCost,
          actualCost,
          variance: actualCost - plannedCost,
          groupOrder: groupOrder.get(task.groupId) ?? 0,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row));

    return rows.sort((a, b) => {
      if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
      if (a.task.order !== b.task.order) return a.task.order - b.task.order;
      return a.resource.firstName.localeCompare(b.resource.firstName, "ru");
    });
  }, [assignments, resources, tasksById, groups, taskTypes, workNorms]);

  const analysisPlanDaily = useMemo(() => {
    if (!pastPeriodDataset?.analysisMarkdown) {
      return null;
    }
    return buildAnalysisPlanDailyMap({
      analysisMarkdown: pastPeriodDataset.analysisMarkdown,
      reportingPeriods,
    });
  }, [pastPeriodDataset?.analysisMarkdown, reportingPeriods]);

  const budgetSummary = useMemo(() => {
    const totalsByGroup = new Map<string, { plan: number; actual: number; planHours: number; actualHours: number }>();
    let totalPlan = 0;
    let totalActual = 0;
    let totalPlanHours = 0;
    let totalActualHours = 0;

    budgetRows.forEach(row => {
      totalPlan += row.plannedCost;
      totalActual += row.actualCost;
      totalPlanHours += row.plannedHours;
      totalActualHours += row.actualHours;
      if (!totalsByGroup.has(row.task.groupId)) {
        totalsByGroup.set(row.task.groupId, { plan: 0, actual: 0, planHours: 0, actualHours: 0 });
      }
      const groupTotal = totalsByGroup.get(row.task.groupId)!;
      groupTotal.plan += row.plannedCost;
      groupTotal.actual += row.actualCost;
      groupTotal.planHours += row.plannedHours;
      groupTotal.actualHours += row.actualHours;
    });

    totalPlan += serviceTotals.plan;
    totalActual += serviceTotals.actual;

    // План из анализа (если в проекте нет норм/оценок, план может быть 0).
    // В анализе план часто задан на уровне цикла — мы распределяем его по дням цикла для возможности
    // рассчитывать любой интервал времени, но не “угадываем” задачи/ответственных.
    const analysisPlanTotals =
      analysisPlanDaily && analysisPlanDaily.hasAnyPlan ? analysisPlanDaily.totals : { hours: 0, cost: 0 };
    if (analysisPlanTotals.hours > 0 || analysisPlanTotals.cost > 0) {
      totalPlanHours += analysisPlanTotals.hours;
      totalPlan += analysisPlanTotals.cost;
    }

    const groupRows = groups
      .slice()
      .sort((a, b) => a.order - b.order)
      .map(group => {
        const totals = totalsByGroup.get(group.id) || { plan: 0, actual: 0, planHours: 0, actualHours: 0 };
        return {
          group,
          plan: totals.plan,
          actual: totals.actual,
          planHours: totals.planHours,
          actualHours: totals.actualHours,
          variance: totals.actual - totals.plan,
        };
      })
      .filter(row => row.plan > 0 || row.actual > 0);

    // Если план взят из анализа — показываем отдельной строкой, чтобы не “размазывать” по группам без исходных данных.
    if (analysisPlanTotals.hours > 0 || analysisPlanTotals.cost > 0) {
      const maxOrder = groups.reduce((max, group) => Math.max(max, group.order), 0);
      groupRows.push({
        group: {
          id: "group-analysis-plan",
          name: "План (из анализа)",
          color: "#111827",
          isCollapsed: false,
          order: maxOrder + 1,
        },
        plan: analysisPlanTotals.cost,
        actual: 0,
        planHours: analysisPlanTotals.hours,
        actualHours: 0,
        variance: -analysisPlanTotals.cost,
      });
    }

    if (serviceTotals.plan > 0 || serviceTotals.actual > 0) {
      const maxOrder = groups.reduce((max, group) => Math.max(max, group.order), 0);
      groupRows.push({
        group: {
          id: "group-services-summary",
          name: "Services",
          color: "#111827",
          isCollapsed: false,
          order: maxOrder + 1,
        },
        plan: serviceTotals.plan,
        actual: serviceTotals.actual,
        planHours: 0,
        actualHours: 0,
        variance: serviceTotals.actual - serviceTotals.plan,
      });
    }

    return {
      totalPlan,
      totalActual,
      totalPlanHours,
      totalActualHours,
      totalVariance: totalActual - totalPlan,
      groupRows,
      analysisPlanNote: analysisPlanDaily?.note ?? "",
    };
  }, [analysisPlanDaily, budgetRows, groups, serviceTotals]);

  const budgetDetailColumns: TableColumn<BudgetDetailRow>[] = [
    {
      key: "date",
      label: "Дата",
      align: "left",
      getSortValue: row => row.date,
      getFilterValue: row => formatShortDateWithYear(row.date),
      render: row => formatShortDateWithYear(row.date),
    },
    {
      key: "task",
      label: "Задача",
      align: "left",
      getSortValue: row => row.task.name,
      getFilterValue: row => row.task.name,
      render: row => row.task.name,
    },
    {
      key: "resource",
      label: "Сотрудник",
      align: "left",
      getSortValue: row => getResourceDisplayName(row.resource),
      getFilterValue: row => getResourceDisplayName(row.resource),
      render: row => getResourceDisplayName(row.resource),
    },
    {
      key: "units",
      label: "%",
      align: "center",
      getSortValue: row => row.assignment.units,
      getFilterValue: row => `${row.assignment.units}%`,
      render: row => `${row.assignment.units}%`,
    },
    {
      key: "plannedHours",
      label: "План, ч",
      align: "right",
      getSortValue: row => row.plannedHours,
      getFilterValue: row => formatHoursValue(row.plannedHours),
      render: row => formatHoursValue(row.plannedHours),
    },
    {
      key: "actualHours",
      label: "Факт, ч",
      align: "right",
      getSortValue: row => row.actualHours,
      getFilterValue: row => formatHoursValue(row.actualHours),
      render: row => (
        <input
          type="number"
          min="0"
          step="0.5"
          value={row.actualHours}
          onChange={(event) =>
            updateAssignmentActualHours(
              row.assignment.taskId,
              row.assignment.resourceId,
              parseFloat(event.target.value) || 0
            )
          }
          className="w-20 text-xs border border-brand-gray rounded px-2 py-1 text-right"
        />
      ),
    },
    {
      key: "plannedCost",
      label: "План, $",
      align: "right",
      getSortValue: row => row.plannedCost,
      getFilterValue: row => formatMoney(row.plannedCost),
      render: row => formatMoney(row.plannedCost),
    },
    {
      key: "actualCost",
      label: "Факт, $",
      align: "right",
      getSortValue: row => row.actualCost,
      getFilterValue: row => formatMoney(row.actualCost),
      render: row => formatMoney(row.actualCost),
    },
    {
      key: "variance",
      label: "Δ",
      align: "right",
      getSortValue: row => row.variance,
      getFilterValue: row => formatMoney(row.variance),
      render: row => (
        <span
          className={
            row.variance > 0
              ? "text-red-600"
              : row.variance < 0
              ? "text-green-600"
              : "text-brand-black/70"
          }
        >
          {formatMoney(row.variance)}
        </span>
      ),
    },
  ];

  const budgetDetailRows = applyTableSortAndFilter(
    budgetRows,
    budgetDetailColumns,
    tableSorts.budgetAssignments,
    tableFilters.budgetAssignments
  );

  const budgetDetailGroups = useMemo(() => {
    if (budgetDetailRows.length === 0) return [];
    const sortState = tableSorts.budgetAssignments;
    if (!sortState || sortState.key !== "date") {
      return [{ key: "all", label: null, rows: budgetDetailRows }];
    }

    const groups: Array<{ key: string; label: string; rows: BudgetDetailRow[] }> = [];
    let currentKey = "";

    budgetDetailRows.forEach(row => {
      const nextKey = formatDateKey(row.date);
      if (nextKey !== currentKey) {
        groups.push({
          key: nextKey,
          label: formatShortDateWithYear(row.date),
          rows: [],
        });
        currentKey = nextKey;
      }
      groups[groups.length - 1].rows.push(row);
    });

    return groups;
  }, [budgetDetailRows, tableSorts.budgetAssignments]);

  // Компонент линии вставки задачи
  const InsertTaskLine = ({ 
    afterTaskId, 
    groupId, 
    parentId, 
    level,
    isFirst = false,
    source = 'unknown',
  }: { 
    afterTaskId: string | null; 
    groupId: string; 
    parentId: string | null;
    level: number;
    isFirst?: boolean;
    source?: string;
  }) => {
    const lineId = `insert-${afterTaskId || 'start'}-${groupId}-${parentId || 'root'}`;
    const handleInsertClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (event.altKey) {
        const pos = getPopupPosition(event.currentTarget as HTMLElement, 6) ?? null;
        if (!pos) return;
        const defaultTemplateId = epicTemplates[0]?.id ?? "";
        setEpicInsertPrompt({
          position: pos,
          groupId,
          afterTaskId,
          templateId: defaultTemplateId,
          lessonNumberDraft: "",
          error: null,
        });
        return;
      }
      insertTaskAt(afterTaskId, groupId, parentId, level, false);
    };

    return (
      <div
        className="absolute left-0 right-0 -top-2 h-4 pointer-events-none group/insert"
        style={{ zIndex: GANTT_LAYER_INSERT_OVERLAY }}
        data-source={source}
      >
        <div
          className="absolute top-0 bottom-0 right-0 pointer-events-auto"
          style={{ left: `${TASK_NAME_WIDTH}px` }}
          data-line-id={lineId}
          data-gantt-insert-line="true"
        >
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-brand-yellow opacity-0 group-hover/insert:opacity-100 transition-opacity" />
        </div>

        <div
          className="sticky top-0 h-full w-0 pointer-events-none"
          style={{ left: `${TASK_NAME_WIDTH - 10}px` }}
        >
          <button
            type="button"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center bg-brand-yellow text-brand-black opacity-0 group-hover/insert:opacity-100 transition-all hover:bg-brand-black hover:text-brand-yellow pointer-events-auto"
            style={{ zIndex: GANTT_LAYER_LEFT_STICKY_ACTIVE }}
            title={isFirst ? "Добавить задачу (Alt — эпик)" : "Вставить (Alt — эпик)"}
            data-gantt-insert-plus="true"
            data-line-id={lineId}
            onClick={handleInsertClick}
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  // Рекурсивная функция для рендеринга задачи и её подзадач
  const renderTask = (task: Task, insertAfterTaskId: string | null): React.ReactNode => {
    const isEditingDuration = editingId === task.id;
    const isEditingName = editingNameId === task.id;

    // Найти подзадачи, отсортированные по order
    const children = visibleTasks.filter(t => t.parentId === task.id).sort((a, b) => a.order - b.order);
    const hasVisibleChildren = !task.isCollapsed && children.length > 0;

    // Определяем тип задачи для визуальных стилей
    const isEpic = task.isParent && task.level === 0;
    const isSubtask = task.level > 0;
    const isDone = task.status === "done";
    const isInProgress = task.status === "in-progress";
    
    // Высота бара в зависимости от типа задачи
    const taskBarHeight = isEpic ? 30 : isSubtask ? 22 : BAR_HEIGHT;
    
    // Получаем цвет группы для эпиков
    const groupColor = groups.find(g => g.id === task.groupId)?.color || '#FFD200';
    const epicResources = isEpic ? epicResourcesMap.get(task.id) || [] : [];

    const taskType = getTaskTypeById(task.taskTypeId ?? null);
    const taskNorm = getWorkNormForTaskType(task.taskTypeId ?? null);
    const taskWorkHours = getTaskWorkHours(task);
    const taskAssignments = getTaskAssignments(task.id);
    const assignedResources = taskAssignments
      .map(assignment => resources.find(resource => resource.id === assignment.resourceId))
      .filter((resource): resource is Resource => Boolean(resource));
    const inactiveAssignedResources = assignedResources.filter(resource => resource.isActive === false);
    const preferredRoleIds = new Set(taskType?.preferredRoleIds || []);
    const preferredResources = activeResources
      .filter(resource => resource.roleId && preferredRoleIds.has(resource.roleId))
      .sort((a, b) => a.firstName.localeCompare(b.firstName, 'ru'));
    const otherResources = activeResources
      .filter(resource => !resource.roleId || !preferredRoleIds.has(resource.roleId))
      .sort((a, b) => a.firstName.localeCompare(b.firstName, 'ru'));
    const hasAssignments = taskAssignments.length > 0;
    const isAutoDuration = !task.isParent && taskWorkHours > 0 && hasAssignments;
    const manualStartValue =
      task.constraintType === 'MSO' && task.constraintDate
        ? formatDateInput(new Date(task.constraintDate))
        : "";
    const manualStartDate =
      task.constraintType === "MSO" && task.constraintDate
        ? new Date(task.constraintDate)
        : null;
    // Объединяем базовые violations и перегрузку ресурса
    const baseViolations = violationsByTaskId.get(task.id) || [];
    const overloadViolation = resourceOverloadByTaskId.get(task.id);
    const taskViolations: TaskViolation[] = overloadViolation 
      ? [...baseViolations, overloadViolation] 
      : baseViolations;
    const hasViolations = taskViolations.length > 0;
    const hasBlockingViolations = taskViolations.some(
      v => v.kind === "dependency" || v.kind === "constraint" || v.kind === "calendar"
    );
    const hasOverloadViolation = taskViolations.some(v => v.kind === "resource_overload");
    const hasCriticalViolations = hasBlockingViolations || hasOverloadViolation;
    const violationsTitle = hasBlockingViolations ? "Критические нарушения" : "Перегрузка ресурсов";
    const violationsIcon = "?";
    const depMenuPosition = dependencyDropdownOpen === task.id
      ? getPopupPosition(dependencyTriggerRefs.current.get(task.id) ?? null, 6)
      : null;
    const constraintMenuPosition = constraintDropdownOpen === task.id
      ? getPopupPosition(constraintTriggerRefs.current.get(task.id) ?? null, 6)
      : null;
    const assigneeMenuPosition = assigneeDropdownOpen === task.id
      ? getPopupPosition(assigneeTriggerRefs.current.get(task.id) ?? null, 6)
      : null;
    const violationsMenuPosition = violationsPopupOpenId === task.id
      ? getPopupPosition(violationsTriggerRefs.current.get(task.id) ?? null, 6)
      : null;
    const taskDateMenuPosition = taskDatePickerOpenId === task.id
      ? getPopupPosition(taskDateTriggerRefs.current.get(task.id) ?? null, 8)
      : null;

    const previewSegmentsState = segmentDragPreview?.taskId === task.id ? segmentDragPreview : null;
    const baseSegments = getTaskSegments(task);
    const activeSegments = previewSegmentsState?.segments ?? baseSegments;
    const previewSchedule = previewSegmentsState
      ? buildTaskScheduleFromSegments(previewSegmentsState.segments, task.manualWorkingDates)
      : null;
    const manualWorkingDatesForRender =
      previewSchedule?.manualWorkingDates ?? task.manualWorkingDates ?? [];
    const taskWorkingDates = previewSchedule
      ? getTaskWorkingDates({
          ...task,
          startDate: previewSchedule.startDate,
          duration: previewSchedule.duration,
          breakDates: previewSchedule.breakDates,
          manualWorkingDates: previewSchedule.manualWorkingDates,
        })
      : getTaskWorkingDates(task);
    const taskSegments = getTaskRenderSegments(task, activeSegments, manualWorkingDatesForRender);
    const taskRangeLabel =
      taskWorkingDates.length > 0
        ? `${formatShortDate(taskWorkingDates[0])}–${formatShortDate(taskWorkingDates[taskWorkingDates.length - 1])}`
        : "—";
    const previewForTask = ganttPreview?.taskId === task.id ? ganttPreview : null;
    const previewTask = previewForTask
      ? {
          ...task,
          startDate: previewForTask.startDate,
          duration: previewForTask.duration,
          breakDates: previewForTask.breakDates,
          manualWorkingDates: previewForTask.manualWorkingDates,
        }
      : null;
    const previewPosition = previewTask ? getTaskPosition(previewTask) : null;
    const totalSegmentDays = taskSegments.reduce((sum, segment) => sum + segment.days, 0);
    let remainingFillDays = Math.round(totalSegmentDays * ((task.progress || 0) / 100));

    return (
      <React.Fragment key={task.id}>
        <div
          className={`relative flex border-b border-brand-gray/70 hover:bg-surface-muted transition-colors group-task ${
            isEpic ? 'bg-surface-soft' : ''
          } ${hasCriticalViolations ? 'bg-red-50 ring-2 ring-red-500/70 ring-inset' : ''} ${
            draggedTask?.id === task.id ? 'opacity-50' : ''
          } ${
            dropTarget?.taskId === task.id 
              ? dropTarget.position === 'before' 
                ? 'border-t-2 border-t-brand-yellow' 
                : dropTarget.position === 'after'
                ? 'border-b-2 border-b-brand-yellow'
                : 'ring-2 ring-brand-yellow/60 ring-inset'
              : ''
          } ${isDone ? 'bg-neutral-700/50' : ''}`}
          style={{ height: `${ROW_HEIGHT}px` }}
          onDragOver={(e) => handleDragOver(e, task)}
          onDrop={(e) => handleDrop(e, task)}
          onDragLeave={() => setDropTarget(null)}
        >
          <InsertTaskLine
            afterTaskId={insertAfterTaskId}
            groupId={task.groupId}
            parentId={task.parentId}
            level={task.level}
            isFirst={insertAfterTaskId === null}
            source="task-top"
          />
          {/* Task Name Part - Sticky Left */}
          <div
            className={`relative flex flex-col h-full gap-1.5 px-1.5 py-1.5 border-r border-brand-gray border-b border-brand-gray/70 sticky left-0 group overflow-visible ${
              isDone ? 'bg-neutral-700/50' : isEpic ? 'bg-surface-soft' : 'bg-white'
            }`}
            style={{ 
              width: `${TASK_NAME_WIDTH}px`, 
              minWidth: `${TASK_NAME_WIDTH}px`,
              height: `${ROW_HEIGHT}px`,
              zIndex:
                dependencyDropdownOpen === task.id ||
                constraintDropdownOpen === task.id ||
                assigneeDropdownOpen === task.id
                  ? GANTT_LAYER_LEFT_STICKY_ACTIVE
                  : GANTT_LAYER_LEFT_STICKY,
              paddingLeft: "6px",
              borderLeft: isEpic ? `4px solid ${groupColor}` : 'none',
            }}
          >
            {/* Top Row: Task Name with Status and Toggle */}
            <div className="flex items-center gap-1.5 min-w-0 w-full">
              {/* Drag Handle */}
              <div 
                className="flex-shrink-0 cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-50 hover:!opacity-100 transition-opacity"
                title="Перетащить задачу"
                draggable
                onDragStart={(e) => handleDragStart(e, task)}
                onDragEnd={handleDragEnd}
              >
                <GripVertical className="w-3 h-3 text-brand-black/40" />
              </div>
              
              {/* Toggle для родительской задачи */}
              {task.isParent && (
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTaskCollapse(task.id);
                  }}
                  className="flex-shrink-0 hover:bg-brand-yellow/20 p-0.5 rounded transition-colors"
                >
                  {task.isCollapsed ? (
                    <ChevronRight className={`${isEpic ? 'w-4 h-4' : 'w-3 h-3'} text-brand-black/60`} />
                  ) : (
                    <ChevronDown className={`${isEpic ? 'w-4 h-4' : 'w-3 h-3'} text-brand-black/60`} />
                  )}
                </button>
              )}
              
              {/* Иконка папки для эпиков */}
              {isEpic && (
                <FolderOpen className="w-4 h-4 text-brand-black/50 flex-shrink-0" />
              )}
              
              {/* Индикатор подзадачи */}
              {isSubtask && (
                <span className="text-brand-black/30 text-xs flex-shrink-0">└</span>
              )}
              
              <button
                type="button"
                onMouseDown={stopMouseDown}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleTaskStatus(task);
                }}
                disabled={task.isParent}
                title={
                  task.isParent
                    ? "Статус родителя рассчитывается по подзадачам"
                    : isDone
                    ? "Переоткрыть задачу"
                    : "Отметить выполненной"
                }
                className={`flex-shrink-0 rounded-full border border-brand-yellow flex items-center justify-center ${
                  isEpic ? "w-5 h-5 text-[11px]" : "w-4 h-4 text-[10px]"
                } ${
                  isDone
                    ? "bg-brand-yellow text-brand-black"
                    : isInProgress
                    ? "bg-brand-yellow/40 text-brand-black"
                    : "bg-transparent text-brand-yellow"
                } ${task.isParent ? "opacity-50 cursor-default" : "hover:shadow-sm"}`}
              >
                {isDone ? "✓" : isInProgress ? "●" : ""}
              </button>

              {hasViolations && (
                <button
                  ref={(el) => {
                    violationsTriggerRefs.current.set(task.id, el);
                  }}
                  onMouseDown={stopMouseDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    setViolationsPopupOpenId(violationsPopupOpenId === task.id ? null : task.id);
                  }}
                  className="ml-1 flex-shrink-0 w-4 h-4 rounded-full text-white text-[10px] font-bold flex items-center justify-center bg-red-500 hover:bg-red-600"
                  title={violationsTitle}
                >
                  {violationsIcon}
                </button>
              )}
              {hasViolations && violationsPopupOpenId === task.id && violationsMenuPosition && createPortal(
                <div
                  ref={violationsPopupRef}
                  onMouseDown={stopMouseDown}
                  className="absolute z-[1200] pointer-events-auto min-w-[260px] max-w-[320px] bg-white rounded-md shadow-md text-[10px] border border-red-400"
                  style={{ top: violationsMenuPosition.top, left: violationsMenuPosition.left }}
                >
                  <div className="px-2 py-1 text-[10px] font-semibold border-b bg-red-50 text-red-600 border-red-200">
                    {violationsTitle}
                  </div>
                  <div className="px-2 py-2 flex flex-col gap-1">
                    {taskViolations.map((violation, index) => (
                      <div key={`${task.id}-violation-${index}`} className="text-[10px] text-brand-black/80">
                        {formatViolationText(violation)}
                      </div>
                    ))}
                  </div>
                </div>,
                document.body
              )}

              {/* Task Name - Editable */}
              {isEditingName ? (
                <input
                  data-gantt-task-name-editor="true"
                  type="text"
                  value={task.name}
                  onChange={(e) => {
                    const newName = e.target.value;
                    setTasksData(prevTasks =>
                      prevTasks.map(t =>
                        t.id === task.id ? { ...t, name: newName } : t
                      )
                    );
                  }}
                  onBlur={() => {
                    updateTaskName(task.id, task.name);
                    setEditingNameId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      updateTaskName(task.id, task.name);
                      setEditingNameId(null);
                    }
                  }}
                  autoFocus
                  className={`flex-1 min-w-0 text-brand-black bg-transparent border-b border-brand-yellow focus:outline-none ${
                    isEpic ? 'text-base font-bold' : isSubtask ? 'text-xs font-medium' : 'text-sm font-medium'
                  }`}
                />
              ) : (
                <button
                  data-gantt-task-name-trigger="true"
                  onClick={() => setEditingNameId(task.id)}
                  className={`flex-1 min-w-0 text-brand-black truncate text-left hover:text-brand-yellow transition-colors ${
                    isEpic ? 'text-base font-bold' : isSubtask ? 'text-xs font-medium text-brand-black/80' : 'text-sm font-medium'
                  } ${isDone ? 'line-through text-brand-black/40' : ''}`}
                >
                  {task.name}
                </button>
              )}
              <div className="ml-auto flex items-center gap-1">
                {isEpic && epicResources.length > 0 && renderResourceBadges(epicResources)}
                {!task.isParent && (
                  <>
                    <input
                      type="date"
                      value={formatDateInput(task.startDate)}
                      onChange={(event) => updateTaskStartDateInline(task, event.target.value)}
                      onMouseDown={stopMouseDown}
                      onClick={(event) => event.stopPropagation()}
                      data-testid="gantt-task-start-date-input"
                      data-task-id={task.id}
                      aria-label={`Дата старта задачи «${task.name}»`}
                      className="h-5 w-[104px] flex-shrink-0 rounded-md border border-brand-gray px-1 text-[9px] text-brand-black/80 focus:outline-none focus:border-brand-yellow"
                    />
                    <button
                      type="button"
                      onMouseDown={stopMouseDown}
                      onClick={(event) => {
                        event.stopPropagation();
                        jumpToTaskStartDate(task);
                      }}
                      data-testid="gantt-task-jump-button"
                      data-task-id={task.id}
                      aria-label={`Перейти к старту задачи «${task.name}» на таймлайне`}
                      title="Перейти к дате старта на таймлайне"
                      className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border border-brand-gray bg-white text-brand-black/60 hover:bg-surface-muted hover:text-brand-black transition-colors"
                    >
                      <span aria-hidden="true" className="text-[10px] leading-none">↦</span>
                    </button>
                  </>
                )}
                <button
                  onClick={() => setTaskToDelete(task)}
                  className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:bg-red-100 rounded"
                  title="Удалить задачу"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                </button>
              </div>
            </div>

            {!task.isParent && (
              <div className="flex flex-col gap-1.5 text-[9px] text-brand-black/70 w-full">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-1.5 w-full">
                <select
                  value={task.taskTypeId || ""}
                  onChange={(e) => updateTaskType(task.id, e.target.value || null)}
                    className="h-5 w-full min-w-[120px] text-[9px] px-1.5 border border-brand-gray rounded-md bg-white text-brand-black/70 focus:outline-none focus:border-brand-yellow"
                >
                  <option value="">Тип</option>
                  {taskTypes
                    .slice()
                      .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                      .map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                </select>

                {taskNorm ? (
                    <div className="flex items-center gap-1">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={formatDecimalInput(task.workUnits ?? null, 1)}
                      onChange={(e) => {
                        const parsed = parseLocaleNumber(e.target.value);
                        if (parsed === null) return;
                        updateTaskWorkUnits(task.id, parsed);
                      }}
                        className="h-5 w-10 text-[9px] text-brand-black text-center border border-brand-gray rounded-md px-1 focus:outline-none focus:border-brand-yellow"
                    />
                      <span className="text-[8px] text-brand-black/50">{taskNorm.unitName || "ед"}</span>
                    </div>
                ) : (
                    <div className="flex items-center gap-1">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={formatDecimalInput(task.work ?? null, 1)}
                      onChange={(e) => {
                        const parsed = parseLocaleNumber(e.target.value);
                        if (parsed === null) return;
                        updateTaskWorkHours(task.id, parsed);
                      }}
                        className="h-5 w-10 text-[9px] text-brand-black text-center border border-brand-gray rounded-md px-1 focus:outline-none focus:border-brand-yellow"
                    />
                      <span className="text-[8px] text-brand-black/50">ч</span>
                    </div>
                )}

                  <span className="inline-flex items-center h-5 px-1.5 rounded-md bg-surface-muted text-[8px] text-brand-black/60">
                  {taskWorkHours > 0 ? `${taskWorkHours.toFixed(1)}ч` : "0ч"}
                </span>

                  <div className="relative">
                    <button
                      ref={(el) => {
                        assigneeTriggerRefs.current.set(task.id, el);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDragStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAssigneeDropdownOpen(assigneeDropdownOpen === task.id ? null : task.id);
                      }}
                      className="flex items-center gap-1 h-5 px-1.5 rounded-md border border-brand-gray bg-white text-[9px] text-brand-black/70 hover:bg-surface-muted transition-colors"
                    >
                      {assignedResources.length > 0 ? (
                        <>
                          <div
                            className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] text-brand-black"
                            style={{ backgroundColor: assignedResources[0].color }}
                          >
                            {assignedResources[0].firstName.charAt(0)}
                          </div>
                          <span className="truncate max-w-[80px]">
                            {getResourceDisplayName(assignedResources[0])}
                          </span>
                          {assignedResources.length > 1 && (
                            <span className="text-[8px] text-brand-black/40">
                              +{assignedResources.length - 1}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[9px] text-brand-black/40">Назначить</span>
                      )}
                    </button>

                    {assigneeDropdownOpen === task.id && assigneeMenuPosition && createPortal(
                      <div
                        ref={assigneeDropdownRef}
                        onMouseDown={stopMouseDown}
                        className="absolute z-[1000] min-w-[220px] max-h-[240px] overflow-y-auto bg-white border border-brand-gray rounded-md shadow-md text-[10px]"
                        style={{ top: assigneeMenuPosition.top, left: assigneeMenuPosition.left }}
                      >
                        {preferredResources.length > 0 && (
                          <>
                            <div className="px-2 py-1 bg-brand-gray text-[10px] font-semibold text-brand-black border-b border-brand-gray">
                              Рекомендуемые
                            </div>
                            {preferredResources.map((resource) => {
                              const assignment = taskAssignments.find((item) => item.resourceId === resource.id);
                              const isSelected = Boolean(assignment);
                              return (
                                <div
                                  key={resource.id}
                                  className={`flex items-center gap-2 px-2 py-1 hover:bg-brand-gray ${
                                    isSelected ? "bg-brand-yellow/10" : ""
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleAssignment(task.id, resource.id)}
                                    onMouseDown={stopMouseDown}
                                    className="cursor-pointer w-3 h-3"
                                  />
                                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: resource.color }} />
                                  <span className="text-[10px] text-brand-black truncate flex-1">
                                    {getResourceDisplayName(resource)}
                                  </span>
                                  <span className="text-[10px] text-brand-black/40">{getRoleName(resource.roleId)}</span>
                                  {isSelected && (
                                    <input
                                      type="number"
                                      min="10"
                                      max="200"
                                      value={assignment?.units || 100}
                                      onChange={(e) =>
                                        updateAssignmentUnits(task.id, resource.id, parseInt(e.target.value) || 100)
                                      }
                                      onMouseDown={stopMouseDown}
                                      className="w-10 h-4 text-[10px] text-brand-black text-center border border-brand-gray rounded px-0.5"
                                      title="Загрузка (%)"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </>
                        )}

                        {otherResources.length > 0 && (
                          <>
                            <div className="px-2 py-1 bg-brand-gray text-[10px] font-semibold text-brand-black border-b border-brand-gray">
                              Остальные
                            </div>
                            {otherResources.map((resource) => {
                              const assignment = taskAssignments.find((item) => item.resourceId === resource.id);
                              const isSelected = Boolean(assignment);
                              return (
                                <div
                                  key={resource.id}
                                  className={`flex items-center gap-2 px-2 py-1 hover:bg-brand-gray ${
                                    isSelected ? "bg-brand-yellow/10" : ""
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleAssignment(task.id, resource.id)}
                                    onMouseDown={stopMouseDown}
                                    className="cursor-pointer w-3 h-3"
                                  />
                                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: resource.color }} />
                                  <span className="text-[10px] text-brand-black truncate flex-1">
                                    {getResourceDisplayName(resource)}
                                  </span>
                                  <span className="text-[10px] text-brand-black/40">{getRoleName(resource.roleId)}</span>
                                  {isSelected && (
                                    <input
                                      type="number"
                                      min="10"
                                      max="200"
                                      value={assignment?.units || 100}
                                      onChange={(e) =>
                                        updateAssignmentUnits(task.id, resource.id, parseInt(e.target.value) || 100)
                                      }
                                      onMouseDown={stopMouseDown}
                                      className="w-10 h-4 text-[10px] text-brand-black text-center border border-brand-gray rounded px-0.5"
                                      title="Загрузка (%)"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </>
                        )}

                        {inactiveAssignedResources.length > 0 && (
                          <>
                            <div className="px-2 py-1 bg-brand-gray text-[10px] font-semibold text-brand-black border-b border-brand-gray">
                              Неактивные (назначены)
                            </div>
                            {inactiveAssignedResources.map((resource) => {
                              const assignment = taskAssignments.find((item) => item.resourceId === resource.id);
                              return (
                                <div
                                  key={resource.id}
                                  className="flex items-center gap-2 px-2 py-1 bg-surface-muted/60"
                                >
                                  <input
                                    type="checkbox"
                                    checked
                                    disabled
                                    onMouseDown={stopMouseDown}
                                    className="cursor-not-allowed w-3 h-3"
                                    title="Нельзя снять назначение у неактивного сотрудника"
                                  />
                                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: resource.color }} />
                                  <span className="text-[10px] text-brand-black truncate flex-1">
                                    {getResourceDisplayName(resource)}
                                  </span>
                                  <span className="text-[10px] text-brand-black/40">{getRoleName(resource.roleId)}</span>
                                  <span className="text-[9px] text-brand-black/40">неактивен</span>
                                  {assignment && (
                                    <input
                                      type="number"
                                      min="10"
                                      max="200"
                                      value={assignment.units || 100}
                                      onChange={(e) =>
                                        updateAssignmentUnits(task.id, resource.id, parseInt(e.target.value) || 100)
                                      }
                                      onMouseDown={stopMouseDown}
                                      className="w-10 h-4 text-[10px] text-brand-black text-center border border-brand-gray rounded px-0.5"
                                      title="Загрузка (%)"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </>
                        )}

                        {activeResources.length === 0 && inactiveAssignedResources.length === 0 && (
                          <div className="px-2 py-2 text-[10px] text-brand-black/50">
                            Сначала добавьте сотрудников в «Crew»
                          </div>
                        )}
                      </div>,
                      document.body
                    )}
                  </div>

                </div>

                <div className="grid grid-cols-[120px_16px_minmax(80px,1fr)_75px_55px] items-center gap-1.5 w-full">
                  <div className="flex items-center gap-1 h-5 px-1 rounded-md border border-brand-gray bg-white flex-shrink-0">
                    <button
                      onClick={() => adjustTaskDurationByDelta(task, -1, isAutoDuration)}
                      onMouseDown={stopMouseDown}
                      disabled={task.duration <= 1}
                      className="w-4 h-4 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-black hover:text-brand-yellow transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Уменьшить длительность"
                    >
                      <Minus className="w-2 h-2" />
                    </button>
                    {isAutoDuration ? (
                      <button
                        type="button"
                        ref={(el) => {
                          taskDateTriggerRefs.current.set(task.id, el);
                        }}
                        onMouseDown={stopMouseDown}
                        onClick={(e) => toggleTaskDatePicker(task, e)}
                        className="text-[8px] text-brand-black/60 px-1 hover:text-brand-black"
                        title={manualStartValue || "Выбрать дату старта"}
                      >
                        Авто: {task.duration}д
                      </button>
                    ) : isEditingDuration ? (
                      <input
                        type="number"
                        min="1"
                        value={task.duration}
                        onChange={(e) => {
                          const value = parseInt(e.target.value) || 1;
                          updateDuration(task.id, value);
                        }}
                        onBlur={() => setEditingId(null)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            setEditingId(null);
                          }
                        }}
                        onMouseDown={stopMouseDown}
                        autoFocus
                        className="h-4 w-8 text-[9px] text-brand-black text-center border border-brand-yellow rounded px-1 focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        ref={(el) => {
                          taskDateTriggerRefs.current.set(task.id, el);
                        }}
                        onMouseDown={stopMouseDown}
                        onClick={(e) => toggleTaskDatePicker(task, e)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingId(task.id);
                        }}
                        className="text-[9px] text-brand-black/70 font-medium px-1 hover:text-brand-black hover:underline cursor-pointer"
                        title={manualStartValue || "Клик — выбрать дату, двойной клик — редактировать"}
                      >
                        {task.duration}д
                      </button>
                    )}
                    <button
                      onClick={() => adjustTaskDurationByDelta(task, 1, isAutoDuration)}
                      onMouseDown={stopMouseDown}
                      className="w-4 h-4 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-black hover:text-brand-yellow transition-colors"
                      title="Увеличить длительность"
                    >
                      <Plus className="w-2 h-2" />
                    </button>
                  </div>
                  {/* Reset button placeholder - always occupies grid column */}
                  <div className="flex items-center justify-center w-4 flex-shrink-0">
                    {manualStartValue && (
                      <button
                        onClick={() => updateConstraint(task.id, "ASAP", null)}
                        onMouseDown={stopMouseDown}
                        className="text-[9px] text-brand-black/40 hover:text-brand-black"
                        title="Сбросить старт"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {taskDatePickerOpenId === task.id && taskDateMenuPosition && createPortal(
                    <div
                      ref={taskDatePickerRef}
                      onMouseDown={stopMouseDown}
                      className="absolute z-[1000] w-64 bg-white border border-brand-gray rounded-md shadow-md p-3 text-[10px]"
                      style={{ top: taskDateMenuPosition.top, left: taskDateMenuPosition.left }}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <button
                          onClick={prevMonth}
                          onMouseDown={stopMouseDown}
                          className="p-1 hover:bg-brand-gray rounded transition-colors"
                        >
                          <ChevronLeft className="w-4 h-4 text-brand-black" />
                        </button>
                        <span className="text-xs font-semibold text-brand-black">
                          {calendarDate.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}
                        </span>
                        <button
                          onClick={nextMonth}
                          onMouseDown={stopMouseDown}
                          className="p-1 hover:bg-brand-gray rounded transition-colors"
                        >
                          <ChevronRight className="w-4 h-4 text-brand-black" />
                        </button>
                      </div>

                      <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-2">
                        <div className="text-[9px] font-medium text-brand-black/50 text-center py-1">
                          Н/ЦЦ
                        </div>
                        {CALENDAR_WEEK_DAYS.map((day) => (
                          <div
                            key={day}
                            className="text-[10px] font-medium text-brand-black/60 text-center py-1"
                          >
                            {day}
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1">
                        {calendarRows.map((row, rowIndex) => (
                          <React.Fragment key={`row-${rowIndex}`}>
                            <div className="text-[9px] text-brand-black/50 text-center py-1">
                              {row.label || "—"}
                            </div>
                            {row.cells.map((day, index) => {
                              if (day === null) {
                                return <div key={`empty-${rowIndex}-${index}`} />;
                              }

                              const isSelected =
                                Boolean(manualStartDate) &&
                                day === manualStartDate!.getDate() &&
                                calendarDate.getMonth() === manualStartDate!.getMonth() &&
                                calendarDate.getFullYear() === manualStartDate!.getFullYear();

                              const today = new Date();
                              const isToday =
                                day === today.getDate() &&
                                calendarDate.getMonth() === today.getMonth() &&
                                calendarDate.getFullYear() === today.getFullYear();

                              return (
                                <button
                                  key={`day-${rowIndex}-${index}`}
                                  onClick={() => selectTaskDate(task.id, day)}
                                  onMouseDown={stopMouseDown}
                                  className={`
                                    py-1 text-[10px] rounded transition-colors
                                    ${isSelected
                                      ? 'bg-brand-yellow text-brand-black font-semibold'
                                      : isToday
                                      ? 'bg-brand-yellow/20 text-brand-black font-medium'
                                      : 'hover:bg-brand-gray text-brand-black'
                                    }
                                  `}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </React.Fragment>
                        ))}
                      </div>

                      <button
                        onClick={() => {
                          const today = new Date();
                          const manualWorkingDates = ensureManualWorkingDatesForDate(
                            task.manualWorkingDates,
                            today
                          );
                          applyTaskTimingChange(
                            task.id,
                            {
                              startDate: today,
                              constraintType: "MSO",
                              constraintDate: today,
                              manualWorkingDates,
                            },
                            "manual-start"
                          );
                          setCalendarDate(today);
                          setTaskDatePickerOpenId(null);
                        }}
                        onMouseDown={stopMouseDown}
                        className="w-full mt-3 py-1 text-[10px] font-medium bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors"
                      >
                        Сегодня
                      </button>
                    </div>,
                    document.body
                  )}
                  <div className="flex items-center gap-1 h-5 px-1.5 rounded-md border border-brand-gray bg-white">
                    {task.isCritical && (
                      <span className="inline-flex items-center h-4 px-1 rounded-full bg-brand-black text-brand-yellow text-[8px] font-semibold">
                        CP
                      </span>
                    )}
                    <button
                      onClick={() => updateProgress(task.id, (task.progress || 0) - 10)}
                      onMouseDown={stopMouseDown}
                      disabled={(task.progress || 0) <= 0}
                      className="w-4 h-4 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-black hover:text-brand-yellow transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Уменьшить прогресс на 10%"
                    >
                      <Minus className="w-2 h-2" />
                    </button>
                    {editingProgressId === task.id ? (
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="5"
                        value={progressInputValue}
                        onChange={(e) => setProgressInputValue(e.target.value)}
                        onBlur={() => commitProgressInput(task.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            commitProgressInput(task.id);
                          }
                          if (e.key === "Escape") {
                            setEditingProgressId(null);
                          }
                        }}
                        onMouseDown={stopMouseDown}
                        autoFocus
                        className="h-4 w-9 text-[9px] text-brand-black text-center border border-brand-yellow rounded px-1 focus:outline-none"
                      />
                    ) : (
                      <button
                        onClick={() => {
                          setEditingProgressId(task.id);
                          setProgressInputValue(String(task.progress || 0));
                        }}
                        onMouseDown={stopMouseDown}
                        className={`text-[8px] font-medium min-w-[24px] ${
                        task.progress === 100 
                            ? "text-success"
                          : task.progress > 0 
                            ? "text-brand-black/70"
                            : "text-brand-black/40"
                        }`}
                        title="Клик — изменить прогресс"
                      >
                        {task.progress || 0}%
                      </button>
                    )}
                    <button
                      onClick={() => updateProgress(task.id, (task.progress || 0) + 10)}
                      onMouseDown={stopMouseDown}
                      disabled={(task.progress || 0) >= 100}
                      className="w-4 h-4 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-black hover:text-brand-yellow transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Увеличить прогресс на 10%"
                    >
                      <Plus className="w-2 h-2" />
                    </button>
                  </div>

                  <div className="relative flex-shrink-0">
                    <button
                      ref={(el) => {
                        dependencyTriggerRefs.current.set(task.id, el);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDragStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextOpen = dependencyDropdownOpen === task.id ? null : task.id;
                        setDependencyDropdownOpen(nextOpen);
                        setDependencySearchValue("");
                      }}
                      className="flex items-center gap-1 h-5 px-1.5 rounded-md border border-brand-gray bg-white text-[9px] text-brand-black/60 hover:bg-surface-muted transition-colors flex-shrink-0"
                      title="Зависимости"
                    >
                      <span className="text-xs">⚡</span>
                      <span className="max-w-[50px] truncate min-w-0">
                        Dep: {task.dependencies.length}
                      </span>
                    </button>

                    {dependencyDropdownOpen === task.id && depMenuPosition && createPortal(
                      <div 
                        ref={dependencyDropdownRef}
                        onMouseDown={stopMouseDown}
                        className="absolute z-[1000] pointer-events-auto min-w-[220px] max-h-[240px] overflow-y-auto bg-white border border-brand-gray rounded-md shadow-md text-[10px]"
                        style={{ top: depMenuPosition.top, left: depMenuPosition.left }}
                      >
                        <div className="px-2 py-1 bg-brand-gray text-[10px] font-semibold text-brand-black border-b border-brand-gray">
                          Зависимости (Тип + Lag)
                        </div>
                        <div className="px-2 py-1 border-b border-brand-gray bg-white">
                          <input
                            type="text"
                            value={dependencySearchValue}
                            onChange={(e) => setDependencySearchValue(e.target.value)}
                            onMouseDown={stopMouseDown}
                            className="w-full text-[10px] px-2 py-1 border border-brand-gray rounded"
                            placeholder="Поиск задачи"
                          />
                        </div>
                        {(() => {
                          const searchValue = dependencySearchValue.trim().toLowerCase();
                          const epicId = task.parentId || (task.isParent ? task.id : null);
                          const candidates = tasksData.filter(
                            (t) => t.id !== task.id && !wouldCreateCycle(task.id, t.id)
                          );
                          const isInEpic = (item: Task) =>
                            Boolean(epicId) && (item.parentId === epicId || item.id === epicId);
                          const matchesSearch = (item: Task) =>
                            !searchValue || item.name.toLowerCase().includes(searchValue);
                          const inEpicTasks: Task[] = [];
                          const inGroupTasks: Task[] = [];
                          const otherTasks: Task[] = [];
                          candidates.forEach((item) => {
                            if (!matchesSearch(item)) return;
                            if (isInEpic(item)) {
                              inEpicTasks.push(item);
                              return;
                            }
                            if (item.groupId === task.groupId) {
                              inGroupTasks.push(item);
                              return;
                            }
                            otherTasks.push(item);
                          });
                          otherTasks.sort((a, b) => a.name.localeCompare(b.name, "ru"));
                          const orderedTasks = [...inEpicTasks, ...inGroupTasks, ...otherTasks];

                          if (orderedTasks.length === 0) {
                            return (
                              <div className="px-2 py-2 text-[10px] text-brand-black/50">
                                Нет доступных
                              </div>
                            );
                          }

                          return orderedTasks.map((availableTask) => {
                            const existingDep = task.dependencies.find((d) => d.predecessorId === availableTask.id);
                            const isSelected = !!existingDep;
                            return (
                              <div
                                key={availableTask.id}
                                className={`grid grid-cols-[14px_minmax(0,1fr)_auto_auto] items-center gap-2 px-2 py-1 hover:bg-brand-gray ${
                                  isSelected ? "bg-brand-yellow/10" : ""
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {
                                    const newDeps = isSelected
                                      ? task.dependencies.filter((d) => d.predecessorId !== availableTask.id)
                                      : [...task.dependencies, { predecessorId: availableTask.id, type: "FS" as DependencyType, lag: 0 }];
                                    updateDependencies(task.id, newDeps);
                                  }}
                                  onMouseDown={stopMouseDown}
                                  className="cursor-pointer w-3 h-3"
                                />
                                <span className="text-[10px] text-brand-black truncate min-w-0">
                                  {availableTask.name}
                                </span>
                                {isSelected && (
                                  <>
                                    <select
                                      value={existingDep?.type || "FS"}
                                      onChange={(e) => {
                                        const newDeps = task.dependencies.map((d) =>
                                          d.predecessorId === availableTask.id 
                                            ? { ...d, type: e.target.value as DependencyType }
                                            : d
                                        );
                                        updateDependencies(task.id, newDeps);
                                      }}
                                      onMouseDown={stopMouseDown}
                                      className="text-[10px] px-1 py-0.5 border border-brand-gray rounded bg-white"
                                      title="Тип связи"
                                    >
                                      <option value="FS">FS</option>
                                      <option value="SS">SS</option>
                                      <option value="FF">FF</option>
                                      <option value="SF">SF</option>
                                    </select>
                                    <input
                                      type="number"
                                      value={existingDep?.lag || 0}
                                      onChange={(e) => {
                                        const newDeps = task.dependencies.map((d) =>
                                          d.predecessorId === availableTask.id 
                                            ? { ...d, lag: parseInt(e.target.value) || 0 }
                                            : d
                                        );
                                        updateDependencies(task.id, newDeps);
                                      }}
                                      onMouseDown={stopMouseDown}
                                      className="w-10 text-[10px] px-1 py-0.5 border border-brand-gray rounded text-center"
                                      title="Lag (+ задержка, - опережение)"
                                    />
                                  </>
                                )}
                              </div>
                            );
                          });
                        })()}
                        <div className="px-2 py-1 bg-brand-gray text-[10px] text-brand-black border-t border-brand-gray">
                          FS=Finish→Start, SS=Start→Start, FF=Finish→Finish, SF=Start→Finish
                        </div>
                      </div>,
                      document.body
                    )}
                  </div>

                  <div className="relative flex-shrink-0">
                    <button
                      ref={(el) => {
                        constraintTriggerRefs.current.set(task.id, el);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDragStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConstraintDropdownOpen(constraintDropdownOpen === task.id ? null : task.id);
                      }}
                      className={`flex items-center gap-1 h-5 px-1.5 rounded-md border transition-colors flex-shrink-0 ${
                        task.constraintType && task.constraintType !== "ASAP"
                          ? "border-brand-yellow bg-brand-yellow/10 text-brand-black"
                          : "border-brand-gray bg-white text-brand-black/50 hover:text-brand-black"
                      }`}
                      title="Ограничение даты"
                    >
                      <span className="text-xs">📅</span>
                      <span>{task.constraintType || "ASAP"}</span>
                    </button>

                    {constraintDropdownOpen === task.id && constraintMenuPosition && createPortal(
                      <div 
                        ref={constraintDropdownRef}
                        onMouseDown={stopMouseDown}
                        className="absolute z-[1000] pointer-events-auto min-w-[190px] bg-white border border-brand-gray rounded-md shadow-md text-[10px]"
                        style={{ top: constraintMenuPosition.top, left: constraintMenuPosition.left }}
                      >
                        <div className="px-2 py-1 bg-brand-gray text-[10px] font-semibold text-brand-black border-b border-brand-gray">
                          Ограничение даты
                        </div>
                        
                        <div className="p-2 space-y-1">
                          {(["ASAP", "ALAP", "SNET", "SNLT", "FNET", "FNLT", "MSO", "MFO"] as ConstraintType[]).map(
                            (type) => (
                            <button
                              key={type}
                              onClick={() => {
                                if (!constraintRequiresDate(type)) {
                                  updateConstraint(task.id, type, null);
                                } else {
                                  updateConstraint(task.id, type, task.constraintDate || task.startDate);
                                }
                              }}
                              onMouseDown={stopMouseDown}
                              className={`w-full text-left px-2 py-1 text-[10px] rounded transition-colors ${
                                  (task.constraintType || "ASAP") === type
                                    ? "bg-brand-yellow/20 text-brand-black"
                                    : "hover:bg-brand-gray text-brand-black"
                              }`}
                            >
                              <span className="font-mono mr-2">{type}</span>
                              <span className="text-brand-black/60">{getConstraintName(type)}</span>
                            </button>
                            )
                          )}
                        </div>

                        {constraintRequiresDate(task.constraintType || "ASAP") && (
                          <div className="px-2 pb-2 border-t border-brand-gray pt-2">
                            <label className="text-[10px] text-brand-black/60 mb-1 block">Дата ограничения:</label>
                            <input
                              type="date"
                              value={
                                task.constraintDate
                                  ? new Date(task.constraintDate).toISOString().split("T")[0]
                                  : new Date().toISOString().split("T")[0]
                              }
                              onChange={(e) => {
                                const date = e.target.value ? new Date(e.target.value) : null;
                                updateConstraint(task.id, task.constraintType || "SNET", date);
                              }}
                              onMouseDown={stopMouseDown}
                              className="w-full text-[10px] px-2 py-1 border border-brand-gray rounded focus:outline-none focus:border-brand-yellow"
                            />
                          </div>
                        )}

                        <div className="px-2 py-1 bg-brand-gray text-[10px] text-brand-black border-t border-brand-gray">
                          ASAP/ALAP: авто • Остальные требуют дату
                        </div>
                      </div>,
                      document.body
                    )}
                  </div>

                </div>
              </div>
            )}

            {task.isParent && (
              <div className="flex items-center justify-between text-[9px] text-brand-black/60">
                <button
                  type="button"
                  ref={(el) => {
                    taskDateTriggerRefs.current.set(task.id, el);
                  }}
                  onMouseDown={stopMouseDown}
                  onClick={(e) => toggleTaskDatePicker(task, e)}
                  className="inline-flex items-center h-5 px-2 rounded-md bg-surface-muted hover:bg-surface-muted/70 transition-colors"
                  title={manualStartValue || "Выбрать дату старта"}
                >
                  {task.duration} {task.duration === 1 ? "день" : "дней"} (авто)
                </button>
                <div className="flex items-center gap-1">
                  {manualStartValue && (
                    <button
                      onClick={() => updateConstraint(task.id, "ASAP", null)}
                      onMouseDown={stopMouseDown}
                      className="text-[9px] text-brand-black/40 hover:text-brand-black"
                      title="Сбросить старт"
                    >
                      ✕
                    </button>
                  )}
                  {taskDatePickerOpenId === task.id && taskDateMenuPosition && createPortal(
                    <div
                      ref={taskDatePickerRef}
                      onMouseDown={stopMouseDown}
                      className="absolute z-[1000] w-64 bg-white border border-brand-gray rounded-md shadow-md p-3 text-[10px]"
                      style={{ top: taskDateMenuPosition.top, left: taskDateMenuPosition.left }}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <button
                          onClick={prevMonth}
                          onMouseDown={stopMouseDown}
                          className="p-1 hover:bg-brand-gray rounded transition-colors"
                        >
                          <ChevronLeft className="w-4 h-4 text-brand-black" />
                        </button>
                        <span className="text-xs font-semibold text-brand-black">
                          {calendarDate.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}
                        </span>
                        <button
                          onClick={nextMonth}
                          onMouseDown={stopMouseDown}
                          className="p-1 hover:bg-brand-gray rounded transition-colors"
                        >
                          <ChevronRight className="w-4 h-4 text-brand-black" />
                        </button>
                      </div>

                      <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-2">
                        <div className="text-[9px] font-medium text-brand-black/50 text-center py-1">
                          Н/ЦЦ
                        </div>
                        {CALENDAR_WEEK_DAYS.map((day) => (
                          <div
                            key={day}
                            className="text-[10px] font-medium text-brand-black/60 text-center py-1"
                          >
                            {day}
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1">
                        {calendarRows.map((row, rowIndex) => (
                          <React.Fragment key={`row-parent-${rowIndex}`}>
                            <div className="text-[9px] text-brand-black/50 text-center py-1">
                              {row.label || "—"}
                            </div>
                            {row.cells.map((day, index) => {
                              if (day === null) {
                                return <div key={`empty-parent-${rowIndex}-${index}`} />;
                              }

                              const isSelected =
                                Boolean(manualStartDate) &&
                                day === manualStartDate!.getDate() &&
                                calendarDate.getMonth() === manualStartDate!.getMonth() &&
                                calendarDate.getFullYear() === manualStartDate!.getFullYear();

                              const today = new Date();
                              const isToday =
                                day === today.getDate() &&
                                calendarDate.getMonth() === today.getMonth() &&
                                calendarDate.getFullYear() === today.getFullYear();

                              return (
                                <button
                                  key={`day-parent-${rowIndex}-${index}`}
                                  onClick={() => selectTaskDate(task.id, day)}
                                  onMouseDown={stopMouseDown}
                                  className={`
                                    py-1 text-[10px] rounded transition-colors
                                    ${isSelected
                                      ? 'bg-brand-yellow text-brand-black font-semibold'
                                      : isToday
                                      ? 'bg-brand-yellow/20 text-brand-black font-medium'
                                      : 'hover:bg-brand-gray text-brand-black'
                                    }
                                  `}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </React.Fragment>
                        ))}
                      </div>

                      <button
                        onClick={() => {
                          const today = new Date();
                          updateConstraint(task.id, "MSO", today);
                          setCalendarDate(today);
                          setTaskDatePickerOpenId(null);
                        }}
                        onMouseDown={stopMouseDown}
                        className="w-full mt-3 py-1 text-[10px] font-medium bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors"
                      >
                        Сегодня
                      </button>
                    </div>,
                    document.body
                  )}
                </div>
              </div>
            )}

              {/* Кнопка добавления подзадачи - ТОЛЬКО для корневых задач (уровень 0) */}
              {/* Ограничение 2-уровневой иерархии: Epic -> Subtask */}
              {task.level === 0 && (
              <div className="flex items-center justify-end py-0">
                <button
                  onClick={() => addSubtask(task.id)}
                  className={`opacity-0 group-hover:opacity-100 flex items-center gap-0.5 text-[10px] transition-opacity ${
                    isEpic ? 'text-brand-black/60 hover:text-brand-black' : 'text-brand-yellow hover:text-brand-yellow/80'
                  }`}
                  title={task.isParent ? 'Добавить подзадачу' : 'Превратить в эпик'}
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{task.isParent ? 'Sub' : 'Epic'}</span>
                </button>
            </div>
            )}
            
          </div>

          {/* Timeline Part - Grid + Task Bar */}
          <div
            className={`relative flex ${isPanning ? 'cursor-grabbing' : isSpacePressed ? 'cursor-grab' : ''}`}
            onMouseDown={startTimelinePan}
            onMouseMove={(event) => {
              if (ganttInteraction || ganttDragState) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const localX = event.clientX - rect.left;
              const index = Math.floor(localX / DAY_WIDTH);
              setHoveredDayIndex(index);
              setHoveredRowId(task.id);
            }}
            onMouseLeave={() => {
              if (hoveredRowId === task.id) {
                setHoveredDayIndex(null);
                setHoveredRowId(null);
              }
            }}
          >
            {/* Grid Cells */}
            {leftSpacerWidth > 0 && (
              <div
                aria-hidden="true"
                data-gantt-cell="true"
                style={{ width: `${leftSpacerWidth}px`, minWidth: `${leftSpacerWidth}px` }}
              />
            )}
            {visibleTimelineColumns.map((column) => {
              if (column.kind === "collapsed") {
                return (
                  <div
                    key={`collapsed-${column.hiddenKind}-${column.startIndex}-${column.endIndex}`}
                    aria-hidden="true"
                    data-gantt-cell="true"
                    className="border-r border-brand-gray bg-brand-gray/30"
                    style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                    title={`Свернуто: ${column.rangeLabel}`}
                  />
                );
              }
              const day = column.day;
              return (
                <div
                  key={day.index}
                  data-gantt-cell="true"
                  className={`border-r border-brand-gray ${
                    day.isDeadline
                      ? 'bg-red-100/60'
                      : day.isToday
                      ? 'bg-blue-100/70'
                      : day.isWeekend
                      ? 'bg-gray-100/80'
                      : ''
                  }`}
                  style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                />
              );
            })}
            {rightSpacerWidth > 0 && (
              <div
                aria-hidden="true"
                data-gantt-cell="true"
                style={{ width: `${rightSpacerWidth}px`, minWidth: `${rightSpacerWidth}px` }}
              />
            )}

            {/* Task Bars - Positioned Absolutely */}
            {hoveredRowId === task.id &&
              hoveredDayIndex !== null &&
              hoveredDayIndex >= 0 &&
              hoveredDayIndex < totalTimelineColumns && (
                <div
                  className="absolute top-0 bottom-0 w-px bg-brand-black/10 pointer-events-none"
                  style={{ left: `${hoveredDayIndex * DAY_WIDTH}px`, zIndex: GANTT_LAYER_DEPENDENCIES }}
                />
              )}
            {previewPosition && (
              <div
                className="absolute top-1/2 -translate-y-1/2 border-2 border-dashed border-brand-black/40 bg-brand-yellow/10 pointer-events-none"
                style={{
                  left: `${previewPosition.left}px`,
                  width: `${previewPosition.width}px`,
                  height: `${taskBarHeight}px`,
                  zIndex: GANTT_LAYER_TIMELINE + 1,
                }}
              />
            )}
            {taskSegments.map((segment, segmentIndex) => {
              const fillDays = Math.min(segment.days, remainingFillDays);
              remainingFillDays -= fillDays;
              const fillWidth = fillDays * DAY_WIDTH;
              const isFirstLogicalBlock = segment.segmentIndex === 0 && segment.segmentDayOffset === 0;
              const canResizeTask = activeSegments.length <= 1;

              return (
                <div
                  key={`${task.id}-segment-${segmentIndex}`}
                  data-gantt-bar="true"
                  className={`absolute top-1/2 -translate-y-1/2 shadow-sm hover:shadow-md transition-all overflow-hidden group/bar ${
                    task.isParent ? 'cursor-default' : isAltPressed ? 'cursor-col-resize' : 'cursor-grab active:cursor-grabbing'
                  } ${
                    task.isCritical 
                      ? 'border-2 border-red-500 rounded-md' 
                      : isEpic
                      ? 'rounded-sm'
                      : isSubtask
                      ? 'rounded-sm'
                      : 'rounded-md'
                  } ${hasCriticalViolations ? 'ring-2 ring-red-600 ring-offset-1' : ''}`}
                  style={{
                    left: `${segment.left}px`,
                    width: `${segment.width}px`,
                    height: `${taskBarHeight}px`,
                    zIndex: GANTT_LAYER_TIMELINE,
                  }}
                  title={`${task.progress || 0}% выполнено | ${taskRangeLabel} | ${task.duration}д${task.isCritical ? ' | CP: Float = 0' : ` | Float: ${task.float || 0} дней`}`}
                  onMouseDown={(event) => {
                    if (task.isParent || taskWorkingDates.length === 0) return;
                    setSegmentEditor(null);
                    const target = event.target as HTMLElement;
                    if (target.closest('[data-gantt-resize]')) return;
                    if (event.altKey) {
                      segmentClickCandidateRef.current = null;
                      ganttDragMovedRef.current = false;
                      event.preventDefault();
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const localX = event.clientX - rect.left;
                      const dayOffset = Math.floor(localX / DAY_WIDTH);
                      const logicalSegment = activeSegments[segment.segmentIndex];
                      const splitOffset = segment.segmentDayOffset + dayOffset + 1;
                      if (
                        logicalSegment &&
                        splitOffset > 0 &&
                        splitOffset < logicalSegment.duration
                      ) {
                        const timelineLeft = getTimelineLeftOffset();
                        const startPointerDayIndex = getPointerDayIndex(event.clientX, timelineLeft);
                        setGanttDragState({
                          taskId: task.id,
                          mode: "segment-split",
                          segmentIndex: segment.segmentIndex,
                          splitOffset,
                          startClientX: event.clientX,
                          startClientY: event.clientY,
                          startPointerDayIndex,
                          timelineLeft,
                          originalSegments: activeSegments,
                          originalManualWorkingDates: [...(task.manualWorkingDates || [])],
                        });
                        return;
                      }
                    }

                    segmentClickCandidateRef.current = {
                      taskId: task.id,
                      segmentIndex: segment.segmentIndex,
                      clientX: event.clientX,
                      clientY: event.clientY,
                    };
                    if (activeSegments.length > 1) {
                      ganttDragMovedRef.current = false;
                      event.preventDefault();
                      event.stopPropagation();
                      const timelineLeft = getTimelineLeftOffset();
                      const pointerDayIndex = getPointerDayIndex(event.clientX, timelineLeft);
                      const logicalSegment = activeSegments[segment.segmentIndex];
                      if (!logicalSegment) return;
                      const segmentStartDayIndex = getDayIndexFromDate(logicalSegment.startDate);
                      const pointerDayOffset = pointerDayIndex - segmentStartDayIndex;
                      setGanttDragState({
                        taskId: task.id,
                        mode: "segment-move",
                        segmentIndex: segment.segmentIndex,
                        pointerDayOffset,
                        startClientX: event.clientX,
                        startClientY: event.clientY,
                        startPointerDayIndex: pointerDayIndex,
                        timelineLeft,
                        originalSegments: activeSegments,
                        originalManualWorkingDates: [...(task.manualWorkingDates || [])],
                      });
                      return;
                    }

                    startTaskInteraction(task, 'move', event, segment.segmentIndex);
                  }}
                >
                  {!task.isParent && isFirstLogicalBlock && canResizeTask && (
                    <>
                      <div
                        data-gantt-resize="start"
                        className={`absolute left-0 top-0 h-full w-3 bg-black/10 opacity-0 group-hover/bar:opacity-100 transition-opacity pointer-events-auto ${
                          isAltPressed ? 'cursor-w-resize' : 'cursor-grab'
                        }`}
                        style={{ zIndex: GANTT_LAYER_TIMELINE + 2 }}
                        onMouseDown={(event) => {
                          if (!event.altKey) return;
                          event.stopPropagation();
                          startTaskInteraction(task, 'resize-start', event);
                        }}
                        title="Alt+drag: изменить начало"
                      />
                      <div
                        data-gantt-resize="end"
                        className={`absolute right-0 top-0 h-full w-3 bg-black/10 opacity-0 group-hover/bar:opacity-100 transition-opacity pointer-events-auto ${
                          isAltPressed ? 'cursor-e-resize' : 'cursor-grab'
                        }`}
                        style={{ zIndex: GANTT_LAYER_TIMELINE + 2 }}
                        onMouseDown={(event) => {
                          if (!event.altKey) return;
                          event.stopPropagation();
                          startTaskInteraction(task, 'resize-end', event);
                        }}
                        title="Alt+drag: изменить конец"
                      />
                    </>
                  )}
              {/* Background layer */}
              <div className={`absolute inset-0 z-0 pointer-events-none ${
                hasCriticalViolations
                  ? 'bg-red-400/40'
                  : task.isCritical 
                  ? 'bg-brand-yellow/60' 
                  : isEpic
                  ? 'bg-brand-black/60'
                  : isSubtask
                  ? 'bg-brand-yellow/50'
                  : 'bg-brand-yellow/60'
              }`} />
              
              {/* Progress fill layer */}
              <div 
                className={`absolute top-0 left-0 h-full transition-all duration-300 pointer-events-none ${
                  task.isCritical 
                    ? 'bg-brand-yellow' 
                    : isEpic
                    ? 'bg-brand-black/90'
                    : isSubtask
                    ? 'bg-brand-yellow/80'
                    : 'bg-brand-yellow'
                }`}
                    style={{ width: `${fillWidth}px`, zIndex: GANTT_LAYER_TIMELINE }}
              />
              
              {/* Content layer */}
              <div
                className="relative pointer-events-none flex items-center justify-between w-full h-full px-2"
                style={{ zIndex: GANTT_LAYER_TIMELINE + 1 }}
              >
                <div className="flex items-center min-w-0 gap-1">
                  {/* Иконка папки для эпиков на баре */}
                  {isEpic && isFirstLogicalBlock && (
                    <FolderOpen className="w-4 h-4 text-white/70 flex-shrink-0" />
                  )}
                  <span className={`font-semibold truncate ${
                    isEpic ? 'text-sm text-white' : isSubtask ? 'text-[11px] text-brand-black/80' : 'text-xs text-brand-black'
                  }`}>
                    {task.name}
                  </span>
                </div>
                {isFirstLogicalBlock && (
                  <div className="flex items-center gap-1.5 ml-2">
                    {/* Progress percentage */}
                    {!isEpic && task.progress > 0 && (
                      <span className={`text-[10px] font-bold whitespace-nowrap ${
                        task.progress === 100 
                          ? 'text-success' 
                          : task.isCritical 
                          ? 'text-brand-yellow' 
                          : 'text-brand-black/60'
                      }`}>
                        {task.progress}%
                      </span>
                    )}
                    <span className={`font-bold whitespace-nowrap ${
                      isEpic ? 'text-sm text-white/90' : isSubtask ? 'text-[10px] text-brand-black/60' : 'text-xs text-brand-black/70'
                    }`}>
                      {task.duration}д
                    </span>
                    {task.isCritical && (
                      <span className="text-[10px] font-semibold text-brand-yellow bg-brand-black px-1 rounded" title="Критический путь">
                        CP
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
              );
            })}
          </div>
        </div>

        {/* Render children recursively with insert lines */}
        {/* Ограничение 2-уровневой иерархии: показываем InsertTaskLine только для корневых задач (level=0) */}
        {hasVisibleChildren && (
          <>
            {children.map((child, index) => (
              <React.Fragment key={child.id}>
                {renderTask(child, index === 0 ? null : children[index - 1].id)}
              </React.Fragment>
            ))}
            <div className="relative h-0">
            <InsertTaskLine
                afterTaskId={children[children.length - 1].id}
              groupId={task.groupId}
                parentId={task.id}
                level={task.level + 1}
                source="after-children"
            />
            </div>
          </>
        )}
      </React.Fragment>
    );
  };

  const projectDateMenuPosition = showDatePicker
    ? getPopupPosition(datePickerTriggerRef.current, 6)
    : null;

  const scenarioDateMenuPosition = scenarioShowDatePicker
    ? getPopupPosition(scenarioDatePickerTriggerRef.current, 6)
    : null;

  const teamDateMenuPosition = teamDatePickerOpen
    ? getPopupPosition(teamDateTriggerRefs.current.get(teamDatePickerOpen) || null, 6)
    : null;

  const analyticsDateMenuPosition = analyticsDatePickerOpen
    ? getPopupPosition(analyticsDatePickerAnchor, 6)
    : null;

  const moveBlockedTask =
    moveBlockedInfo
      ? tasksById.get(moveBlockedInfo.taskId) || tasksData.find(task => task.id === moveBlockedInfo.taskId) || null
      : null;
  const chainMoveTask =
    chainMovePrompt
      ? tasksById.get(chainMovePrompt.taskId) || tasksData.find(task => task.id === chainMovePrompt.taskId) || null
      : null;
  const segmentOverlapTask =
    segmentOverlapPrompt
      ? tasksById.get(segmentOverlapPrompt.taskId) ||
        tasksData.find(task => task.id === segmentOverlapPrompt.taskId) ||
        null
      : null;
  const timeDoctorNewResourceById = useMemo(() => {
    if (!timeDoctorPreview) return new Map<string, TimeDoctorImportNewResource>();
    return new Map(timeDoctorPreview.newResources.map(resource => [resource.id, resource]));
  }, [timeDoctorPreview]);
  const timeDoctorSteps = useMemo<TimeDoctorImportStep[]>(() => {
    if (!timeDoctorPreview) return ["tasks"];
    const steps: TimeDoctorImportStep[] = ["tasks"];
    if (timeDoctorPreview.newResources.length > 0) steps.push("staff");
    if (timeDoctorPreview.completedConflicts.length > 0) steps.push("resolve");
    return steps;
  }, [timeDoctorPreview]);
  const timeDoctorStepLabel = useMemo(() => {
    const index = timeDoctorSteps.indexOf(timeDoctorImportStep);
    if (index < 0) return "1/1";
    return `${index + 1}/${timeDoctorSteps.length}`;
  }, [timeDoctorImportStep, timeDoctorSteps]);
  const timeDoctorSkippedGroups = useMemo(() => {
    if (!timeDoctorPreview) return [];
    const map = new Map<string, TimeDoctorImportSkip[]>();
    timeDoctorPreview.skipped.forEach(item => {
      const reason = item.reason?.trim() || "Без причины";
      if (!map.has(reason)) {
        map.set(reason, []);
      }
      map.get(reason)!.push(item);
    });
    return Array.from(map.entries())
      .map(([reason, items]) => ({ reason, items }))
      .sort((a, b) => a.reason.localeCompare(b.reason, "ru"));
  }, [timeDoctorPreview]);

  const hasTimeDoctorPreview = Boolean(timeDoctorPreview);
  useEffect(() => {
    if (!hasTimeDoctorPreview) return;
    setTimeDoctorSkippedOpenReasons({});
  }, [hasTimeDoctorPreview, timeDoctorPreview?.fileName]);

  const toggleTimeDoctorSkippedReason = (reason: string) => {
    setTimeDoctorSkippedOpenReasons(prev => ({
      ...prev,
      [reason]: !prev[reason],
    }));
  };
  const budgetImportRoles = useMemo(() => {
    if (!budgetImportPreview) return roles;
    const merged = new Map<string, Role>();
    roles.forEach(role => merged.set(role.id, role));
    budgetImportPreview.newRoles.forEach(role => merged.set(role.id, role));
    return Array.from(merged.values());
  }, [budgetImportPreview, roles]);
  const budgetImportRoleById = useMemo(
    () => new Map(budgetImportRoles.map(role => [role.id, role])),
    [budgetImportRoles]
  );
  const budgetImportSummary = useMemo(() => {
    if (!budgetImportPreview) return null;
    const serviceAmount = budgetImportPreview.serviceEntries.reduce((sum, entry) => sum + entry.amount, 0);
    return {
      tasksCount: budgetImportPreview.entries.length,
      peopleCount: budgetImportPreview.people.length,
      hours: budgetImportPreview.totalHours,
      skippedCount: budgetImportPreview.skipped.length,
      newRolesCount: budgetImportPreview.newRoles.length,
      serviceCount: budgetImportPreview.serviceEntries.length,
      serviceAmount,
    };
  }, [budgetImportPreview]);

  const budgetImportResultPreview = useMemo(() => {
    if (!budgetImportPreview) return null;
    try {
      return buildBudgetImportResult(budgetImportPreview);
    } catch (error) {
       
      console.warn("Не удалось построить превью результата импорта бюджета.", error);
      return null;
    }
  }, [budgetImportPreview, buildBudgetImportResult]);

  const budgetImportPastPeriodReport = useMemo(() => {
    if (!budgetImportResultPreview || !pastPeriodDataset?.analysisMarkdown) {
      return {
        loaded: false,
        error: pastPeriodDatasetError,
        rows: [],
      };
    }
    const nextStartDate = budgetImportPreview?.selectedStartDate ?? budgetImportPreview?.startDate;
    const nextProjectStartDate = nextStartDate ? new Date(nextStartDate) : new Date(projectStartDate);
    const snapshot: ProjectSnapshot = {
      tasksData: budgetImportResultPreview.tasksNext,
      groups: budgetImportResultPreview.groupsNext,
      roles: budgetImportResultPreview.rolesNext,
      taskTypes,
      workNorms,
      epicTemplates,
      resources: budgetImportResultPreview.resourcesNext,
      resourceRates: budgetImportResultPreview.resourceRatesNext,
      resourceLoads: budgetImportResultPreview.resourceLoadsNext,
      resourcePayments: budgetImportResultPreview.resourcePaymentsNext,
      serviceExpenses: budgetImportResultPreview.serviceExpensesNext,
      assignments: budgetImportResultPreview.assignmentsNext,
      resourceCalendars: budgetImportResultPreview.resourceCalendarsNext,
      reportingPeriods,
      projectStartDate: nextProjectStartDate,
      projectName,
    };
    return comparePastPeriod({
      snapshot,
      reportingPeriods,
      analysisMarkdown: pastPeriodDataset.analysisMarkdown,
    });
  }, [
    budgetImportPreview?.selectedStartDate,
    budgetImportPreview?.startDate,
    budgetImportResultPreview,
    epicTemplates,
    pastPeriodDataset?.analysisMarkdown,
    pastPeriodDatasetError,
    projectName,
    projectStartDate,
    reportingPeriods,
    taskTypes,
    workNorms,
  ]);
  const crewHistoryEntry = useMemo(() => {
    if (!crewHistoryConfirm) return null;
    const entries =
      crewHistoryConfirm.kind === "rate"
        ? resourceRatesByResource.get(crewHistoryConfirm.resourceId) || []
        : crewHistoryConfirm.kind === "load"
        ? resourceLoadsByResource.get(crewHistoryConfirm.resourceId) || []
        : resourcePaymentsByResource.get(crewHistoryConfirm.resourceId) || [];
    return entries.find(entry => entry.id === crewHistoryConfirm.entryId) || null;
  }, [crewHistoryConfirm, resourceLoadsByResource, resourcePaymentsByResource, resourceRatesByResource]);

  const scenarioCrewHistoryEntry = useMemo(() => {
    if (!scenarioCrewHistoryConfirm) return null;
    const entries =
      scenarioCrewHistoryConfirm.kind === "rate"
        ? scenarioResourceRatesByResource.get(scenarioCrewHistoryConfirm.resourceId) || []
        : scenarioCrewHistoryConfirm.kind === "load"
        ? scenarioResourceLoadsByResource.get(scenarioCrewHistoryConfirm.resourceId) || []
        : scenarioResourcePaymentsByResource.get(scenarioCrewHistoryConfirm.resourceId) || [];
    return entries.find(entry => entry.id === scenarioCrewHistoryConfirm.entryId) || null;
  }, [
    scenarioCrewHistoryConfirm,
    scenarioResourceLoadsByResource,
    scenarioResourcePaymentsByResource,
    scenarioResourceRatesByResource,
  ]);
  const isTaskDeleteBackdated = useMemo(() => {
    if (!taskToDelete) return false;
    return isDateBeforeToday(taskToDelete.startDate);
  }, [taskToDelete]);

  if (!isStateReady) {
    return (
      <div className="flex h-screen items-center justify-center bg-white">
        <Image
          src={withBasePath("/logo-bb.png")}
          alt="Business Booster Logo"
          width={300}
          height={300}
          className="object-contain"
          priority
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-white overflow-hidden">
      {epicInsertPrompt &&
        createPortal(
          <div
            ref={epicInsertPromptRef}
            className="absolute z-[1300] pointer-events-auto w-[320px] bg-white border border-brand-gray rounded-lg shadow-lg p-3"
            style={{
              top: epicInsertPrompt.position.top,
              left: epicInsertPrompt.position.left,
            }}
          >
            <div className="text-xs font-semibold text-brand-black mb-2">Создать эпик</div>
            <div className="space-y-2">
              <div>
                <div className="text-[10px] text-brand-black/60 mb-1">Тип эпика</div>
                <select
                  value={epicInsertPrompt.templateId}
                  onChange={(e) =>
                    setEpicInsertPrompt(prev => (prev ? { ...prev, templateId: e.target.value, error: null } : prev))
                  }
                  className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                  disabled={epicTemplates.length === 0}
                >
                  {epicTemplates.length === 0 && <option value="">Нет шаблонов</option>}
                  {epicTemplates.map(template => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-[10px] text-brand-black/60 mb-1">Номер</div>
                <input
                  type="text"
                  value={epicInsertPrompt.lessonNumberDraft}
                  onChange={(e) =>
                    setEpicInsertPrompt(prev =>
                      prev ? { ...prev, lessonNumberDraft: e.target.value, error: null } : prev
                    )
                  }
                  placeholder="1.1"
                  className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-red-600">{epicInsertPrompt.error || ""}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEpicInsertPrompt(null)}
                    className="px-2 py-1 text-[11px] border border-brand-gray rounded text-brand-black hover:bg-surface-muted"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      createEpicFromTemplateAtPosition(
                        epicInsertPrompt.templateId,
                        epicInsertPrompt.lessonNumberDraft,
                        epicInsertPrompt.groupId,
                        epicInsertPrompt.afterTaskId
                      )
                    }
                    className="px-2 py-1 text-[11px] bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 disabled:opacity-60"
                    disabled={!epicInsertPrompt.templateId}
                  >
                    Создать
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {segmentEditor &&
        createPortal(
          <div
            ref={segmentEditorRef}
            onMouseDown={stopMouseDown}
            className="absolute z-[1300] pointer-events-auto w-[300px] bg-white border border-brand-gray rounded-lg shadow-lg p-3"
            style={{
              top: segmentEditor.top,
              left: segmentEditor.left,
            }}
          >
            <div className="text-xs font-semibold text-brand-black mb-2">Редактирование сегмента</div>
            <div className="space-y-2">
              <label className="block">
                <span className="text-[10px] text-brand-black/60">Старт</span>
                <input
                  type="date"
                  value={segmentEditor.draftStartDate}
                  onChange={(event) =>
                    setSegmentEditor(prev =>
                      prev
                        ? {
                            ...prev,
                            draftStartDate: event.target.value,
                            error: null,
                          }
                        : prev
                    )
                  }
                  className="mt-1 w-full text-xs border border-brand-gray rounded px-2 py-1"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-brand-black/60">Часы загрузки (сегмент)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={segmentEditor.draftLoadHours}
                  onChange={(event) =>
                    setSegmentEditor(prev =>
                      prev
                        ? {
                            ...prev,
                            draftLoadHours: event.target.value,
                            error: null,
                          }
                        : prev
                    )
                  }
                  placeholder="например, 8"
                  className="mt-1 w-full text-xs border border-brand-gray rounded px-2 py-1"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-brand-black/60">Единицы задачи (сегмент)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={segmentEditor.draftUnitCount}
                  onChange={(event) =>
                    setSegmentEditor(prev =>
                      prev
                        ? {
                            ...prev,
                            draftUnitCount: event.target.value,
                            error: null,
                          }
                        : prev
                    )
                  }
                  placeholder="например, 2"
                  className="mt-1 w-full text-xs border border-brand-gray rounded px-2 py-1"
                />
              </label>
              {segmentEditor.error && (
                <div className="text-[10px] text-red-600">{segmentEditor.error}</div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSegmentEditor(null)}
                  className="px-2 py-1 text-[11px] border border-brand-gray rounded text-brand-black hover:bg-surface-muted"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={applySegmentEditorChanges}
                  className="px-2 py-1 text-[11px] bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Popup подтверждения удаления */}
      {taskToDelete && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Удалить задачу?
            </h3>
            <p className="text-sm text-brand-black/70 mb-2">
              Задача "{taskToDelete.name}".
            </p>
            {isTaskDeleteBackdated ? (
              <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                Удаление данных НЕОБРАТИМО. Подтверждаете удаление?
              </div>
            ) : (
              <div className="text-sm text-brand-black/70 mb-4">
                Подтверждаете удаление?
              </div>
            )}
            
            {/* Информация о подзадачах */}
            {taskToDelete.isParent && getChildrenCount(taskToDelete.id) > 0 && (
              <div className="bg-brand-yellow/10 border border-brand-yellow/30 rounded p-3 mb-4">
                <p className="text-sm text-brand-black font-medium mb-2">
                  ⚠️ Эта задача имеет {getChildrenCount(taskToDelete.id)} подзадач(и)
                </p>
                <p className="text-xs text-brand-black/70 mb-3">
                  Выберите действие:
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => deleteTask(taskToDelete.id, true)}
                    className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                  >
                    Удалить всё (задачу и все подзадачи)
                  </button>
                  <button
                    onClick={() => deleteTask(taskToDelete.id, false)}
                    className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
                  >
                    Сделать подзадачи корневыми
                  </button>
                  <button
                    onClick={() => setTaskToDelete(null)}
                    className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                  >
                    Отменить
                  </button>
                </div>
              </div>
            )}

            {/* Предупреждение о зависимостях */}
            {getDependentTasks(taskToDelete.id).length > 0 && (
              <p className="text-sm text-red-600 mb-4">
                ⚠️ Внимание: {getDependentTasks(taskToDelete.id).length} задач(и) зависят от этой задачи. 
                Зависимости будут автоматически удалены.
              </p>
            )}

            {/* Обычные кнопки для задач без подзадач */}
            {(!taskToDelete.isParent || getChildrenCount(taskToDelete.id) === 0) && (
              <div className="flex gap-3 justify-end mt-4">
                <button 
                  onClick={() => setTaskToDelete(null)} 
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors"
                >
                  Отменить
                </button>
                <button 
                  onClick={() => deleteTask(taskToDelete.id)} 
                  className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
                >
                  Удалить
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {groupDeletePrompt && (() => {
        const groupTaskCount = tasksData.filter(task => task.groupId === groupDeletePrompt.id).length;
        const availableGroups = groups
          .filter(item => item.id !== groupDeletePrompt.id)
          .sort((a, b) => a.order - b.order);
        const isDeleteAction = groupDeleteAction === "delete";
        const isUngroupAction = groupDeleteAction === "ungroup";
        const isMoveAction = groupDeleteAction === "move";
        const isMoveDisabled = availableGroups.length === 0;
        const confirmDisabled =
          (isDeleteAction && !groupDeleteConfirmChecked) ||
          (isMoveAction && (isMoveDisabled || !groupDeleteTargetId));
        const confirmLabel = isDeleteAction
          ? "Удалить группу"
          : isUngroupAction
          ? "Вынести задачи"
          : "Переместить задачи";
        const confirmClassName = isDeleteAction
          ? "px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
          : "px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors";
        const ungroupPreviewName = `Без группы — ${formatShortDateWithYear(new Date())}`;

        return (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 shadow-xl max-w-md w-full">
              <h3 className="text-lg font-semibold text-brand-black mb-2">
                Удалить группу?
              </h3>
              <p className="text-sm text-brand-black/70 mb-3">
                Группа "{groupDeletePrompt.name}". Внутри {groupTaskCount} задач(и).
              </p>

              <div className="flex flex-col gap-2 mb-4">
                <label className="flex items-start gap-2 text-sm text-brand-black/80">
                  <input
                    type="radio"
                    name="group-delete-action"
                    checked={isDeleteAction}
                    onChange={() => {
                      setGroupDeleteAction("delete");
                      setGroupDeleteConfirmChecked(false);
                    }}
                    className="mt-0.5"
                  />
                  <span>Удалить группу и задачи</span>
                </label>
                <label className="flex items-start gap-2 text-sm text-brand-black/80">
                  <input
                    type="radio"
                    name="group-delete-action"
                    checked={isUngroupAction}
                    onChange={() => {
                      setGroupDeleteAction("ungroup");
                    }}
                    className="mt-0.5"
                  />
                  <span>Вынести из группы (создать новую)</span>
                </label>
                <label className="flex items-start gap-2 text-sm text-brand-black/80">
                  <input
                    type="radio"
                    name="group-delete-action"
                    checked={isMoveAction}
                    onChange={() => {
                      setGroupDeleteAction("move");
                      setGroupDeleteTargetId(availableGroups[0]?.id ?? "");
                    }}
                    className="mt-0.5"
                  />
                  <span>Переместить в другую группу</span>
                </label>
              </div>

              {isDeleteAction && (
                <div className="bg-red-50 border border-red-200 rounded p-3 mb-4">
                  <p className="text-xs text-red-600 mb-3">
                    Удаление необратимо. Данные восстановить нельзя.
                  </p>
                  <label className="flex items-start gap-2 text-xs text-brand-black/80">
                    <input
                      type="checkbox"
                      checked={groupDeleteConfirmChecked}
                      onChange={(e) => setGroupDeleteConfirmChecked(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>Понимаю, восстановить данные невозможно</span>
                  </label>
                </div>
              )}

              {isUngroupAction && (
                <div className="bg-brand-yellow/10 border border-brand-yellow/30 rounded p-3 mb-4 text-xs text-brand-black/70">
                  Будет создана новая группа "{ungroupPreviewName}" и все задачи будут перенесены туда.
                </div>
              )}

              {isMoveAction && (
                <div className="mb-4">
                  <label className="text-xs text-brand-black/60 mb-1 block">Выберите группу:</label>
                  {isMoveDisabled ? (
                    <div className="text-xs text-red-600">
                      Нет доступных групп для переноса.
                    </div>
                  ) : (
                    <select
                      value={groupDeleteTargetId}
                      onChange={(e) => setGroupDeleteTargetId(e.target.value)}
                      className="w-full h-8 px-2 text-xs border border-brand-gray rounded-md bg-white text-brand-black/80 focus:outline-none focus:border-brand-yellow"
                    >
                      {availableGroups.map(group => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex gap-3 justify-end">
                <button
                  onClick={closeGroupDeletePrompt}
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors"
                >
                  Отменить
                </button>
                <button
                  onClick={confirmGroupDelete}
                  disabled={confirmDisabled}
                  className={`${confirmClassName} ${confirmDisabled ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  {confirmLabel}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Popup блокировки переноса */}
      {moveBlockedInfo && moveBlockedTask && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Нельзя переместить задачу
            </h3>
            <p className="text-sm text-brand-black/70 mb-3">
              Задача "{moveBlockedTask.name}" не может быть перенесена на более раннюю дату.
            </p>
            <div className="bg-red-50 border border-red-200 rounded p-3 mb-4">
              <div className="text-[11px] font-semibold text-red-600 mb-2">Причины:</div>
              <ul className="text-[10px] text-brand-black/80 space-y-1">
                {moveBlockedInfo.reasons.map((violation, index) => (
                  <li key={`move-block-${index}`}>{formatViolationText(violation)}</li>
                ))}
              </ul>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setMoveBlockedInfo(null)}
                className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup предупреждения о перегрузке ресурса */}
      {resourceOverloadWarning && (() => {
        const warningTask = tasksById.get(resourceOverloadWarning.taskId) || tasksData.find(t => t.id === resourceOverloadWarning.taskId);
        if (!warningTask) return null;
        return (
          <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
              <h3 className="text-lg font-semibold text-brand-black mb-2 flex items-center gap-2">
                <svg className="w-5 h-5 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                Предупреждение о перегрузке
              </h3>
              <p className="text-sm text-brand-black/70 mb-3">
                Задача "{warningTask.name}" будет перенесена на дату, когда у исполнителей недостаточно свободного времени.
              </p>
              <div className="bg-amber-50 border border-amber-200 rounded p-3 mb-4">
                <div className="text-[11px] font-semibold text-amber-700 mb-2">Загрузка сотрудников:</div>
                <ul className="text-[11px] text-brand-black/80 space-y-1.5">
                  {resourceOverloadWarning.details.map((detail, index) => (
                    <li key={`overload-${index}`} className="flex justify-between items-center">
                      <span>{detail.name}</span>
                      <span className="text-amber-700 font-medium">
                        Нужно: {detail.requiredHours}ч, доступно: {detail.availableHours}ч
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setResourceOverloadWarning(null)}
                  className="px-4 py-2 border border-brand-gray rounded hover:bg-surface-soft transition-colors text-sm"
                >
                  Отмена
                </button>
                <button
                  onClick={() => {
                    // Применяем изменения несмотря на предупреждение
                    updateTaskTiming(resourceOverloadWarning.taskId, resourceOverloadWarning.pendingChanges);
                    setResourceOverloadWarning(null);
                  }}
                  className="px-4 py-2 bg-amber-500 text-white rounded hover:bg-amber-600 transition-colors text-sm"
                >
                  Всё равно переместить
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Popup пересечения сегментов */}
      {segmentOverlapPrompt && segmentOverlapTask && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Сегменты пересекаются
            </h3>
            <p className="text-sm text-brand-black/70 mb-4">
              Сегмент задачи "{segmentOverlapTask.name}" пересёкся с последующими сегментами. Что сделать?
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  const shiftedSegments = segmentOverlapPrompt.proposedSegments.map((segment, index) => {
                    if (index <= segmentOverlapPrompt.movedIndex) return segment;
                    return {
                      ...segment,
                      startDate: addCalendarDays(segment.startDate, segmentOverlapPrompt.deltaDays),
                    };
                  });
                  updateTaskSegments(segmentOverlapPrompt.taskId, shiftedSegments);
                  setSegmentOverlapPrompt(null);
                  setSegmentDragPreview(null);
                }}
                className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
              >
                Сместить последующие (сохранить интервалы)
              </button>
              <button
                onClick={() => {
                  const mergedSegments = mergeOverlappingSegmentsFromIndex(
                    segmentOverlapPrompt.proposedSegments,
                    segmentOverlapPrompt.movedIndex,
                    segmentOverlapTask.manualWorkingDates ?? []
                  );
                  updateTaskSegments(segmentOverlapPrompt.taskId, mergedSegments);
                  setSegmentOverlapPrompt(null);
                  setSegmentDragPreview(null);
                }}
                className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
              >
                Склеить пересекающиеся сегменты
              </button>
              <button
                onClick={() => {
                  setSegmentOverlapPrompt(null);
                  setSegmentDragPreview(null);
                }}
                className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
              >
                Отменить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup неисправимых ошибок расписания сценария */}
      {scenarioUnfixableErrors.length > 0 && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-lg">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Ошибки расчёта расписания
            </h3>
            <p className="text-sm text-brand-black/70 mb-3">
              При расчёте расписания обнаружены ошибки, которые не удалось исправить автоматически:
            </p>
            <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 max-h-[300px] overflow-y-auto">
              <ul className="text-[11px] text-brand-black/80 space-y-2">
                {scenarioUnfixableErrors.map((error, index) => {
                  const taskType = taskTypes.find(
                    tt => tt.id === scenarioLines.find(l => l.id === error.lineId)?.taskTypeId
                  );
                  const taskName = taskType?.name || error.lineId;
                  return (
                    <li key={`schedule-error-${index}`} className="flex items-start gap-2">
                      <span className="text-red-500 mt-0.5">•</span>
                      <div>
                        <span className="font-medium">{taskName}</span>
                        {error.unitIndex !== undefined && (
                          <span className="text-brand-black/50 ml-1">(unit {error.unitIndex + 1})</span>
                        )}
                        <p className="text-brand-black/60 mt-0.5">{error.message}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setScenarioUnfixableErrors([])}
                className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup выбора переноса цепочки */}
      {chainMovePrompt && chainMoveTask && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Есть зависимые задачи
            </h3>
            <p className="text-sm text-brand-black/70 mb-4">
              От задачи "{chainMoveTask.name}" зависят другие задачи. Что сделать?
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => confirmChainMove(false)}
                className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
              >
                Переместить только эту задачу
              </button>
              <button
                onClick={() => confirmChainMove(true)}
                className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
              >
                Переместить всю цепочку
              </button>
              <button
                onClick={() => setChainMovePrompt(null)}
                className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
              >
                Отменить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup подтверждения переноса сценария в проект */}
      {scenarioToProjectConfirm && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md w-full">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Перенос сценария в проект
            </h3>
            <p className="text-sm text-brand-black/70 mb-3">
              Сценарий: <span className="font-medium">{scenarioToProjectConfirm.scenarioName}</span>
            </p>

            <div className="bg-red-50 border border-red-200 rounded p-3 mb-4">
              <p className="text-xs text-red-600 mb-3">
                <strong>Внимание!</strong> Перенос сценария полностью заменит все существующие задачи в проекте.
                Это действие необратимо.
              </p>
              <label className="flex items-start gap-2 text-xs text-brand-black/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scenarioToProjectConfirmChecked}
                  onChange={(e) => setScenarioToProjectConfirmChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Понимаю, что все текущие задачи будут заменены</span>
              </label>
            </div>

            <div className="flex gap-3 justify-end">
              <button
                onClick={cancelScenarioToProjectConvert}
                className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors"
              >
                Отменить
              </button>
              <button
                onClick={confirmScenarioToProject}
                disabled={!scenarioToProjectConfirmChecked}
                className={`px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors ${
                  !scenarioToProjectConfirmChecked ? "opacity-50 cursor-not-allowed" : ""
                }`}
              >
                Подтвердить перенос
              </button>
            </div>
          </div>
        </div>
      )}

      {scenarioOptimizerDialog && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div className="w-full max-w-3xl rounded-lg border border-brand-gray bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-brand-black">
                  Оптимизация сценария: {scenarioOptimizerDialog.scenarioName}
                </h3>
                <p className="text-[10px] text-brand-black/60">
                  Режим: бюджет, срок или баланс бюджета и срока.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScenarioOptimizerDialog(null)}
                className="px-2 py-1 text-[10px] rounded border border-brand-gray bg-white text-brand-black hover:bg-surface-muted"
              >
                Закрыть
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {([
                { mode: "duration", label: "По сроку" },
                { mode: "budget", label: "По бюджету" },
                { mode: "balance", label: "Баланс" },
              ] as Array<{ mode: ScenarioOptimizationMode; label: string }>).map(item => (
                <button
                  key={`optimizer-mode-${item.mode}`}
                  type="button"
                  onClick={() => runScenarioOptimizer(item.mode)}
                  disabled={scenarioOptimizerLoading}
                  className={`px-2 py-1 text-[10px] rounded border transition-colors ${
                    scenarioOptimizerDialog.mode === item.mode
                      ? "border-brand-black bg-brand-black text-white"
                      : "border-brand-gray bg-white text-brand-black hover:bg-accent-soft"
                  } ${scenarioOptimizerLoading ? "opacity-60 cursor-wait" : ""}`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {scenarioOptimizerLoading && (
              <div className="mt-3 text-[11px] text-brand-black/60">
                Выполняю математический расчет оптимизации…
              </div>
            )}

            {scenarioOptimizerDialog.error && (
              <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-600">
                {scenarioOptimizerDialog.error}
              </div>
            )}

            {scenarioOptimizerDialog.result && (() => {
              const result = scenarioOptimizerDialog.result;
              const durationDelta = result.after.durationDays - result.before.durationDays;
              const budgetDelta = result.after.totalBudget - result.before.totalBudget;
              const costPerPercentDelta = result.after.costPerPercent - result.before.costPerPercent;
              return (
                <div className="mt-3 space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded border border-brand-gray/70 bg-surface-muted/35 p-3">
                      <h4 className="text-[11px] font-semibold text-brand-black">До</h4>
                      <div className="mt-2 space-y-1 text-[11px] text-brand-black/80">
                        <div>Финиш: {formatShortDateWithYear(result.before.finishDate)}</div>
                        <div>Раб. дни: {result.before.durationDays}</div>
                        <div>Бюджет: {formatMoney(result.before.totalBudget)}</div>
                        <div>Стоимость 1%: {formatMoney(result.before.costPerPercent)}</div>
                      </div>
                    </div>
                    <div className="rounded border border-brand-gray/70 bg-white p-3">
                      <h4 className="text-[11px] font-semibold text-brand-black">После</h4>
                      <div className="mt-2 space-y-1 text-[11px] text-brand-black/80">
                        <div>Финиш: {formatShortDateWithYear(result.after.finishDate)}</div>
                        <div>
                          Раб. дни: {result.after.durationDays}{" "}
                          <span className={getComparisonDeltaClassName(durationDelta)}>
                            ({formatComparisonDaysDelta(durationDelta)})
                          </span>
                        </div>
                        <div>
                          Бюджет: {formatMoney(result.after.totalBudget)}{" "}
                          <span className={getComparisonDeltaClassName(budgetDelta)}>
                            ({formatComparisonMoneyDelta(budgetDelta)})
                          </span>
                        </div>
                        <div>
                          Стоимость 1%: {formatMoney(result.after.costPerPercent)}{" "}
                          <span className={getComparisonDeltaClassName(costPerPercentDelta)}>
                            ({formatComparisonMoneyDelta(costPerPercentDelta)})
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded border border-brand-gray/70 bg-white p-3">
                    <h4 className="text-[11px] font-semibold text-brand-black">
                      Рекомендации ({result.actions.length})
                    </h4>
                    {result.actions.length === 0 ? (
                      <div className="mt-2 text-[10px] text-brand-black/60">
                        Улучшения не найдены в рамках текущих лимитов.
                      </div>
                    ) : (
                      <ul className="mt-2 space-y-1 text-[11px] text-brand-black/80">
                        {result.actions.map((action, index) => (
                          <li key={`optimizer-action-${index}`}>• {formatOptimizationAction(action)}</li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-3 rounded border border-brand-yellow/40 bg-brand-yellow/10 px-2 py-2 text-[10px] text-brand-black/70">
                      {result.v1LimitNote}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScenarioOptimizerDialog(null)}
                className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={applyScenarioOptimization}
                disabled={
                  scenarioOptimizerLoading ||
                  !scenarioOptimizerDialog.result ||
                  scenarioOptimizerDialog.result.actions.length === 0
                }
                className={`px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold ${
                  scenarioOptimizerLoading ||
                  !scenarioOptimizerDialog.result ||
                  scenarioOptimizerDialog.result.actions.length === 0
                    ? "opacity-50 cursor-not-allowed"
                    : "hover:bg-brand-yellow/80"
                }`}
              >
                Применить
              </button>
            </div>
          </div>
        </div>
      )}

      {crewHistoryConfirm && (() => {
        const deleteEntryDate = crewHistoryEntry
          ? getCrewEntryDate(crewHistoryEntry, crewHistoryConfirm.kind)
          : null;
        const isDeleteBackdated = deleteEntryDate ? isDateBeforeToday(deleteEntryDate) : false;
        return (
          <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
              <h3 className="text-lg font-semibold text-brand-black mb-2">
                {crewHistoryConfirm.mode === "delete"
                  ? "Удаление записи"
                  : crewHistoryConfirm.mode === "create"
                  ? "Подтверждение добавления"
                  : "Подтверждение изменения"}
              </h3>
              <p className="text-sm text-brand-black/70 mb-3">
                {(() => {
                  const kindLabel =
                    crewHistoryConfirm.kind === "rate"
                      ? "ставки"
                      : crewHistoryConfirm.kind === "load"
                      ? "загрузки"
                      : "выплаты";
                  const resourceName = getResourceNameById(crewHistoryConfirm.resourceId);
                  const entryDate = crewHistoryEntry
                    ? formatShortDateWithYear(
                        crewHistoryConfirm.kind === "payment"
                          ? (crewHistoryEntry as ResourcePayment).date
                          : (crewHistoryEntry as ResourceRateEntry | ResourceLoadEntry).effectiveDate
                      )
                    : crewHistoryConfirm.updates
                    ? formatShortDateWithYear(
                        crewHistoryConfirm.kind === "payment"
                          ? (crewHistoryConfirm.updates as Partial<ResourcePayment>).date || new Date()
                          : (crewHistoryConfirm.updates as Partial<ResourceRateEntry | ResourceLoadEntry>)
                              .effectiveDate || new Date()
                      )
                    : "—";
                  return `${crewHistoryConfirm.mode === "create" ? "Новая запись" : "Запись"} ${kindLabel}: ${resourceName}, дата ${entryDate}.`;
                })()}
              </p>
              {crewHistoryConfirm.mode !== "delete" && crewHistoryConfirm.isBackdated && (
                <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                  {crewHistoryConfirm.mode === "create"
                    ? "Добавление задним числом повлияет на расчёты. Подтверждаете добавление?"
                    : "Изменение задним числом повлияет на расчёты. Подтверждаете изменение?"}
                </div>
              )}
              {crewHistoryConfirm.mode === "delete" && (
                isDeleteBackdated ? (
                  <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                    Удаление данных НЕОБРАТИМО. Подтверждаете удаление?
                  </div>
                ) : (
                  <div className="text-sm text-brand-black/70 mb-4">
                    Подтверждаете удаление?
                  </div>
                )
              )}
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setCrewHistoryConfirm(null)}
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                >
                  Отмена
                </button>
                <button
                  onClick={confirmCrewHistoryChange}
                  className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
                >
                  Подтвердить
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Модальное окно подтверждения для сценариев удалено - сценарии используют каталог проекта */}

      {resourceDeletePrompt && (() => {
        const resource = resources.find(item => item.id === resourceDeletePrompt.resourceId);
        if (!resource) return null;
        const summary = getResourceUsageSummary(resource.id);
        const assignedNames = Array.from(new Set(summary.assignedTasks.map(task => task.name)));
        const completedNames = Array.from(new Set(summary.completedTasks.map(task => task.name)));
        const hasData =
          assignedNames.length > 0 ||
          completedNames.length > 0 ||
          summary.actualHours > 0 ||
          summary.paymentTotal > 0;
        const isActive = resource.isActive !== false;
        return (
          <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 shadow-xl max-w-lg">
              <h3 className="text-lg font-semibold text-brand-black mb-2">
                Удаление сотрудника
              </h3>
              <p className="text-sm text-brand-black/70 mb-3">
                {resource.firstName} {resource.lastName}
              </p>

              {!hasData && (
                <div className="text-sm text-brand-black/70 mb-4">
                  Сотрудник еще не был задействован в проекте. Подтверждаете удаление?
                </div>
              )}

              {hasData && (
                <div className="space-y-3 mb-4 text-xs text-brand-black/70">
                  {assignedNames.length > 0 && (
                    <div>
                      <div className="font-semibold text-brand-black">
                        Назначенные задачи ({assignedNames.length})
                      </div>
                      <div className="text-[11px]">{assignedNames.join(", ")}</div>
                    </div>
                  )}
                  {completedNames.length > 0 && (
                    <div>
                      <div className="font-semibold text-brand-black">
                        Выполненные задачи ({completedNames.length})
                      </div>
                      <div className="text-[11px]">{completedNames.join(", ")}</div>
                    </div>
                  )}
                  {summary.actualHours > 0 && (
                    <div>
                      <div className="font-semibold text-brand-black">Потрачено времени</div>
                      <div className="text-[11px]">{formatHoursValue(summary.actualHours)} ч</div>
                    </div>
                  )}
                  {summary.paymentTotal > 0 && (
                    <div>
                      <div className="font-semibold text-brand-black">
                        Выплачено ({summary.payments.length})
                      </div>
                      <div className="text-[11px]">{formatMoney(summary.paymentTotal)}</div>
                    </div>
                  )}
                </div>
              )}

              {hasData && !isActive && (
                <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                  Удаление данных НЕОБРАТИМО. Подтверждаете удаление?
                </div>
              )}

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setResourceDeletePrompt(null)}
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                >
                  Отмена
                </button>
                {!hasData && (
                  <button
                    onClick={() => confirmResourceDeletion(resource.id)}
                    className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                  >
                    Удалить
                  </button>
                )}
                {hasData && isActive && (
                  <button
                    onClick={() => deactivateResource(resource.id)}
                    className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
                  >
                    Деактивировать
                  </button>
                )}
                {hasData && !isActive && (
                  <button
                    onClick={() => confirmResourceDeletion(resource.id)}
                    className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                  >
                    Удалить
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Модальное окно удаления сотрудника из сценария удалено - сценарии используют каталог проекта */}

      {serviceExpenseDeletePrompt && (() => {
        const expense = serviceExpenses.find(item => item.id === serviceExpenseDeletePrompt.expenseId);
        if (!expense) return null;
        const isBackdated = isDateBeforeToday(expense.date);
        const kindLabel = expense.kind === "plan" ? "План" : "Факт";
        return (
          <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
              <h3 className="text-lg font-semibold text-brand-black mb-2">
                Удаление расхода
              </h3>
              <p className="text-sm text-brand-black/70 mb-1">{expense.name}</p>
              <p className="text-xs text-brand-black/50 mb-4">
                {formatShortDateWithYear(expense.date)} · {kindLabel}
              </p>
              {isBackdated ? (
                <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                  Удаление данных НЕОБРАТИМО. Подтверждаете удаление?
                </div>
              ) : (
                <div className="text-sm text-brand-black/70 mb-4">
                  Подтверждаете удаление?
                </div>
              )}
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setServiceExpenseDeletePrompt(null)}
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                >
                  Отмена
                </button>
                <button
                  onClick={() => {
                    deleteServiceExpense(expense.id);
                    setServiceExpenseDeletePrompt(null);
                  }}
                  className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                >
                  Удалить
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {calendarExceptionDeletePrompt && (() => {
        const calendar = resourceCalendars.find(
          item => item.resourceId === calendarExceptionDeletePrompt.resourceId
        );
        const exception = calendar?.exceptions.find(
          item => item.id === calendarExceptionDeletePrompt.exceptionId
        );
        if (!exception) return null;
        const startTime = normalizeDate(exception.startDate).getTime();
        const endTime = normalizeDate(exception.endDate).getTime();
        const earliestDate = startTime <= endTime ? exception.startDate : exception.endDate;
        const isBackdated = isDateBeforeToday(earliestDate);
        const typeLabel =
          exception.type === "vacation"
            ? "Отпуск"
            : exception.type === "sick"
            ? "Больничный"
            : "Отгул";
        const resourceName = getResourceNameById(calendarExceptionDeletePrompt.resourceId);
        return (
          <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
              <h3 className="text-lg font-semibold text-brand-black mb-2">
                Удаление отсутствия
              </h3>
              <p className="text-sm text-brand-black/70 mb-1">{resourceName}</p>
              <p className="text-xs text-brand-black/50 mb-4">
                {typeLabel} · {formatShortDateWithYear(exception.startDate)} —{" "}
                {formatShortDateWithYear(exception.endDate)}
              </p>
              {isBackdated ? (
                <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                  Удаление данных НЕОБРАТИМО. Подтверждаете удаление?
                </div>
              ) : (
                <div className="text-sm text-brand-black/70 mb-4">
                  Подтверждаете удаление?
                </div>
              )}
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setCalendarExceptionDeletePrompt(null)}
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                >
                  Отмена
                </button>
                <button
                  onClick={() => {
                    deleteCalendarException(
                      calendarExceptionDeletePrompt.resourceId,
                      calendarExceptionDeletePrompt.exceptionId
                    );
                    setCalendarExceptionDeletePrompt(null);
                  }}
                  className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                >
                  Удалить
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Модальное окно удаления исключения календаря сценария удалено - сценарии используют каталог проекта */}

      {timeDoctorPreview && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl w-full max-w-5xl max-h-[80vh] overflow-hidden flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-brand-black">Импорт Time Doctor</h3>
                <p className="text-xs text-brand-black/60">Файл: {timeDoctorPreview.fileName}</p>
              </div>
              <div className="text-[10px] text-brand-black/60 text-right space-y-1">
                <div>Шаг {timeDoctorStepLabel}</div>
                {timeDoctorImportStep === "tasks" ? (
                  <div>
                    Добавлено: {timeDoctorPreview.added.length}, пропущено: {timeDoctorPreview.skipped.length}
                  </div>
                ) : timeDoctorImportStep === "staff" ? (
                  <div>Новых сотрудников: {timeDoctorPreview.newResources.length}</div>
                ) : (
                  <div>Завершённые задачи: {timeDoctorPreview.completedConflicts.length}</div>
                )}
              </div>
            </div>

            {timeDoctorImportStep === "tasks" && (
              <>
                {timeDoctorPreview.completedConflicts.length > 0 && (
                  <div className="border border-yellow-200 bg-yellow-50 text-yellow-700 text-[11px] rounded-md px-3 py-2">
                    Есть завершённые задачи с новыми часами. После проверки списка откроется шаг выбора действия.
                  </div>
                )}
                {timeDoctorPreview.newResources.length > 0 && (
                  <div className="border border-brand-gray rounded-md overflow-hidden">
                    <div className="px-3 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                      Новые сотрудники ({timeDoctorPreview.newResources.length})
                    </div>
                    <div className="px-3 py-2 space-y-2 text-[11px] max-h-[200px] overflow-auto">
                      {timeDoctorPreview.newResources.map(resource => (
                        <div key={resource.id} className="border border-brand-gray/60 rounded p-2">
                          <div className="text-[10px] text-brand-black/60 mb-2">
                            TD имя: {resource.sourceName}
                          </div>
                          <div className="grid grid-cols-7 gap-2">
                            <input
                              type="text"
                              value={resource.firstName}
                              onChange={(e) => updateTimeDoctorNewResource(resource.id, { firstName: e.target.value })}
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="Имя"
                            />
                            <input
                              type="text"
                              value={resource.lastName}
                              onChange={(e) => updateTimeDoctorNewResource(resource.id, { lastName: e.target.value })}
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="Фамилия"
                            />
                            <input
                              type="text"
                              value={resource.nickname}
                              onChange={(e) => updateTimeDoctorNewResource(resource.id, { nickname: e.target.value })}
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="TD ник"
                            />
                            <input
                              type="number"
                              min="0"
                              step="50"
                              value={resource.hourlyRate}
                              onChange={(e) =>
                                updateTimeDoctorNewResource(resource.id, { hourlyRate: Number(e.target.value) || 0 })
                              }
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="Ставка"
                            />
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={resource.maxUnits}
                              onChange={(e) =>
                                updateTimeDoctorNewResource(resource.id, { maxUnits: Number(e.target.value) || 0 })
                              }
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="ч/нед"
                            />
                            <select
                              value={resource.roleId || ""}
                              onChange={(e) =>
                                updateTimeDoctorNewResource(resource.id, { roleId: e.target.value || null })
                              }
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                            >
                              <option value="">Без роли</option>
                              {roles
                                .slice()
                                .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                                .map(role => (
                                  <option key={role.id} value={role.id}>
                                    {role.name}
                                  </option>
                                ))}
                            </select>
                            <input
                              type="color"
                              value={resource.color}
                              onChange={(e) => updateTimeDoctorNewResource(resource.id, { color: e.target.value })}
                              className="h-[30px] w-full rounded border border-brand-gray"
                              title="Цвет"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 overflow-hidden">
                  <div className="border border-brand-gray rounded-md overflow-hidden flex flex-col">
                    <div className="px-3 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                      Будут добавлены ({timeDoctorPreview.added.length})
                    </div>
                    <div className="px-3 py-2 space-y-2 overflow-auto text-[11px]">
                      {timeDoctorPreview.added.length === 0 && (
                        <div className="text-brand-black/40">Нет задач для добавления</div>
                      )}
                      {timeDoctorPreview.added.map(item => {
                        const mappedResource = timeDoctorNewResourceById.get(item.resourceId);
                        const resourceLabel =
                          mappedResource
                            ? `${mappedResource.firstName} ${mappedResource.lastName}`.trim() || mappedResource.nickname
                            : item.resourceName;
                        const sortedDates = [...item.dateKeys].sort();
                        const dateLabel =
                          sortedDates.length > 1
                            ? `${formatDateKeyForDisplay(sortedDates[0])} – ${formatDateKeyForDisplay(
                                sortedDates[sortedDates.length - 1]
                              )}`
                            : formatDateKeyForDisplay(sortedDates[0]);
                        return (
                          <div key={item.key} className="border border-brand-gray/60 rounded p-2">
                            <div className="text-brand-black font-semibold">
                              {item.taskName} — {resourceLabel}
                            </div>
                            <div className="text-brand-black/70">
                              {item.action === "create" ? "Создание" : "Обновление"} • Группа: {item.groupName}
                            </div>
                            <div className="text-brand-black/60">
                              {item.dateKeys.length} дн • {formatHoursValue(item.totalHours)} ч • {dateLabel}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border border-brand-gray rounded-md overflow-hidden flex flex-col">
                    <div className="px-3 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                      Не будут добавлены ({timeDoctorPreview.skipped.length})
                    </div>
                    <div className="px-3 py-2 space-y-2 overflow-auto text-[11px]">
                      {timeDoctorPreview.skipped.length === 0 && (
                        <div className="text-brand-black/40">Ошибок нет</div>
                      )}
                      {timeDoctorSkippedGroups.map(group => {
                        const isOpen = Boolean(timeDoctorSkippedOpenReasons[group.reason]);
                        return (
                          <div key={group.reason} className="border border-brand-gray/60 rounded">
                            <button
                              type="button"
                              onClick={() => toggleTimeDoctorSkippedReason(group.reason)}
                              className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left hover:bg-surface-muted transition-colors"
                            >
                              <div className="flex items-center gap-2">
                                {isOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-brand-black/60" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-brand-black/60" />
                                )}
                                <span className="text-brand-black font-semibold">{group.reason}</span>
                              </div>
                              <span className="text-[10px] text-brand-black/50">{group.items.length}</span>
                            </button>
                            {isOpen && (
                              <div className="px-2 pb-2 space-y-2">
                                {group.items.map((item, index) => (
                                  <div
                                    key={`${item.taskName}-${item.resourceName}-${index}`}
                                    className="border border-brand-gray/60 rounded p-2"
                                  >
                                    <div className="text-brand-black font-semibold">
                                      {item.taskName} — {item.resourceName}
                                    </div>
                                    <div className="text-brand-black/60">
                                      {item.date} • {item.hours}
                                    </div>
                                    <div className="text-red-600">{item.reason}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2 border-t border-brand-gray/60">
                  <button
                    onClick={cancelTimeDoctorImport}
                    className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                  >
                    Отменить
                  </button>
                  <button
                    onClick={confirmTimeDoctorTasks}
                    className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
                  >
                    Подтвердить задачи
                  </button>
                </div>
              </>
            )}

            {timeDoctorImportStep === "staff" && (
              <div className="space-y-3 text-[11px]">
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                    Сверка сотрудников ({timeDoctorPreview.newResources.length})
                  </div>
                  <div className="px-3 py-2 space-y-2 max-h-[420px] overflow-auto">
                    {timeDoctorPreview.newResources.length === 0 && (
                      <div className="text-brand-black/40">Нет сотрудников для сверки</div>
                    )}
                    {timeDoctorPreview.newResources.map(resource => {
                      const matchedResource = resource.matchedResourceId
                        ? resourceById.get(resource.matchedResourceId) || null
                        : null;
                      const candidateIds = new Set(resource.matchCandidates.map(candidate => candidate.id));
                      const nicknameAction = resource.nicknameAction;
                      return (
                        <div key={resource.id} className="border border-brand-gray/60 rounded p-2">
                          <div className="text-[10px] text-brand-black/60 mb-2">
                            TD ник: {resource.sourceName}
                          </div>
                          <div className="grid grid-cols-6 gap-2 items-start">
                            <div className="col-span-2">
                              <div className="text-[10px] text-brand-black/60 mb-1">Сопоставление</div>
                              <select
                                value={resource.matchedResourceId ?? ""}
                                onChange={(e) => {
                                  const nextMatchedId = e.target.value || null;
                                  const nextMatched = nextMatchedId ? resourceById.get(nextMatchedId) || null : null;
                                  const nextNicknameAction =
                                    nextMatched && (nextMatched.nickname || "").trim().length > 0 ? "keep" : "update";
                                  updateTimeDoctorNewResource(resource.id, {
                                    matchedResourceId: nextMatchedId,
                                    nicknameAction: nextMatchedId ? nextNicknameAction : "update",
                                  });
                                }}
                                className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                              >
                                <option value="">Создать нового</option>
                                {resource.matchCandidates.map(candidate => (
                                  <option key={candidate.id} value={candidate.id}>
                                    {candidate.label}{candidate.kind === "similar" ? " (похоже)" : ""}
                                  </option>
                                ))}
                                {sortedResources
                                  .filter(existingResource => !candidateIds.has(existingResource.id))
                                  .map(existingResource => (
                                    <option key={existingResource.id} value={existingResource.id}>
                                      {getResourceDisplayName(existingResource)}
                                    </option>
                                  ))}
                              </select>
                              {resource.matchCandidates.length === 0 && (
                                <div className="text-[10px] text-brand-black/40 mt-1">
                                  Похожих нет — выберите сотрудника вручную или создайте нового.
                                </div>
                              )}
                            </div>
                            <div className="col-span-2">
                              <div className="text-[10px] text-brand-black/60 mb-1">Будет создан</div>
                              <div className="text-[11px] text-brand-black">
                                {resource.firstName} {resource.lastName}
                              </div>
                              <div className="text-[10px] text-brand-black/60">
                                Ник: {resource.nickname || "—"}
                              </div>
                            </div>
                            <div className="col-span-2 space-y-1">
                              {matchedResource ? (
                                <>
                                  <div className="text-[10px] text-brand-black/60">Текущий сотрудник</div>
                                  <div className="text-[11px] text-brand-black">{getResourceDisplayName(matchedResource)}</div>
                                  <div className="text-[10px] text-brand-black/60">
                                    Ник: {matchedResource.nickname || "—"}
                                  </div>
                                  <div className="text-[10px] text-brand-black/60 mt-1">Никнейм</div>
                                  <label className="flex items-center gap-1 text-[10px]">
                                    <input
                                      type="radio"
                                      name={`td-nick-${resource.id}`}
                                      checked={nicknameAction === "update"}
                                      onChange={() => updateTimeDoctorNewResource(resource.id, { nicknameAction: "update" })}
                                    />
                                    Обновить из TD
                                  </label>
                                  <label className="flex items-center gap-1 text-[10px]">
                                    <input
                                      type="radio"
                                      name={`td-nick-${resource.id}`}
                                      checked={nicknameAction === "keep"}
                                      onChange={() => updateTimeDoctorNewResource(resource.id, { nicknameAction: "keep" })}
                                    />
                                    Оставить прежний
                                  </label>
                                </>
                              ) : (
                                <div className="text-[10px] text-brand-black/60">
                                  Будет создан новый сотрудник с данными из TD.
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2 border-t border-brand-gray/60">
                  <button
                    onClick={() => setTimeDoctorImportStep("tasks")}
                    className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                  >
                    Назад
                  </button>
                  <button
                    onClick={confirmTimeDoctorStaff}
                    className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
                  >
                    Подтвердить сотрудников
                  </button>
                </div>
              </div>
            )}

            {timeDoctorImportStep === "resolve" && (
              <div className="space-y-3 text-[11px]">
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                    Завершённые задачи ({timeDoctorPreview.completedConflicts.length})
                  </div>
                  <div className="px-3 py-2 space-y-2 max-h-[420px] overflow-auto">
                    {timeDoctorPreview.completedConflicts.length === 0 && (
                      <div className="text-brand-black/40">Нет задач для сверки</div>
                    )}
                    {timeDoctorPreview.completedConflicts.map(conflict => {
                      const mappedResource = timeDoctorNewResourceById.get(conflict.resourceId);
                      const matchedResource = mappedResource?.matchedResourceId
                        ? resourceById.get(mappedResource.matchedResourceId) || null
                        : null;
                      const resourceLabel = matchedResource
                        ? getResourceDisplayName(matchedResource)
                        : mappedResource
                        ? `${mappedResource.firstName} ${mappedResource.lastName}`.trim() || mappedResource.nickname
                        : conflict.resourceName;
                      const sortedDates = [...conflict.dateKeys].sort();
                      const dateLabel =
                        sortedDates.length === 0
                          ? "—"
                          : sortedDates.length > 1
                          ? `${formatDateKeyForDisplay(sortedDates[0])} – ${formatDateKeyForDisplay(
                              sortedDates[sortedDates.length - 1]
                            )}`
                          : formatDateKeyForDisplay(sortedDates[0]);
                      return (
                        <div key={conflict.key} className="border border-brand-gray/60 rounded p-2">
                          <div className="text-brand-black font-semibold">
                            {conflict.taskName} — {resourceLabel}
                          </div>
                          <div className="text-brand-black/70">
                            Группа: {conflict.groupName}
                          </div>
                          <div className="text-brand-black/60">
                            {conflict.dateKeys.length} дн • {formatHoursValue(conflict.totalHours)} ч • {dateLabel}
                          </div>
                          <div className="mt-2">
                            <select
                              value={conflict.resolution}
                              onChange={(event) =>
                                updateTimeDoctorConflictResolution(
                                  conflict.key,
                                  event.target.value as TimeDoctorCompletedResolution
                                )
                              }
                              className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                            >
                              <option value="reopen">Переоткрыть задачу и применить часы</option>
                              <option value="create-followup">Создать задачу «Доработка»</option>
                              <option value="keep-done">Оставить завершённой, учесть переработку</option>
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2 border-t border-brand-gray/60">
                  <button
                    onClick={backTimeDoctorResolve}
                    className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                  >
                    Назад
                  </button>
                  <button
                    onClick={confirmTimeDoctorResolve}
                    className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
                  >
                    Подтвердить
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {ganttResourceFilterOpen && (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/40"
          onClick={closeGanttResourceFilter}
        >
          <div
            className="w-full max-w-3xl rounded-lg border border-brand-gray bg-white p-4 shadow-lg"
            onClick={(event) => event.stopPropagation()}
            onMouseDown={stopMouseDown}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Фильтр Ганта</span>
              <button
                type="button"
                onClick={closeGanttResourceFilter}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded border border-brand-gray/60">
                <div className="flex items-center justify-between gap-3 border-b border-brand-gray/60 px-3 py-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/60">
                    Группы
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={clearGanttGroupFilterDraft}
                      disabled={isGanttGroupDraftFullyCleared}
                      className="rounded border border-brand-gray px-1.5 py-0.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Сбросить все
                    </button>
                    <button
                      type="button"
                      onClick={selectAllGanttGroupFilterDraft}
                      disabled={ganttGroupFilterDraftImplicitAll}
                      className="rounded border border-brand-gray px-1.5 py-0.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Выбрать все
                    </button>
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto px-3 py-2">
                  {sortedGroupsForGanttFilter.map(group => (
                    <label
                      key={group.id}
                      className="flex items-center gap-2 py-1 text-xs text-brand-black"
                    >
                      <input
                        type="checkbox"
                        checked={isGanttGroupDraftSelected(group.id)}
                        onChange={() => toggleGanttGroupFilterDraft(group.id)}
                        className="h-4 w-4 accent-brand-yellow"
                      />
                      <span>{group.name}</span>
                    </label>
                  ))}
                  {sortedGroupsForGanttFilter.length === 0 && (
                    <div className="py-2 text-[10px] text-brand-black/40">
                      Нет групп для выбора
                    </div>
                  )}
                </div>
              </div>
              <div className="rounded border border-brand-gray/60">
                <div className="flex items-center justify-between gap-3 border-b border-brand-gray/60 px-3 py-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/60">
                    Сотрудники
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={clearGanttResourceFilterDraft}
                      disabled={isGanttResourceDraftFullyCleared}
                      className="rounded border border-brand-gray px-1.5 py-0.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Сбросить все
                    </button>
                    <button
                      type="button"
                      onClick={selectAllGanttResourceFilterDraft}
                      disabled={ganttResourceFilterDraftImplicitAll}
                      className="rounded border border-brand-gray px-1.5 py-0.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Выбрать все
                    </button>
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto px-3 py-2">
                  <label className="flex items-center gap-2 py-1 text-xs text-brand-black">
                    <input
                      type="checkbox"
                      checked={isGanttUnassignedDraftSelected}
                      onChange={toggleGanttIncludeUnassignedDraft}
                      className="h-4 w-4 accent-brand-yellow"
                    />
                    <span>Без сотрудника</span>
                  </label>
                  <div className="my-2 border-t border-brand-gray/60" />
                  {sortedResources.map(resource => (
                    <label
                      key={resource.id}
                      className="flex items-center gap-2 py-1 text-xs text-brand-black"
                    >
                      <input
                        type="checkbox"
                        checked={isGanttResourceDraftSelected(resource.id)}
                        onChange={() => toggleGanttResourceFilterDraft(resource.id)}
                        className="h-4 w-4 accent-brand-yellow"
                      />
                      <span>{getResourceDisplayName(resource)}</span>
                    </label>
                  ))}
                  {sortedResources.length === 0 && (
                    <div className="py-2 text-[10px] text-brand-black/40">
                      Нет сотрудников для выбора
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[10px] text-brand-black/60">
                Группы: {ganttGroupDraftSelectedCount} • Сотрудники: {ganttResourceDraftSelectedCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetGanttResourceFilterDraft}
                  className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                >
                  Сбросить
                </button>
                <button
                  type="button"
                  onClick={closeGanttResourceFilter}
                  className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={applyGanttResourceFilter}
                  className="px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold"
                >
                  Применить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {budgetImportPreview && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl w-full max-w-5xl max-h-[80vh] overflow-hidden flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-brand-black">Импорт бюджета CSV</h3>
                <p className="text-xs text-brand-black/60">Файл: {budgetImportPreview.fileName}</p>
              </div>
              <div className="text-[10px] text-brand-black/60">
                Шаг{" "}
                {budgetImportStep === "dates" ? "1/3" : budgetImportStep === "staff" ? "2/3" : "3/3"}
              </div>
            </div>

            {budgetImportStep === "dates" && (
              <div className="space-y-3 text-[11px]">
                {(() => {
                  const start = budgetImportPreview.startDate;
                  const end = budgetImportPreview.endDate;
                  const selectedStart = budgetImportPreview.selectedStartDate ?? start;
                  const startLabel = start ? formatLongDate(start) : "—";
                  const endLabel = end ? formatLongDate(end) : "—";
                  const selectedValue = selectedStart ? formatDateKey(selectedStart) : "";
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="border border-brand-gray rounded-md p-3">
                          <div className="text-xs font-semibold text-brand-black mb-1">Диапазон дат</div>
                          <div className="text-brand-black">{startLabel} – {endLabel}</div>
                          <div className="text-brand-black/60">
                            Всего дат: {budgetImportPreview.dateKeys.length}
                          </div>
                        </div>
                        <div className="border border-brand-gray rounded-md p-3">
                          <div className="text-xs font-semibold text-brand-black mb-1">Дата старта проекта</div>
                          <input
                            type="date"
                            value={selectedValue}
                            onChange={(e) => {
                              const value = e.target.value;
                              updateBudgetImportStartDate(value ? parseDateKey(value) : null);
                            }}
                            className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                          />
                          <div className="text-[10px] text-brand-black/60 mt-1">
                            Будет установлена перед импортом
                          </div>
                        </div>
                      </div>
                      <div className="bg-yellow-50 border border-yellow-200 rounded p-3 text-[10px] text-yellow-700">
                        Перед продолжением проверьте диапазон дат и дату старта проекта.
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {budgetImportStep === "staff" && (
              <div className="space-y-3 text-[11px]">
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                    Сотрудники ({budgetImportPreview.people.length})
                  </div>
                  <div className="px-3 py-2 space-y-2 max-h-[340px] overflow-auto">
                    {budgetImportPreview.people.length === 0 && (
                      <div className="text-brand-black/40">Нет сотрудников для импорта</div>
                    )}
                    {budgetImportPreview.people.map((person, index) => {
                      const matchedResource = person.matchedResourceId
                        ? resourceById.get(person.matchedResourceId) || null
                        : null;
                      const matchedRoleName =
                        matchedResource?.roleId
                          ? budgetImportRoleById.get(matchedResource.roleId)?.name || "—"
                          : "—";
                      const selectedRoleName =
                        person.roleId ? budgetImportRoleById.get(person.roleId)?.name || "—" : "—";
                      const rateMismatch =
                        matchedResource && Math.abs((matchedResource.hourlyRate ?? 0) - person.hourlyRate) > 0.01;
                      const roleMismatch =
                        matchedResource && (matchedResource.roleId || null) !== (person.roleId || null);
                      const updateParts: string[] = [];
                      if (roleMismatch) updateParts.push(`роль ${selectedRoleName}`);
                      if (rateMismatch) updateParts.push(`ставка ${formatRate(person.hourlyRate || 0)}/ч`);
                      const updateMessage = updateParts.length > 0 ? `Будет обновлено: ${updateParts.join(", ")}` : "";
                      return (
                        <div key={person.id} className="border border-brand-gray/60 rounded p-2">
                          <div className="text-[10px] text-brand-black/60 mb-2">
                            CSV: {person.sourceName} · {person.roleName || "Без роли"} · {formatRate(person.hourlyRate || 0)}/ч
                          </div>
                          <div className="grid grid-cols-6 gap-2 items-start">
                            <div className="col-span-2">
                              <div className="text-[10px] text-brand-black/60 mb-1">Сопоставление</div>
                              <select
                                value={person.matchedResourceId ?? ""}
                                onChange={(e) =>
                                  updateBudgetImportPerson(person.id, { matchedResourceId: e.target.value || null })
                                }
                                className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                              >
                                <option value="">Создать нового</option>
                                {person.matchCandidates.map(candidate => (
                                  <option key={candidate.id} value={candidate.id}>
                                    {candidate.label}{candidate.kind === "similar" ? " (похоже)" : ""}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <div className="text-[10px] text-brand-black/60 mb-1">Роль</div>
                              <select
                                value={person.roleId ?? ""}
                                onChange={(e) =>
                                  updateBudgetImportPerson(person.id, { roleId: e.target.value || null })
                                }
                                className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                              >
                                <option value="">Без роли</option>
                                {budgetImportRoles
                                  .slice()
                                  .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                                  .map(role => (
                                    <option key={role.id} value={role.id}>
                                      {role.name}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div>
                              <div className="text-[10px] text-brand-black/60 mb-1">Ставка, $/ч</div>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={person.hourlyRate}
                                onChange={(e) =>
                                  updateBudgetImportPerson(person.id, { hourlyRate: Number(e.target.value) || 0 })
                                }
                                className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                              />
                            </div>
                            <div className="col-span-2 space-y-1 text-[10px]">
                              {matchedResource && (
                                <div className="text-brand-black/60">
                                  Текущая карточка: {matchedResource.firstName} {matchedResource.lastName} · {matchedRoleName} ·{" "}
                                  {formatRate(matchedResource.hourlyRate || 0)}/ч
                                </div>
                              )}
                              {updateParts.length > 0 && (
                                <div className="text-amber-600">
                                  {updateMessage}
                                </div>
                              )}
                              {person.conflicts.length > 0 && (
                                <div className="text-red-600">
                                  {person.conflicts.join(", ")}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {budgetImportPreview.skipped.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded p-3 text-[10px] text-red-600">
                    Пропущено строк: {budgetImportPreview.skipped.length}. Причины и рекомендации будут на следующем шаге.
                  </div>
                )}
              </div>
            )}

            {budgetImportStep === "summary" && budgetImportSummary && (
              <div className="space-y-3 text-[11px]">
                <div className="grid grid-cols-3 gap-3">
                  <div className="border border-brand-gray rounded-md p-3">
                    <div className="text-[10px] text-brand-black/60">Задач</div>
                    <div className="text-sm font-semibold text-brand-black">{budgetImportSummary.tasksCount}</div>
                  </div>
                  <div className="border border-brand-gray rounded-md p-3">
                    <div className="text-[10px] text-brand-black/60">Сотрудников</div>
                    <div className="text-sm font-semibold text-brand-black">{budgetImportSummary.peopleCount}</div>
                  </div>
                  <div className="border border-brand-gray rounded-md p-3">
                    <div className="text-[10px] text-brand-black/60">Часы (факт)</div>
                    <div className="text-sm font-semibold text-brand-black">{formatHoursValue(budgetImportSummary.hours)} ч</div>
                  </div>
                </div>

                {budgetImportSummary.serviceCount > 0 && (
                  <div className="border border-brand-gray rounded-md p-3">
                    <div className="text-xs font-semibold text-brand-black mb-1">Сервисы</div>
                    <div className="text-brand-black/70">
                      {budgetImportSummary.serviceCount} • {formatMoney(budgetImportSummary.serviceAmount)}
                    </div>
                  </div>
                )}

                {budgetImportPreview.newRoles.length > 0 && (
                  <div className="border border-brand-gray rounded-md p-3">
                    <div className="text-xs font-semibold text-brand-black mb-1">Новые роли</div>
                    <div className="text-brand-black/70">
                      {budgetImportPreview.newRoles.map(role => role.name).join(", ")}
                    </div>
                  </div>
                )}

                <div className="border border-brand-gray rounded-md p-3">
                  <div className="text-xs font-semibold text-brand-black mb-1">
                    Сверка с анализом прошлых циклов
                  </div>
                  {pastPeriodDatasetError && (
                    <div className="text-[10px] text-red-600">
                      {pastPeriodDatasetError}
                    </div>
                  )}
                  {!pastPeriodDatasetError && !budgetImportPastPeriodReport.loaded && (
                    <div className="text-[10px] text-brand-black/60">
                      Загружаю исходные данные для сверки…
                    </div>
                  )}
                  {!pastPeriodDatasetError && budgetImportPastPeriodReport.loaded && budgetImportPastPeriodReport.rows.length === 0 && (
                    <div className="text-[10px] text-brand-black/60">
                      Нет данных для сверки (не найдено циклов в анализе или нет факта в импорте).
                    </div>
                  )}
                  {!pastPeriodDatasetError && budgetImportPastPeriodReport.loaded && budgetImportPastPeriodReport.rows.length > 0 && (
                    <div className="space-y-2">
                      <div className="max-h-[220px] overflow-auto pr-1 space-y-2">
                        {budgetImportPastPeriodReport.rows
                          .slice()
                          .sort((a, b) => a.cycleNumber - b.cycleNumber)
                          .map(row => {
                            const analysisHours = row.analysisFact?.totals.totalHours ?? null;
                            const analysisCost = row.analysisFact?.totals.totalCost ?? null;
                            const hasTotals = analysisHours !== null && analysisCost !== null;
                            return (
                              <div key={`pp-cycle-${row.cycleNumber}`} className="rounded border border-brand-gray/60 bg-white/70 p-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-[11px] font-semibold text-brand-black">
                                    {row.periodLabel}
                                  </div>
                                  <div className="text-[10px] text-brand-black/60">
                                    Факт (импорт): {formatHoursValue(row.actual.totalHours)} ч • {formatMoney(row.actual.totalCost)}
                                  </div>
                                </div>
                                <div className="mt-1 text-[10px] text-brand-black/70">
                                  {hasTotals ? (
                                    <>
                                      Факт (анализ): {formatHoursValue(analysisHours)} ч • {formatMoney(analysisCost)}
                                      {typeof row.deltas.factHours === "number" && typeof row.deltas.factCost === "number" && (
                                        <>
                                          {" "}• Δ {formatHoursValue(row.deltas.factHours)} ч / {formatMoney(row.deltas.factCost)}
                                        </>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-brand-black/50">
                                      Факт (анализ): нет числовых итогов
                                    </span>
                                  )}
                                </div>
                                {row.cannotCompareReasons.length > 0 && (
                                  <div className="mt-1 text-[10px] text-brand-black/50">
                                    Нельзя сравнить: {row.cannotCompareReasons.join(" ")}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                      <div className="text-[10px] text-brand-black/50">
                        Примечание: сравниваем только то, что реально заполнено в документе анализа. Если в анализе стоят `__` или нет разреза — это попадет в “Нельзя сравнить”.
                      </div>
                    </div>
                  )}
                </div>

                {budgetImportPreview.skipped.length > 0 && (
                  <div className="border border-red-200 rounded-md p-3 text-red-600 space-y-2">
                    <div className="text-xs font-semibold">
                      Пропущено строк: {budgetImportPreview.skipped.length}. Они не будут импортированы.
                    </div>
                    <div className="text-[10px] text-red-500">
                      Причины и рекомендации по исправлению:
                    </div>
                    <div className="max-h-[220px] overflow-auto space-y-2 pr-1">
                      {budgetImportPreview.skipped.map(item => (
                        <div key={`${item.row}-${item.personName}-${item.taskName}`} className="rounded border border-red-100 bg-white/70 p-2">
                          <div className="text-[10px] text-red-700">
                            Строка {item.row}: {item.personName || "—"} · {item.taskName || "—"} · {item.date || "—"} · {item.hours || "—"}
                          </div>
                          <div className="text-[10px] text-red-600">
                            Причина: {item.reason}
                          </div>
                          <div className="text-[10px] text-red-600/80">
                            Что сделать: {getBudgetSkipSuggestion(item.reason)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-red-50 border border-red-200 rounded p-3 text-[10px] text-red-600">
                  Импорт полностью заменит задачи, группы, сотрудников и историю ставок/нагрузок/платежей.
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2 border-t border-brand-gray/60">
              <button
                onClick={cancelBudgetImport}
                className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
              >
                Отменить
              </button>
              {budgetImportStep !== "dates" && (
                <button
                  onClick={() => setBudgetImportStep(budgetImportStep === "summary" ? "staff" : "dates")}
                  className="px-4 py-2 bg-surface-muted text-brand-black rounded border border-brand-gray hover:bg-white transition-colors text-sm"
                >
                  Назад
                </button>
              )}
              {budgetImportStep === "dates" && (
                <button
                  onClick={confirmBudgetImportDates}
                  className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
                >
                  Подтвердить даты
                </button>
              )}
              {budgetImportStep === "staff" && (
                <button
                  onClick={confirmBudgetImportStaff}
                  className="px-4 py-2 bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors text-sm"
                >
                  Подтвердить сотрудников
                </button>
              )}
              {budgetImportStep === "summary" && (
                <button
                  onClick={confirmBudgetImport}
                  className="px-4 py-2 bg-brand-black text-white rounded hover:bg-brand-black/90 transition-colors text-sm"
                >
                  Применить импорт
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "tasks" && (
        <div className="order-30 flex-1 overflow-auto bg-white">
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-brand-black">Задачи</h3>
              <button
                type="button"
                onClick={() => setActiveTab("gantt")}
                className="text-xs text-brand-black hover:text-brand-yellow"
                title="Открыть задачи в Ганте"
              >
                Открыть в Ганте
              </button>
            </div>

            <div className="overflow-x-auto border border-brand-gray rounded-md">
              <table className="min-w-[1200px] w-full text-xs">
                <thead className="bg-surface-muted">
                  <tr className="text-[10px] text-brand-black/60">
                    <th className="px-2 py-1.5 text-left">Задача</th>
                    <th className="px-2 py-1.5 text-left">Тип задачи</th>
                    <th className="px-2 py-1.5 text-left">Группа</th>
                    <th className="px-2 py-1.5 text-left">Старт</th>
                    <th className="px-2 py-1.5 text-right">Дни</th>
                    <th className="px-2 py-1.5 text-left">Статус</th>
                    <th className="px-2 py-1.5 text-right">Прогресс, %</th>
                    <th className="px-2 py-1.5 text-left">Действия</th>
                  </tr>
                  <tr className="bg-surface-muted border-t border-brand-gray/30">
                    <th className="px-2 py-1">
                      <input
                        type="text"
                        value={taskFilters.name}
                        onChange={(e) => setTaskFilters(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="Фильтр по названию"
                        className="w-full text-xs border border-brand-gray rounded px-2 py-0.5"
                      />
                    </th>
                    <th className="px-2 py-1">
                      <select
                        value={taskFilters.taskTypeId}
                        onChange={(e) => setTaskFilters(prev => ({ ...prev, taskTypeId: e.target.value }))}
                        className="w-full text-xs border border-brand-gray rounded px-2 py-0.5 bg-white"
                      >
                        <option value="">Все типы</option>
                        {taskTypes
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                          .map(tt => (
                            <option key={tt.id} value={tt.id}>{tt.name}</option>
                          ))}
                      </select>
                    </th>
                    <th className="px-2 py-1">
                      <select
                        value={taskFilters.groupId}
                        onChange={(e) => setTaskFilters(prev => ({ ...prev, groupId: e.target.value }))}
                        className="w-full text-xs border border-brand-gray rounded px-2 py-0.5 bg-white"
                      >
                        <option value="">Все группы</option>
                        {groups
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                          .map(group => (
                            <option key={group.id} value={group.id}>{group.name}</option>
                          ))}
                      </select>
                    </th>
                    <th className="px-2 py-1"></th>
                    <th className="px-2 py-1"></th>
                    <th className="px-2 py-1">
                      <select
                        value={taskFilters.status}
                        onChange={(e) => setTaskFilters(prev => ({ ...prev, status: e.target.value }))}
                        className="w-full text-xs border border-brand-gray rounded px-2 py-0.5 bg-white"
                      >
                        <option value="">Все статусы</option>
                        <option value="todo">To Do</option>
                        <option value="in-progress">In Progress</option>
                        <option value="done">Done</option>
                      </select>
                    </th>
                    <th className="px-2 py-1"></th>
                    <th className="px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setTaskFilters({ name: "", groupId: "", status: "", taskTypeId: "" })}
                        className="text-[10px] text-brand-black/60 hover:text-brand-black"
                      >
                        Сбросить
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tasksData
                    .slice()
                    .filter(task => {
                      if (taskFilters.name && !task.name.toLowerCase().includes(taskFilters.name.toLowerCase())) return false;
                      if (taskFilters.groupId && task.groupId !== taskFilters.groupId) return false;
                      if (taskFilters.status && task.status !== taskFilters.status) return false;
                      if (taskFilters.taskTypeId && task.taskTypeId !== taskFilters.taskTypeId) return false;
                      return true;
                    })
                    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                    .map(task => {
                      const taskType = taskTypes.find(tt => tt.id === task.taskTypeId);
                      const taskSegments = getTaskSegments(task);
                      const hasMultipleSegments = taskSegments.length > 1;
                      const isSegmentsExpanded = expandedTaskSegments.includes(task.id);
                      return (
                        <React.Fragment key={task.id}>
                          <tr className="border-b border-brand-gray/60">
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={task.name}
                                onChange={(e) => updateTaskName(task.id, e.target.value)}
                                className="w-full text-xs border border-brand-gray rounded px-2 py-1"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-xs text-brand-black/60">
                              {taskType?.name ?? "—"}
                            </td>
                            <td className="px-2 py-1.5">
                              <select
                                value={task.groupId}
                                onChange={(e) => {
                                  const nextGroupId = e.target.value;
                                  setTasksData(prev =>
                                    prev.map(t => (t.id === task.id ? { ...t, groupId: nextGroupId } : t))
                                  );
                                }}
                                className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                              >
                                {groups
                                  .slice()
                                  .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                                  .map(group => (
                                    <option key={group.id} value={group.id}>
                                      {group.name}
                                    </option>
                                  ))}
                              </select>
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="date"
                                value={formatDateKey(task.startDate)}
                                onChange={(e) => {
                                  if (!e.target.value) return;
                                  updateTaskTiming(task.id, { startDate: parseDateKey(e.target.value) });
                                }}
                                disabled={hasMultipleSegments}
                                title={hasMultipleSegments ? "Редактируйте старт сегментов" : ""}
                                className={`text-xs border border-brand-gray rounded px-2 py-1 ${
                                  hasMultipleSegments ? "opacity-60 cursor-not-allowed" : ""
                                }`}
                              />
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={task.duration}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  updateTaskTiming(task.id, {
                                    duration: Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1,
                                  });
                                }}
                                disabled={hasMultipleSegments}
                                title={hasMultipleSegments ? "Редактируйте длительность сегментов" : ""}
                                className={`w-20 text-xs border border-brand-gray rounded px-2 py-1 text-right ${
                                  hasMultipleSegments ? "opacity-60 cursor-not-allowed" : ""
                                }`}
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <select
                                value={task.status}
                                onChange={(e) => {
                                  const nextStatus = e.target.value as Task["status"];
                                  if (nextStatus === "todo") {
                                    updateProgress(task.id, 0);
                                    return;
                                  }
                                  if (nextStatus === "done") {
                                    updateProgress(task.id, 100);
                                    return;
                                  }
                                  const fallbackProgress =
                                    task.progress <= 0 || task.progress >= 100 ? 50 : task.progress;
                                  updateProgress(task.id, fallbackProgress);
                                }}
                                className="w-32 text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                              >
                                <option value="todo">To Do</option>
                                <option value="in-progress">In Progress</option>
                                <option value="done">Done</option>
                              </select>
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="1"
                                value={task.progress}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  const safe = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : 0;
                                  updateProgress(task.id, safe);
                                }}
                                className="w-20 text-xs border border-brand-gray rounded px-2 py-1 text-right"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleTaskSegments(task.id)}
                                  className="text-[10px] text-brand-black/70 hover:text-brand-black"
                                >
                                  {isSegmentsExpanded ? "Скрыть" : "Сегменты"} ({taskSegments.length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteTask(task.id, true)}
                                  className="text-[10px] text-red-500 hover:text-red-600"
                                >
                                  Удалить
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isSegmentsExpanded && (
                            <tr className="border-b border-brand-gray/60">
                              <td colSpan={8} className="px-3 py-2 bg-surface-muted/40">
                                <div className="flex flex-col gap-1 py-1 pl-8">
                                  {taskSegments.map((segment, index) => {
                                    const status = normalizeSegmentStatus(segment.status);
                                    return (
                                      <div
                                        key={`${task.id}-seg-${segment.id}`}
                                        className="grid grid-cols-[20px_minmax(0,1fr)_110px_110px_auto_auto_auto] items-center gap-2 pl-3"
                                      >
                                        <button
                                          type="button"
                                          role="checkbox"
                                          aria-checked={status === "in-progress" ? "mixed" : status === "done"}
                                          onClick={() => cycleTaskSegmentStatus(task.id, index)}
                                          title={`Статус сегмента: ${getSegmentStatusLabel(status)} (клик: переключить)`}
                                          className={`w-5 h-5 rounded border text-[11px] flex items-center justify-center transition-colors ${
                                            status === "done"
                                              ? "bg-brand-black text-white border-brand-black"
                                              : status === "in-progress"
                                              ? "bg-brand-yellow/20 text-brand-black border-brand-yellow/70"
                                              : "bg-white text-brand-black border-brand-gray"
                                          }`}
                                        >
                                          {getSegmentStatusMark(status)}
                                        </button>
                                        <div className="text-xs text-brand-black/90">
                                          Сегмент {index + 1}
                                        </div>
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={formatDecimalInput(segment.loadHours ?? null, 1)}
                                          onChange={(event) => {
                                            const parsed = parseOptionalSegmentMetricInput(event.target.value);
                                            if (parsed === null) return;
                                            updateTaskSegmentLoadHours(task.id, index, parsed);
                                          }}
                                          placeholder="часы"
                                          className="text-[10px] border border-brand-gray rounded px-2 py-0.5 bg-white text-right"
                                          title="Ручные часы сегмента"
                                        />
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={formatDecimalInput(segment.unitCount ?? null, 1)}
                                          onChange={(event) => {
                                            const parsed = parseOptionalSegmentMetricInput(event.target.value);
                                            if (parsed === null) return;
                                            updateTaskSegmentUnitCount(task.id, index, parsed);
                                          }}
                                          placeholder="единицы"
                                          className="text-[10px] border border-brand-gray rounded px-2 py-0.5 bg-white text-right"
                                          title="Ручные единицы сегмента"
                                        />
                                        <div className="text-[10px] text-brand-black/60">
                                          {getSegmentStatusLabel(status)}
                                        </div>
                                        <input
                                          type="date"
                                          value={formatDateKey(segment.startDate)}
                                          onChange={(e) => {
                                            if (!e.target.value) return;
                                            updateTaskSegmentStartDate(
                                              task.id,
                                              index,
                                              parseDateKey(e.target.value)
                                            );
                                          }}
                                          className="text-[10px] border border-brand-gray rounded px-2 py-0.5 bg-white"
                                        />
                                        <div className="text-[10px] text-right text-brand-black/60 min-w-[60px]">
                                          {segment.duration} дн.
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  {tasksData.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-4 text-center text-brand-black/40">
                        Нет задач
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "dict" && (
        <div className="order-30 flex-1 overflow-auto bg-white">
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-brand-black">Каталог</h3>
            </div>

            <div className="flex items-center gap-2 mb-4">
              {[
                { id: "roles", label: "Роли" },
                { id: "team", label: "Команда" },
                { id: "taskTypes", label: "Типы задач" },
                { id: "epicTypes", label: "Типы эпиков" },
                { id: "services", label: "Сервисы" },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => {
                    const next = tab.id as DictTab;
                    setDictTab(next);
                    if (next === "team") {
                      setActiveTab("team");
                      return;
                    }
                    if (next === "services") {
                      setActiveTab("services");
                      return;
                    }
                    setActiveTab("dict");
                  }}
                  className={`px-2 py-1 text-xs rounded-md border transition-colors ${
                    dictTab === tab.id
                      ? "bg-accent-soft border-brand-yellow/70 text-brand-black"
                      : "border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {dictTab === "roles" && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-brand-black">Роли</span>
                  <button
                    onClick={addRole}
                    className="text-xs text-brand-black hover:text-brand-yellow"
                  >
                    + Роль
                  </button>
                </div>
                {roles
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                  .map(role => (
                    <div key={role.id} className="flex items-center gap-2 mb-2">
                      <input
                        type="color"
                        value={role.color}
                        onChange={(e) => updateRole(role.id, { color: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer border border-brand-gray"
                        title="Цвет"
                      />
                      <input
                        type="text"
                        value={role.name}
                        onChange={(e) => updateRole(role.id, { name: e.target.value })}
                        className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                      />
                      <button
                        onClick={() => deleteRole(role.id)}
                        className="text-[10px] text-red-500 hover:text-red-600"
                      >
                        Удалить
                      </button>
                    </div>
                  ))}
                {roles.length === 0 && (
                  <div className="text-[10px] text-brand-black/40">
                    Добавьте роли для команды
                  </div>
                )}
              </div>
            )}

            {dictTab === "taskTypes" && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-brand-black">Типы задач</span>
                  <button
                    onClick={addTaskType}
                    className="text-xs text-brand-black hover:text-brand-yellow"
                  >
                    + Тип
                  </button>
                </div>
                {taskTypes.map(taskType => {
                  const norm = getWorkNormForTaskType(taskType.id);

                  return (
                    <div key={taskType.id} className="border border-brand-gray rounded p-2 mb-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={taskType.name}
                          onChange={(e) => updateTaskTypeEntry(taskType.id, { name: e.target.value })}
                          className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                        />
                        <button
                          onClick={() => deleteTaskType(taskType.id)}
                          className="text-[10px] text-red-500 hover:text-red-600"
                        >
                          Удалить
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span className="text-[10px] font-semibold text-brand-black/70">Норматив:</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formatDecimalInput(norm ? norm.unitCount : null, 1)}
                          onChange={(e) => {
                            const parsed = parseLocaleNumber(e.target.value);
                            if (parsed === null) return;
                            upsertWorkNorm(taskType.id, { unitCount: Math.max(0, roundTo(parsed, 1)) });
                          }}
                          className="w-24 text-xs border border-brand-gray rounded px-2 py-1"
                          placeholder="Кол-во"
                          title="Количество единиц измерения"
                        />
                        <input
                          type="text"
                          value={norm?.unitName || ""}
                          maxLength={15}
                          onChange={(e) =>
                            upsertWorkNorm(taskType.id, { unitName: e.target.value.slice(0, 15) })
                          }
                          className="w-24 text-xs border border-brand-gray rounded px-2 py-1"
                          placeholder="Единица"
                          title="Единица измерения (до 15 символов)"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formatDecimalInput(norm ? norm.minutesPerUnit : null, 1)}
                          onChange={(e) => {
                            const parsed = parseLocaleNumber(e.target.value);
                            if (parsed === null) return;
                            upsertWorkNorm(taskType.id, {
                              minutesPerUnit: Math.max(0, roundTo(parsed, 1)),
                            });
                          }}
                          className="w-16 text-xs border border-brand-gray rounded px-2 py-1"
                          placeholder="Мин"
                          title="Минут на единицу"
                        />
                        <span className="text-[10px] text-brand-black/40">
                          мин/{norm?.unitName || "ед"}
                        </span>
                        {norm && (
                          <button
                            onClick={() => deleteWorkNorm(taskType.id)}
                            className="text-[10px] text-red-500 hover:text-red-600"
                          >
                            Удалить норматив
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {roles.map(role => {
                          const isPreferred = taskType.preferredRoleIds.includes(role.id);
                          return (
                            <label key={role.id} className="flex items-center gap-1 text-[10px] text-brand-black/70">
                              <input
                                type="checkbox"
                                checked={isPreferred}
                                onChange={() => {
                                  const nextIds = isPreferred
                                    ? taskType.preferredRoleIds.filter(id => id !== role.id)
                                    : [...taskType.preferredRoleIds, role.id];
                                  updateTaskTypeEntry(taskType.id, { preferredRoleIds: nextIds });
                                }}
                                className="w-3 h-3 cursor-pointer"
                              />
                              {role.name}
                            </label>
                          );
                        })}
                        {roles.length === 0 && (
                          <span className="text-[10px] text-brand-black/40">
                            Сначала добавьте роли
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {taskTypes.length === 0 && (
                  <div className="text-[10px] text-brand-black/40">
                    Добавьте типы задач
                  </div>
                )}
              </div>
            )}

            {dictTab === "epicTypes" && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-brand-black">Типы эпиков</span>
                  <button
                    onClick={addEpicTemplate}
                    className="text-xs text-brand-black hover:text-brand-yellow"
                  >
                    + Тип эпика
                  </button>
                </div>

                <div className="border border-brand-gray rounded p-3 mb-4 space-y-3">
                  <div className="text-xs font-semibold text-brand-black">Быстрое создание эпика в проект</div>
                  <div className="grid grid-cols-3 gap-2 items-end">
                    <div className="col-span-2">
                      <div className="text-[10px] text-brand-black/60 mb-1">Тип эпика</div>
                      <select
                        value={epicTemplateToCreateId}
                        onChange={(e) => setEpicTemplateToCreateId(e.target.value)}
                        className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                        disabled={epicTemplates.length === 0}
                      >
                        {epicTemplates.length === 0 && (
                          <option value="">Нет шаблонов</option>
                        )}
                        {epicTemplates.map(template => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="text-[10px] text-brand-black/60 mb-1">Номер урока</div>
                      <input
                        type="text"
                        value={epicLessonNumberDraft}
                        onChange={(e) => setEpicLessonNumberDraft(e.target.value)}
                        placeholder="1.1"
                        className="text-xs border border-brand-gray rounded px-2 py-1 w-full"
                      />
                    </div>
                    <div className="col-span-3 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-red-600">{epicCreateError || ""}</span>
                      <button
                        onClick={createEpicFromTemplate}
                        className="px-3 py-1 text-xs bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 disabled:opacity-60"
                        disabled={!epicTemplateToCreateId}
                      >
                        Создать эпик
                      </button>
                    </div>
                  </div>
                </div>

                {epicTemplates.map(template => (
                  <div key={template.id} className="border border-brand-gray rounded p-3 mb-3">
                    <div className="flex items-center gap-2 mb-2">
                      <input
                        type="text"
                        value={template.name}
                        onChange={(e) => updateEpicTemplate(template.id, { name: e.target.value })}
                        className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                      />
                      <button
                        onClick={() => deleteEpicTemplate(template.id)}
                        className="text-[10px] text-red-500 hover:text-red-600"
                      >
                        Удалить
                      </button>
                    </div>
                    <datalist id={`epic-tasktype-names-${template.id}`}>
                      {taskTypes
                        .slice()
                        .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                        .map(tt => (
                          <option key={tt.id} value={tt.name} />
                        ))}
                    </datalist>
                    <div className="space-y-2">
                      {template.tasks.map(task => (
                        <div key={task.id} className="flex items-center gap-2">
                          <input
                            type="text"
                            list={`epic-tasktype-names-${template.id}`}
                            value={task.title}
                            onChange={(e) => {
                              const nextTitle = e.target.value;
                              const matched = taskTypes.find(tt => tt.name === nextTitle) ?? null;
                              if (matched) {
                                updateEpicTemplateTask(template.id, task.id, {
                                  title: matched.name,
                                  taskTypeId: matched.id,
                                });
                              } else {
                                updateEpicTemplateTask(template.id, task.id, { title: nextTitle });
                              }
                            }}
                            className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                            placeholder="Введите название (можно выбрать из списка)"
                          />
                          <select
                            value={task.taskTypeId ?? ""}
                            onChange={(e) =>
                              updateEpicTemplateTask(template.id, task.id, {
                                taskTypeId: e.target.value || null,
                              })
                            }
                            className="text-xs border border-brand-gray rounded px-2 py-1 w-44"
                          >
                            <option value="">Без типа</option>
                            {taskTypes
                              .slice()
                              .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                              .map(taskType => (
                                <option key={taskType.id} value={taskType.id}>
                                  {taskType.name}
                                </option>
                              ))}
                          </select>
                          <button
                            onClick={() => deleteEpicTemplateTask(template.id, task.id)}
                            className="text-[10px] text-red-500 hover:text-red-600"
                          >
                            Удалить
                          </button>
                        </div>
                      ))}
                      {template.tasks.length === 0 && (
                        <div className="text-[10px] text-brand-black/40">
                          Добавьте задачи эпика
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => addEpicTemplateTask(template.id)}
                      className="mt-2 text-xs text-brand-black hover:text-brand-yellow"
                    >
                      + Задача
                    </button>
                  </div>
                ))}
                {epicTemplates.length === 0 && (
                  <div className="text-[10px] text-brand-black/40">
                    Добавьте типы эпиков
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      )}

      {activeTab === "team" && (
        <div className="order-30 flex-1 overflow-auto bg-white">
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-brand-black">Каталог</h3>
            </div>

            <div className="flex items-center gap-2 mb-6">
              {[
                { id: "roles", label: "Роли" },
                { id: "team", label: "Команда" },
                { id: "taskTypes", label: "Типы задач" },
                { id: "epicTypes", label: "Типы эпиков" },
                { id: "services", label: "Сервисы" },
              ].map(tab => (
                <button
                  key={`dict-team-${tab.id}`}
                  type="button"
                  onClick={() => {
                    const next = tab.id as DictTab;
                    setDictTab(next);
                    if (next === "team") {
                      setActiveTab("team");
                      return;
                    }
                    if (next === "services") {
                      setActiveTab("services");
                      return;
                    }
                    setActiveTab("dict");
                  }}
                  className={`px-2 py-1 text-xs rounded-md border transition-colors ${
                    dictTab === tab.id
                      ? "bg-accent-soft border-brand-yellow/70 text-brand-black"
                      : "border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-brand-black">Команда</h3>
              <button
                onClick={addResource}
                className="text-xs text-brand-black hover:text-brand-yellow"
              >
                + Добавить сотрудника
              </button>
            </div>

            <div className="grid grid-cols-4 gap-3 mb-4">
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Активных сотрудников</div>
                <div className="text-lg font-semibold text-brand-black">
                  {resourceOverview.totalResources}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Сотрудников всего</div>
                <div className="text-lg font-semibold text-brand-black">
                  {resources.length}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Перегружены</div>
                <div className="text-lg font-semibold text-brand-black">
                  {resourceOverview.overloadedResources}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Средняя загрузка</div>
                <div className="text-lg font-semibold text-brand-black">
                  {Math.round(resourceOverview.averageLoadPercent)}%
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 mb-4 rounded-md border border-brand-gray bg-white px-3 py-2">
              <span className="text-[10px] text-brand-black/60">Интервал сверки</span>
              <div className="flex items-center gap-2">
                <button
                  ref={(el) => {
                    teamDateTriggerRefs.current.set("start", el);
                  }}
                  onMouseDown={stopMouseDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    openTeamDatePicker("start");
                  }}
                  className="flex items-center gap-2 px-2 py-1 border border-brand-gray rounded-md text-[10px] text-brand-black hover:border-brand-yellow/70"
                >
                  <Calendar className="w-3 h-3 text-brand-black/60" />
                  <span>С {teamIntervalStart ? formatShortDateWithYear(teamIntervalStart) : "—"}</span>
                </button>
                <span className="text-[10px] text-brand-black/40">—</span>
                <button
                  ref={(el) => {
                    teamDateTriggerRefs.current.set("end", el);
                  }}
                  onMouseDown={stopMouseDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    openTeamDatePicker("end");
                  }}
                  className="flex items-center gap-2 px-2 py-1 border border-brand-gray rounded-md text-[10px] text-brand-black hover:border-brand-yellow/70"
                >
                  <Calendar className="w-3 h-3 text-brand-black/60" />
                  <span>По {teamIntervalEnd ? formatShortDateWithYear(teamIntervalEnd) : "—"}</span>
                </button>
              </div>
              <button
                onClick={() => setTeamIntervalStart(new Date(projectStartDate))}
                className="px-2 py-1 text-[10px] border border-brand-yellow/50 rounded-md text-brand-black hover:bg-brand-yellow/10"
              >
                С начала проекта
              </button>
            </div>

            {teamDatePickerOpen && teamDateMenuPosition && createPortal(
              <div
                ref={teamDatePickerRef}
                onMouseDown={stopMouseDown}
                className="absolute z-[1000] w-64 bg-white border border-brand-gray rounded-md shadow-md p-3 text-[10px]"
                style={{ top: teamDateMenuPosition.top, left: teamDateMenuPosition.left }}
              >
                <div className="flex items-center justify-between mb-3">
                  <button
                    onClick={prevMonth}
                    onMouseDown={stopMouseDown}
                    className="p-1 hover:bg-brand-gray rounded transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 text-brand-black" />
                  </button>
                  <span className="text-xs font-semibold text-brand-black">
                    {calendarDate.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}
                  </span>
                  <button
                    onClick={nextMonth}
                    onMouseDown={stopMouseDown}
                    className="p-1 hover:bg-brand-gray rounded transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 text-brand-black" />
                  </button>
                </div>

                <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-2">
                  <div className="text-[9px] font-medium text-brand-black/50 text-center py-1">
                    Н/ЦЦ
                  </div>
                  {CALENDAR_WEEK_DAYS.map((day) => (
                    <div
                      key={day}
                      className="text-[10px] font-medium text-brand-black/60 text-center py-1"
                    >
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1">
                  {calendarRows.map((row, rowIndex) => (
                    <React.Fragment key={`row-team-${rowIndex}`}>
                      <div className="text-[9px] text-brand-black/50 text-center py-1">
                        {row.label || "—"}
                      </div>
                      {row.cells.map((day, index) => {
                        if (day === null) {
                          return <div key={`empty-team-${rowIndex}-${index}`} />;
                        }
                        const selectedDate =
                          teamDatePickerOpen === "start" ? teamIntervalStart : teamIntervalEnd;
                        const isSelected =
                          Boolean(selectedDate) &&
                          day === selectedDate!.getDate() &&
                          calendarDate.getMonth() === selectedDate!.getMonth() &&
                          calendarDate.getFullYear() === selectedDate!.getFullYear();
                        const today = new Date();
                        const isToday =
                          day === today.getDate() &&
                          calendarDate.getMonth() === today.getMonth() &&
                          calendarDate.getFullYear() === today.getFullYear();
                        return (
                          <button
                            key={`day-team-${rowIndex}-${index}`}
                            onClick={() => selectTeamIntervalDate(day)}
                            onMouseDown={stopMouseDown}
                            className={`
                              py-1 text-[10px] rounded transition-colors
                              ${isSelected
                                ? 'bg-brand-yellow text-brand-black font-semibold'
                                : isToday
                                ? 'bg-brand-yellow/20 text-brand-black font-medium'
                                : 'hover:bg-brand-gray text-brand-black'
                              }
                            `}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>

                {teamDatePickerOpen === "start" && (
                  <button
                    onClick={() => {
                      const start = new Date(projectStartDate);
                      setTeamIntervalStart(start);
                      setCalendarDate(start);
                      setTeamDatePickerOpen(null);
                    }}
                    onMouseDown={stopMouseDown}
                    className="w-full mt-3 py-1 text-[10px] font-medium bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors"
                  >
                    С начала проекта
                  </button>
                )}

                <button
                  onClick={() => {
                    const today = new Date();
                    if (teamDatePickerOpen === "start") {
                      setTeamIntervalStart(today);
                    } else {
                      setTeamIntervalEnd(today);
                    }
                    setCalendarDate(today);
                    setTeamDatePickerOpen(null);
                  }}
                  onMouseDown={stopMouseDown}
                  className="w-full mt-2 py-1 text-[10px] font-medium border border-brand-gray text-brand-black rounded hover:bg-brand-gray/20 transition-colors"
                >
                  Сегодня
                </button>
              </div>,
              document.body
            )}

            <div className="overflow-auto border border-brand-gray rounded-md">
              <table className="min-w-[1400px] w-full text-xs leading-tight">
                <thead className="bg-surface-muted">
                  <tr className="text-[10px] text-brand-black/60">
                    <th className="px-2 py-1.5 text-left">Цвет</th>
                    <th className="px-2 py-1.5 text-left">Активен</th>
                    <th className="px-2 py-1.5 text-left">Имя</th>
                    <th className="px-2 py-1.5 text-left">Фамилия</th>
                    <th className="px-2 py-1.5 text-left">TD ник</th>
                    <th className="px-2 py-1.5 text-left">Роль</th>
                    <th className="px-2 py-1.5 text-left">Загрузка (ч/нед)</th>
                    <th className="px-2 py-1.5 text-left">Ставка</th>
                    <th className="px-2 py-1.5 text-right">Часы всего</th>
                    <th className="px-2 py-1.5 text-right">Начислено всего</th>
                    <th className="px-2 py-1.5 text-right">Часы интервал</th>
                    <th className="px-2 py-1.5 text-right">Начислено интервал</th>
                    <th className="px-2 py-1.5 text-right">Выплачено интервал</th>
                    <th className="px-2 py-1.5 text-right">Разница</th>
                    <th className="px-2 py-1.5 text-left">Выплата (ввод)</th>
                    <th className="px-2 py-1.5 text-left">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {resources.map(resource => {
                    const calendar = getResourceCalendar(resource.id, new Date());
                    const isExpanded = expandedResourceId === resource.id;
                    const metrics = resourceActualMetrics.get(resource.id) || {
                      totalHours: 0,
                      totalCost: 0,
                      intervalHours: 0,
                      intervalCost: 0,
                      intervalPaid: 0,
                      intervalDelta: 0,
                    };
                    const currentLoad = getResourceMaxUnitsForDate(resource.id, new Date());
                    const currentRate = getResourceRateForDate(resource.id, new Date());
                    const loadDraft = loadDrafts[resource.id];
                    const rateDraft = rateDrafts[resource.id];
                    const paymentDraft = paymentDrafts[resource.id];
                    const openHistoryType =
                      resourceHistoryOpen?.resourceId === resource.id ? resourceHistoryOpen.type : null;
                    const deltaLabel =
                      metrics.intervalDelta > 0
                        ? "Долг"
                        : metrics.intervalDelta < 0
                        ? "Переплата"
                        : "Баланс";
                    const deltaClass =
                      metrics.intervalDelta > 0
                        ? "text-red-600"
                        : metrics.intervalDelta < 0
                        ? "text-green-600"
                        : "text-brand-black/70";
                    return (
                      <React.Fragment key={resource.id}>
                        <tr className={resource.isActive === false ? "opacity-60" : ""}>
                          <td className="px-2 py-1">
                            <input
                              type="color"
                              value={resource.color}
                              onChange={(e) => updateResource(resource.id, { color: e.target.value })}
                              className="w-6 h-6 rounded cursor-pointer border border-brand-gray"
                              title="Цвет"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="checkbox"
                              checked={resource.isActive !== false}
                              onChange={(e) => updateResource(resource.id, { isActive: e.target.checked })}
                              className="w-3 h-3 cursor-pointer"
                              title="Активность сотрудника"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={resource.firstName}
                              onChange={(e) => updateResource(resource.id, { firstName: e.target.value })}
                              className="w-24 text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={resource.lastName}
                              onChange={(e) => updateResource(resource.id, { lastName: e.target.value })}
                              className="w-28 text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={resource.nickname || ""}
                              onChange={(e) => updateResource(resource.id, { nickname: e.target.value })}
                              className="w-32 text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="Time Doctor"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <select
                              value={resource.roleId || ""}
                              onChange={(e) => updateResource(resource.id, { roleId: e.target.value || null })}
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                            >
                              <option value="">Без роли</option>
                              {roles
                                .slice()
                                .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                                .map(role => (
                                  <option key={role.id} value={role.id}>
                                    {role.name}
                                  </option>
                                ))}
                            </select>
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] text-brand-black/60">
                                Текущая: {formatLoadValue(currentLoad)} ч/нед
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={loadDraft?.load || ""}
                                  onChange={(e) => updateLoadDraft(resource.id, { load: e.target.value })}
                                  className="w-20 text-xs border border-brand-gray rounded px-1 py-0.5"
                                  placeholder="Новая"
                                />
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={loadDraft?.date || formatShortDateWithYear(new Date())}
                                  onChange={(e) => updateLoadDraft(resource.id, { date: e.target.value })}
                                  className="w-[88px] text-xs border border-brand-gray rounded px-1 py-0.5"
                                  placeholder="дд.мм.гг"
                                />
                                <button
                                  onClick={() => applyLoadDraft(resource.id)}
                                  className="px-2 py-0.5 text-[10px] border border-brand-yellow/60 rounded hover:bg-brand-yellow/10"
                                >
                                  Обновить
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] text-brand-black/60">
                                Текущая: {formatMoney(currentRate)}/ч
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  step="50"
                                  value={rateDraft?.rate || ""}
                                  onChange={(e) => updateRateDraft(resource.id, { rate: e.target.value })}
                                  className="w-20 text-xs border border-brand-gray rounded px-1 py-0.5"
                                  placeholder="Новая"
                                />
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={rateDraft?.date || formatShortDateWithYear(new Date())}
                                  onChange={(e) => updateRateDraft(resource.id, { date: e.target.value })}
                                  className="w-[88px] text-xs border border-brand-gray rounded px-1 py-0.5"
                                  placeholder="дд.мм.гг"
                                />
                                <button
                                  onClick={() => applyRateDraft(resource.id)}
                                  className="px-2 py-0.5 text-[10px] border border-brand-yellow/60 rounded hover:bg-brand-yellow/10"
                                >
                                  Обновить
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-1 text-right">{formatHoursValue(metrics.totalHours)}</td>
                          <td className="px-2 py-1 text-right">{formatMoney(metrics.totalCost)}</td>
                          <td className="px-2 py-1 text-right">{formatHoursValue(metrics.intervalHours)}</td>
                          <td className="px-2 py-1 text-right">{formatMoney(metrics.intervalCost)}</td>
                          <td className="px-2 py-1 text-right">{formatMoney(metrics.intervalPaid)}</td>
                          <td className={`px-2 py-1 text-right ${deltaClass}`}>
                            {formatMoney(metrics.intervalDelta)}
                            <span className="ml-1 text-[9px] text-brand-black/50">{deltaLabel}</span>
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="0"
                                step="50"
                                value={paymentDraft?.amount || ""}
                                onChange={(e) => updatePaymentDraft(resource.id, { amount: e.target.value })}
                                className="w-20 text-xs border border-brand-gray rounded px-1 py-0.5"
                                placeholder="Сумма"
                              />
                              <input
                                type="text"
                                inputMode="numeric"
                                value={paymentDraft?.date || formatShortDateWithYear(new Date())}
                                onChange={(e) => updatePaymentDraft(resource.id, { date: e.target.value })}
                                className="w-[88px] text-xs border border-brand-gray rounded px-1 py-0.5"
                                placeholder="дд.мм.гг"
                              />
                              <button
                                onClick={() => applyPaymentDraft(resource.id)}
                                className="px-2 py-0.5 text-[10px] border border-brand-gray rounded hover:bg-brand-gray/20"
                              >
                                + Выплата
                              </button>
                            </div>
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() => setExpandedResourceId(isExpanded ? null : resource.id)}
                                className="text-[10px] text-brand-black/60 hover:text-brand-black"
                              >
                                {isExpanded ? "Скрыть" : "Календарь"}
                              </button>
                              <button
                                onClick={() => {
                                  setResourceHistoryOpen(
                                    openHistoryType === "load"
                                      ? null
                                      : { resourceId: resource.id, type: "load" }
                                  );
                                }}
                                className={`text-[10px] ${
                                  openHistoryType === "load"
                                    ? "text-brand-black"
                                    : "text-brand-black/60 hover:text-brand-black"
                                }`}
                              >
                                История загрузки
                              </button>
                              <button
                                onClick={() => {
                                  setResourceHistoryOpen(
                                    openHistoryType === "rate"
                                      ? null
                                      : { resourceId: resource.id, type: "rate" }
                                  );
                                }}
                                className={`text-[10px] ${
                                  openHistoryType === "rate"
                                    ? "text-brand-black"
                                    : "text-brand-black/60 hover:text-brand-black"
                                }`}
                              >
                                История ставок
                              </button>
                              <button
                                onClick={() => {
                                  setResourceHistoryOpen(
                                    openHistoryType === "payment"
                                      ? null
                                      : { resourceId: resource.id, type: "payment" }
                                  );
                                }}
                                className={`text-[10px] ${
                                  openHistoryType === "payment"
                                    ? "text-brand-black"
                                    : "text-brand-black/60 hover:text-brand-black"
                                }`}
                              >
                                История выплат
                              </button>
                              <button
                                onClick={() => setResourceDeletePrompt({ resourceId: resource.id })}
                                className="text-[10px] text-red-500 hover:text-red-600"
                              >
                                Удалить
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr>
                            <td colSpan={15} className="px-2 py-3 border-t border-brand-gray/40">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-brand-black/60">Часы/день</span>
                                <span className="text-[10px] font-semibold text-brand-black">
                                  {calendar.workingHoursPerDay.toFixed(1)}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-2 mt-2">
                                {[
                                  { id: 1, label: "Пн" },
                                  { id: 2, label: "Вт" },
                                  { id: 3, label: "Ср" },
                                  { id: 4, label: "Чт" },
                                  { id: 5, label: "Пт" },
                                  { id: 6, label: "Сб" },
                                  { id: 0, label: "Вс" },
                                ].map(day => {
                                  const isChecked = calendar.workingDays.includes(day.id);
                                  return (
                                    <label key={day.id} className="flex items-center gap-1 text-[10px] text-brand-black/70">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => {
                                          const nextDays = isChecked
                                            ? calendar.workingDays.filter(d => d !== day.id)
                                            : [...calendar.workingDays, day.id];
                                          updateResourceCalendar(resource.id, { workingDays: nextDays });
                                        }}
                                        className="w-3 h-3 cursor-pointer"
                                      />
                                      {day.label}
                                    </label>
                                  );
                                })}
                              </div>

                              <div className="mt-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-brand-black/60">Отсутствия</span>
                                  <button
                                    onClick={() => addCalendarException(resource.id)}
                                    className="text-[10px] text-brand-black/60 hover:text-brand-black"
                                  >
                                    + Добавить
                                  </button>
                                </div>
                                {calendar.exceptions.map(exception => (
                                  <div key={exception.id} className="flex flex-wrap items-center gap-2 mt-2">
                                    <input
                                      type="date"
                                      value={formatDateInput(exception.startDate)}
                                      onChange={(e) =>
                                        updateCalendarException(resource.id, exception.id, {
                                          startDate: parseDateInput(e.target.value),
                                        })
                                      }
                                      className="text-xs border border-brand-gray rounded px-1 py-1"
                                    />
                                    <input
                                      type="date"
                                      value={formatDateInput(exception.endDate)}
                                      onChange={(e) =>
                                        updateCalendarException(resource.id, exception.id, {
                                          endDate: parseDateInput(e.target.value),
                                        })
                                      }
                                      className="text-xs border border-brand-gray rounded px-1 py-1"
                                    />
                                    <select
                                      value={exception.type}
                                      onChange={(e) =>
                                        updateCalendarException(resource.id, exception.id, {
                                          type: e.target.value as CalendarException["type"],
                                        })
                                      }
                                      className="text-xs border border-brand-gray rounded px-1 py-1"
                                    >
                                      <option value="vacation">Отпуск</option>
                                      <option value="sick">Больничный</option>
                                      <option value="dayoff">Отгул</option>
                                    </select>
                                    <input
                                      type="text"
                                      value={exception.description || ""}
                                      onChange={(e) =>
                                        updateCalendarException(resource.id, exception.id, {
                                          description: e.target.value,
                                        })
                                      }
                                      className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                                      placeholder="Комментарий"
                                    />
                                    <button
                                      onClick={() =>
                                        setCalendarExceptionDeletePrompt({
                                          resourceId: resource.id,
                                          exceptionId: exception.id,
                                        })
                                      }
                                      className="text-[10px] text-red-500 hover:text-red-600"
                                    >
                                      Удалить
                                    </button>
                                  </div>
                                ))}
                                {calendar.exceptions.length === 0 && (
                                  <div className="text-[10px] text-brand-black/40 mt-2">
                                    Нет записей
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                        {openHistoryType && (
                          <tr>
                            <td colSpan={15} className="px-2 py-3 border-t border-brand-gray/40">
                              {(() => {
                                const today = normalizeDate(new Date()).getTime();
                                if (openHistoryType === "load") {
                                  const entries = resourceLoadsByResource.get(resource.id) || [];
                                  const hasBackdated = entries.some(entry =>
                                    isCrewEntryBackdated(resource.id, "load", entry.id, entry.effectiveDate)
                                  );
                                  return (
                                    <div className="flex flex-col gap-2">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-semibold text-brand-black">
                                          История загрузки
                                        </span>
                                        {hasBackdated && (
                                          <span className="text-[10px] text-red-600">
                                            Изменения задним числом пересчитывают данные
                                          </span>
                                        )}
                                      </div>
                                      <div className="overflow-auto border border-brand-gray/40 rounded">
                                        <table className="min-w-[560px] w-full text-[10px]">
                                          <thead className="bg-surface-muted">
                                            <tr className="text-brand-black/60">
                                              <th className="px-2 py-1 text-left">Дата</th>
                                              <th className="px-2 py-1 text-left">Загрузка (ч/нед)</th>
                                              <th className="px-2 py-1 text-left">Статус</th>
                                              <th className="px-2 py-1 text-left">Действия</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {entries.map(entry => {
                                              const isBackdated = isCrewEntryBackdated(
                                                resource.id,
                                                "load",
                                                entry.id,
                                                entry.effectiveDate
                                              );
                                              return (
                                                <tr key={entry.id}>
                                                  <td className="px-2 py-1">
                                                    <input
                                                      type="date"
                                                      value={formatDateInput(entry.effectiveDate)}
                                                      onChange={(e) =>
                                                        requestCrewEntryUpdate("load", resource.id, entry.id, {
                                                          effectiveDate: parseDateInput(e.target.value),
                                                        })
                                                      }
                                                      className="text-[10px] border border-brand-gray rounded px-1 py-0.5"
                                                    />
                                                  </td>
                                                  <td className="px-2 py-1">
                                                    <input
                                                      type="text"
                                                      inputMode="decimal"
                                                      value={formatDecimalInput(entry.maxUnits ?? null, 2)}
                                                      onChange={(e) => {
                                                        const parsed = parseLocaleNumber(e.target.value);
                                                        if (parsed === null) return;
                                                        requestCrewEntryUpdate("load", resource.id, entry.id, {
                                                          maxUnits: roundUpTo(parsed, 2),
                                                        });
                                                      }}
                                                      className="w-24 text-[10px] border border-brand-gray rounded px-1 py-0.5"
                                                    />
                                                  </td>
                                                  <td className="px-2 py-1">
                                                    {isBackdated && (
                                                      <span className="text-[9px] text-red-600">
                                                        задним числом
                                                      </span>
                                                    )}
                                                  </td>
                                                  <td className="px-2 py-1">
                                                    <button
                                                      onClick={() => requestCrewEntryDelete("load", resource.id, entry.id)}
                                                      className="text-[10px] text-red-500 hover:text-red-600"
                                                    >
                                                      Удалить
                                                    </button>
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                            {entries.length === 0 && (
                                              <tr>
                                                <td colSpan={4} className="px-2 py-2 text-brand-black/40">
                                                  Нет изменений
                                                </td>
                                              </tr>
                                            )}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  );
                                }

                                if (openHistoryType === "rate") {
                                  const entries = resourceRatesByResource.get(resource.id) || [];
                                  const hasBackdated = entries.some(entry =>
                                    isCrewEntryBackdated(resource.id, "rate", entry.id, entry.effectiveDate)
                                  );
                                  return (
                                    <div className="flex flex-col gap-2">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-semibold text-brand-black">
                                          История ставок
                                        </span>
                                        {hasBackdated && (
                                          <span className="text-[10px] text-red-600">
                                            Изменения задним числом пересчитывают данные
                                          </span>
                                        )}
                                      </div>
                                      <div className="overflow-auto border border-brand-gray/40 rounded">
                                        <table className="min-w-[560px] w-full text-[10px]">
                                          <thead className="bg-surface-muted">
                                            <tr className="text-brand-black/60">
                                              <th className="px-2 py-1 text-left">Дата</th>
                                              <th className="px-2 py-1 text-left">Ставка (за час)</th>
                                              <th className="px-2 py-1 text-left">Статус</th>
                                              <th className="px-2 py-1 text-left">Действия</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {entries.map(entry => {
                                              const isBackdated = isCrewEntryBackdated(
                                                resource.id,
                                                "rate",
                                                entry.id,
                                                entry.effectiveDate
                                              );
                                              return (
                                                <tr key={entry.id}>
                                                  <td className="px-2 py-1">
                                                    <input
                                                      type="date"
                                                      value={formatDateInput(entry.effectiveDate)}
                                                      onChange={(e) =>
                                                        requestCrewEntryUpdate("rate", resource.id, entry.id, {
                                                          effectiveDate: parseDateInput(e.target.value),
                                                        })
                                                      }
                                                      className="text-[10px] border border-brand-gray rounded px-1 py-0.5"
                                                    />
                                                  </td>
                                                  <td className="px-2 py-1">
                                                    <input
                                                      type="text"
                                                      inputMode="decimal"
                                                      value={formatDecimalInput(entry.hourlyRate ?? null, 2)}
                                                      onChange={(e) => {
                                                        const parsed = parseLocaleNumber(e.target.value);
                                                        if (parsed === null) return;
                                                        requestCrewEntryUpdate("rate", resource.id, entry.id, {
                                                          hourlyRate: roundUpTo(parsed, 2),
                                                        });
                                                      }}
                                                      className="w-24 text-[10px] border border-brand-gray rounded px-1 py-0.5"
                                                    />
                                                  </td>
                                                  <td className="px-2 py-1">
                                                    {isBackdated && (
                                                      <span className="text-[9px] text-red-600">
                                                        задним числом
                                                      </span>
                                                    )}
                                                  </td>
                                                  <td className="px-2 py-1">
                                                    <button
                                                      onClick={() => requestCrewEntryDelete("rate", resource.id, entry.id)}
                                                      className="text-[10px] text-red-500 hover:text-red-600"
                                                    >
                                                      Удалить
                                                    </button>
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                            {entries.length === 0 && (
                                              <tr>
                                                <td colSpan={4} className="px-2 py-2 text-brand-black/40">
                                                  Нет изменений
                                                </td>
                                              </tr>
                                            )}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  );
                                }

                                const entries = resourcePaymentsByResource.get(resource.id) || [];
                                const hasBackdated = entries.some(entry =>
                                  isCrewEntryBackdated(resource.id, "payment", entry.id, entry.date)
                                );
                                return (
                                  <div className="flex flex-col gap-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-semibold text-brand-black">
                                        История выплат
                                      </span>
                                      {hasBackdated && (
                                        <span className="text-[10px] text-red-600">
                                          Изменения задним числом пересчитывают данные
                                        </span>
                                      )}
                                    </div>
                                    <div className="overflow-auto border border-brand-gray/40 rounded">
                                      <table className="min-w-[560px] w-full text-[10px]">
                                        <thead className="bg-surface-muted">
                                          <tr className="text-brand-black/60">
                                            <th className="px-2 py-1 text-left">Дата</th>
                                            <th className="px-2 py-1 text-left">Сумма</th>
                                            <th className="px-2 py-1 text-left">Статус</th>
                                            <th className="px-2 py-1 text-left">Действия</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {entries.map(entry => {
                                            const isBackdated = isCrewEntryBackdated(
                                              resource.id,
                                              "payment",
                                              entry.id,
                                              entry.date
                                            );
                                            return (
                                              <tr key={entry.id}>
                                                <td className="px-2 py-1">
                                                  <input
                                                    type="date"
                                                    value={formatDateInput(entry.date)}
                                                    onChange={(e) =>
                                                      requestCrewEntryUpdate("payment", resource.id, entry.id, {
                                                        date: parseDateInput(e.target.value),
                                                      })
                                                    }
                                                    className="text-[10px] border border-brand-gray rounded px-1 py-0.5"
                                                  />
                                                </td>
                                                <td className="px-2 py-1">
                                                  <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={formatDecimalInput(entry.amount ?? null, 2)}
                                                    onChange={(e) => {
                                                      const parsed = parseLocaleNumber(e.target.value);
                                                      if (parsed === null) return;
                                                      requestCrewEntryUpdate("payment", resource.id, entry.id, {
                                                        amount: roundUpTo(parsed, 2),
                                                      });
                                                    }}
                                                    className="w-24 text-[10px] border border-brand-gray rounded px-1 py-0.5"
                                                  />
                                                </td>
                                                <td className="px-2 py-1">
                                                  {isBackdated && (
                                                    <span className="text-[9px] text-red-600">
                                                      задним числом
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="px-2 py-1">
                                                  <button
                                                    onClick={() => requestCrewEntryDelete("payment", resource.id, entry.id)}
                                                    className="text-[10px] text-red-500 hover:text-red-600"
                                                  >
                                                    Удалить
                                                  </button>
                                                </td>
                                              </tr>
                                            );
                                          })}
                                          {entries.length === 0 && (
                                            <tr>
                                              <td colSpan={4} className="px-2 py-2 text-brand-black/40">
                                                Нет выплат
                                              </td>
                                            </tr>
                                          )}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                );
                              })()}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {resources.length === 0 && (
                    <tr>
                      <td colSpan={15} className="px-3 py-4 text-center text-brand-black/40">
                        Добавьте сотрудников для назначения
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "services" && (
        <div className="order-30 flex-1 overflow-auto bg-white">
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-brand-black">Каталог</h3>
            </div>

            <div className="flex items-center gap-2">
              {[
                { id: "roles", label: "Роли" },
                { id: "team", label: "Команда" },
                { id: "taskTypes", label: "Типы задач" },
                { id: "epicTypes", label: "Типы эпиков" },
                { id: "services", label: "Сервисы" },
              ].map(tab => (
                <button
                  key={`dict-services-${tab.id}`}
                  type="button"
                  onClick={() => {
                    const next = tab.id as DictTab;
                    setDictTab(next);
                    if (next === "team") {
                      setActiveTab("team");
                      return;
                    }
                    if (next === "services") {
                      setActiveTab("services");
                      return;
                    }
                    setActiveTab("dict");
                  }}
                  className={`px-2 py-1 text-xs rounded-md border transition-colors ${
                    dictTab === tab.id
                      ? "bg-accent-soft border-brand-yellow/70 text-brand-black"
                      : "border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-brand-black">Сервисы</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addServiceExpense("plan")}
                  className="px-3 py-1.5 text-[10px] rounded-md border border-brand-black/60 text-brand-black hover:bg-brand-black/10"
                >
                  + Добавить план
                </button>
                <button
                  type="button"
                  onClick={() => addServiceExpense("actual")}
                  className="px-3 py-1.5 text-[10px] rounded-md border border-brand-yellow/60 text-brand-black hover:bg-brand-yellow/10"
                >
                  + Добавить расход
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">План, $</div>
                <div className="text-lg font-semibold text-brand-black">
                  {formatMoney(serviceTotals.plan)}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Факт, $</div>
                <div className="text-lg font-semibold text-brand-black">
                  {formatMoney(serviceTotals.actual)}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Отклонение</div>
                <div
                  className={`text-lg font-semibold ${
                    serviceTotals.variance > 0
                      ? "text-red-600"
                      : serviceTotals.variance < 0
                      ? "text-green-600"
                      : "text-brand-black"
                  }`}
                >
                  {formatMoney(serviceTotals.variance)}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="border border-brand-gray rounded-md overflow-hidden">
                <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">План</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-white">
                      <tr className="text-[10px] text-brand-black/60">
                        <th className="px-3 py-2 text-left">Сервис</th>
                        <th className="px-3 py-2 text-left">Дата</th>
                        <th className="px-3 py-2 text-right">Сумма, $</th>
                        <th className="px-3 py-2 text-left">Комментарий</th>
                        <th className="px-3 py-2 text-left">Действия</th>
                      </tr>
                    </thead>
                    <tbody>
                      {serviceExpensesByKind.plan.map(expense => (
                        <tr key={expense.id} className="border-b border-brand-gray/60">
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={expense.name}
                              onChange={(e) => updateServiceExpense(expense.id, { name: e.target.value })}
                              className="w-full text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={formatDateKey(expense.date)}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                updateServiceExpense(expense.id, { date: parseDateKey(e.target.value) });
                              }}
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={formatDecimalInput(expense.amount, 2)}
                              onChange={(e) => {
                                const parsed = parseLocaleNumber(e.target.value);
                                updateServiceExpense(expense.id, { amount: parsed ? roundUpTo(parsed, 2) : 0 });
                              }}
                              className="w-28 text-xs border border-brand-gray rounded px-2 py-1 text-right"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={expense.note ?? ""}
                              onChange={(e) => updateServiceExpense(expense.id, { note: e.target.value })}
                              className="w-full text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setServiceExpenseDeletePrompt({ expenseId: expense.id })}
                              className="text-[10px] text-red-500 hover:text-red-600"
                            >
                              Удалить
                            </button>
                          </td>
                        </tr>
                      ))}
                      {serviceExpensesByKind.plan.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-brand-black/40">
                            Нет запланированных сервисов
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border border-brand-gray rounded-md overflow-hidden">
                <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">Факт</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-white">
                      <tr className="text-[10px] text-brand-black/60">
                        <th className="px-3 py-2 text-left">Сервис</th>
                        <th className="px-3 py-2 text-left">Дата</th>
                        <th className="px-3 py-2 text-right">Сумма, $</th>
                        <th className="px-3 py-2 text-left">Комментарий</th>
                        <th className="px-3 py-2 text-left">Действия</th>
                      </tr>
                    </thead>
                    <tbody>
                      {serviceExpensesByKind.actual.map(expense => (
                        <tr key={expense.id} className="border-b border-brand-gray/60">
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={expense.name}
                              onChange={(e) => updateServiceExpense(expense.id, { name: e.target.value })}
                              className="w-full text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={formatDateKey(expense.date)}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                updateServiceExpense(expense.id, { date: parseDateKey(e.target.value) });
                              }}
                              className="text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={formatDecimalInput(expense.amount, 2)}
                              onChange={(e) => {
                                const parsed = parseLocaleNumber(e.target.value);
                                updateServiceExpense(expense.id, { amount: parsed ? roundUpTo(parsed, 2) : 0 });
                              }}
                              className="w-28 text-xs border border-brand-gray rounded px-2 py-1 text-right"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={expense.note ?? ""}
                              onChange={(e) => updateServiceExpense(expense.id, { note: e.target.value })}
                              className="w-full text-xs border border-brand-gray rounded px-2 py-1"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setServiceExpenseDeletePrompt({ expenseId: expense.id })}
                              className="text-[10px] text-red-500 hover:text-red-600"
                            >
                              Удалить
                            </button>
                          </td>
                        </tr>
                      ))}
                      {serviceExpensesByKind.actual.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-brand-black/40">
                            Нет фактических расходов по сервисам
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {periodReportMarkdownOpen && (
        <div className="fixed inset-0 bg-black/40 z-[1700] flex items-center justify-center">
          <div className="bg-white rounded-lg p-4 shadow-xl w-full max-w-4xl max-h-[80vh] overflow-hidden flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-brand-black">Текст отчета</h3>
                <div className="text-[10px] text-brand-black/60">{periodReportMarkdownTitle || "Периодический отчет"}</div>
              </div>
              <button
                type="button"
                onClick={() => setPeriodReportMarkdownOpen(false)}
                className="px-2 py-1 text-[10px] rounded border border-brand-gray text-brand-black hover:bg-brand-gray/20"
              >
                Закрыть
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPeriodReportMarkdown}
                className="px-3 py-1.5 text-[10px] rounded border border-brand-gray text-brand-black hover:bg-brand-gray/20"
              >
                Копировать
              </button>
              <button
                type="button"
                onClick={handleDownloadPeriodReportMarkdown}
                className="px-3 py-1.5 text-[10px] rounded border border-brand-gray text-brand-black hover:bg-brand-gray/20"
              >
                Скачать .md
              </button>
            </div>

            <textarea
              readOnly
              value={periodReportMarkdown}
              className="w-full flex-1 min-h-[320px] text-[11px] font-mono border border-brand-gray rounded p-3 bg-surface-muted/20 text-brand-black"
            />
          </div>
        </div>
      )}

      {activeTab === "budget" && (
        <div className="order-30 flex-1 overflow-auto bg-white">
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-brand-black">Budget</h3>
              <div className="flex items-center gap-3">
                <input
                  ref={budgetFileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleBudgetFileChange}
                />
                <button
                  type="button"
                  onClick={() => budgetFileInputRef.current?.click()}
                  className="px-3 py-1.5 text-[10px] rounded-md border border-brand-black/60 text-brand-black hover:bg-brand-black/10"
                >
                  Импорт бюджета CSV
                </button>
                <input
                  ref={timeDoctorFileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleTimeDoctorFileChange}
                />
                <button
                  type="button"
                  onClick={() => timeDoctorFileInputRef.current?.click()}
                  className="px-3 py-1.5 text-[10px] rounded-md border border-brand-yellow/60 text-brand-black hover:bg-brand-yellow/10"
                >
                  Импорт Time Doctor
                </button>
              <span className="text-[10px] text-brand-black/60">
                Факт считается по ручному вводу часов
              </span>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-3">
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">План, ч</div>
                <div className="text-lg font-semibold text-brand-black">
                  {formatHoursValue(budgetSummary.totalPlanHours)}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Факт, ч</div>
                <div className="text-lg font-semibold text-brand-black">
                  {formatHoursValue(budgetSummary.totalActualHours)}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">План, $</div>
                <div className="text-lg font-semibold text-brand-black">
                  {formatMoney(budgetSummary.totalPlan)}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Факт, $</div>
                <div className="text-lg font-semibold text-brand-black">
                  {formatMoney(budgetSummary.totalActual)}
                </div>
              </div>
              <div className="rounded-md border border-brand-gray bg-white px-3 py-2">
                <div className="text-[10px] text-brand-black/60">Отклонение</div>
                <div
                  className={`text-lg font-semibold ${
                    budgetSummary.totalVariance > 0
                      ? "text-red-600"
                      : budgetSummary.totalVariance < 0
                      ? "text-green-600"
                      : "text-brand-black"
                  }`}
                >
                  {formatMoney(budgetSummary.totalVariance)}
                </div>
              </div>
            </div>

            {budgetSummary.analysisPlanNote && (
              <div className="text-[10px] text-brand-black/50">
                {budgetSummary.analysisPlanNote}
              </div>
            )}
            {!budgetSummary.analysisPlanNote && pastPeriodDatasetError && (
              <div className="text-[10px] text-red-600">
                {pastPeriodDatasetError}
              </div>
            )}

            {budgetSummary.groupRows.length > 0 && (
              <div className="border border-brand-gray rounded-md overflow-hidden">
                <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                  Свод по группам
                </div>
                <div className="divide-y divide-brand-gray/60">
                  {budgetSummary.groupRows.map(row => (
                    <div key={row.group.id} className="flex items-center justify-between px-4 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.group.color }} />
                        <span className="text-brand-black">{row.group.name}</span>
                      </div>
                      <div className="flex items-center gap-4 text-brand-black/70">
                        <span>План: {formatMoney(row.plan)}</span>
                        <span>Факт: {formatMoney(row.actual)}</span>
                        <span
                          className={
                            row.variance > 0
                              ? "text-red-600"
                              : row.variance < 0
                              ? "text-green-600"
                              : "text-brand-black/70"
                          }
                        >
                          Δ {formatMoney(row.variance)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                Детализация по назначениям
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  {renderTableHead("budgetAssignments", budgetDetailColumns)}
                  <tbody>
                    {budgetDetailGroups.map(group => (
                      <React.Fragment key={group.key}>
                        {group.label && (
                          <tr className="bg-surface-muted/60">
                            <td
                              colSpan={budgetDetailColumns.length}
                              className="px-3 py-2 text-[10px] font-semibold text-brand-black/70"
                            >
                              {group.label}
                        </td>
                          </tr>
                        )}
                        {group.rows.map(row => (
                          <tr
                            key={`${row.task.id}-${row.resource.id}`}
                            className="border-b border-brand-gray/60"
                          >
                            {budgetDetailColumns.map(column => {
                              const baseText =
                                column.key === "task" || column.key === "date"
                                  ? "text-brand-black"
                                  : "text-brand-black/70";
                              return (
                                <td
                                  key={`${row.task.id}-${row.resource.id}-${column.key}`}
                                  className={`px-3 py-2 ${baseText} ${getTableAlignClass(column.align)}`}
                                >
                                  {column.render(row)}
                        </td>
                              );
                            })}
                      </tr>
                    ))}
                      </React.Fragment>
                    ))}
                    {budgetDetailGroups.length === 0 && (
                      <tr>
                        <td colSpan={budgetDetailColumns.length} className="px-3 py-4 text-center text-brand-black/40">
                          Нет назначений для расчета бюджета
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "analytics" && (
        <div className="order-40 flex-1 overflow-auto bg-white">
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-brand-black">Analytics</h3>
              <span className="text-[10px] text-brand-black/60">
                Факт до последней даты ввода, далее план по загрузке и ставкам
              </span>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Bottleneck-анализ</span>
                {renderAnalyticsIntervalControls()}
              </div>
              <div className="p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-3 text-[10px]">
                  <label className="flex items-center gap-2">
                    <span className="text-brand-black/60">Режим</span>
                    <select
                      value={bottleneckMode}
                      onChange={(event) => setBottleneckMode(event.target.value as BottleneckMode)}
                      className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                    >
                      <option value="hybrid_forecast">Факт прошлого + план будущего</option>
                      <option value="past_fact">Факт прошлого периода</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2">
                    <span className="text-brand-black/60">Тип периода</span>
                    <select
                      value={bottleneckPastPeriodKind}
                      onChange={(event) =>
                        setBottleneckPastPeriodKind(event.target.value as BottleneckPastPeriodKind)
                      }
                      className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                    >
                      <option value="week">Недели</option>
                      <option value="cycle">Циклы</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2">
                    <span className="text-brand-black/60">Прошлый период</span>
                    <select
                      value={bottleneckAnalysis.selectedPastPeriodId || ""}
                      onChange={(event) => setBottleneckPastPeriodId(event.target.value)}
                      disabled={bottleneckAnalysis.pastPeriodOptions.length === 0}
                      className="min-w-44 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black disabled:opacity-50"
                    >
                      {bottleneckAnalysis.pastPeriodOptions.length === 0 && (
                        <option value="">Нет закрытых периодов</option>
                      )}
                      {bottleneckAnalysis.pastPeriodOptions.map((period) => (
                        <option key={period.id} value={period.id}>
                          {period.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="text-[10px] text-brand-black/60">
                  {bottleneckAnalysis.selectedPastPeriodLabel ? (
                    <span>
                      Выбран период: <span className="text-brand-black">{bottleneckAnalysis.selectedPastPeriodLabel}</span>
                    </span>
                  ) : (
                    <span>Выберите закрытый период для расчёта.</span>
                  )}
                  {bottleneckAnalysis.mode === "hybrid_forecast" && bottleneckAnalysis.dataBoundaryDate && (
                    <span className="ml-3">
                      Граница факт/план: <span className="text-brand-black">{formatShortDateWithYear(bottleneckAnalysis.dataBoundaryDate)}</span>
                    </span>
                  )}
                </div>

                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                    % загрузки критического пути по ресурсам
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-brand-gray/60 bg-surface-muted/50">
                          <th className="px-3 py-2 text-left">Сотрудник</th>
                          <th className="px-3 py-2 text-right">CP часы</th>
                          <th className="px-3 py-2 text-right">Емкость окна</th>
                          <th className="px-3 py-2 text-right">Загрузка, %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bottleneckAnalysis.cpRows.map((row) => (
                          <tr key={row.resourceId} className="border-b border-brand-gray/60">
                            <td className="px-3 py-2 text-brand-black">{row.resourceName}</td>
                            <td className="px-3 py-2 text-right text-brand-black/70">{formatLoadValue(row.cpHours)}</td>
                            <td className="px-3 py-2 text-right text-brand-black/70">{formatLoadValue(row.capacityHours)}</td>
                            <td className="px-3 py-2 text-right text-brand-black/70">{row.cpLoadPercent.toFixed(1)}%</td>
                          </tr>
                        ))}
                        {bottleneckAnalysis.cpRows.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-3 py-4 text-center text-brand-black/40">
                              Нет данных по критическому пути для выбранного диапазона
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {bottleneckMode === "hybrid_forecast" && (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                        Очередь задач по исполнителям (backlog, дней)
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-brand-gray/60 bg-surface-muted/50">
                              <th className="px-3 py-2 text-left">Сотрудник</th>
                              <th className="px-3 py-2 text-right">Остаток, ч</th>
                              <th className="px-3 py-2 text-right">Ср. доступно/день</th>
                              <th className="px-3 py-2 text-right">Backlog, дн.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {bottleneckAnalysis.backlogRows.map((row) => (
                              <tr key={row.resourceId} className="border-b border-brand-gray/60">
                                <td className="px-3 py-2 text-brand-black">{row.resourceName}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">{formatLoadValue(row.remainingHours)}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">{formatLoadValue(row.avgAvailableHoursPerDay)}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {row.backlogDays === null ? "—" : row.backlogDays.toFixed(1)}
                                </td>
                              </tr>
                            ))}
                            {bottleneckAnalysis.backlogRows.length === 0 && (
                              <tr>
                                <td colSpan={4} className="px-3 py-4 text-center text-brand-black/40">
                                  Нет незавершённых задач для расчёта backlog
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                        Топ-3 задачи, сдвигающие дедлайн
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-brand-gray/60 bg-surface-muted/50">
                              <th className="px-3 py-2 text-left">Задача</th>
                              <th className="px-3 py-2 text-right">Сдвиг дедлайна, дн.</th>
                              <th className="px-3 py-2 text-right">Часы задачи</th>
                            </tr>
                          </thead>
                          <tbody>
                            {bottleneckAnalysis.deadlineImpactRows.map((row) => (
                              <tr key={row.taskId} className="border-b border-brand-gray/60">
                                <td className="px-3 py-2 text-brand-black">{row.taskName}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">{row.deadlineShiftDays}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">{formatLoadValue(row.taskWorkHours)}</td>
                              </tr>
                            ))}
                            {bottleneckAnalysis.deadlineImpactRows.length === 0 && (
                              <tr>
                                <td colSpan={3} className="px-3 py-4 text-center text-brand-black/40">
                                  Нет задач с положительным сдвигом дедлайна
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                    Weekly heatmap загрузки ресурсов
                  </div>
                  {bottleneckAnalysis.heatmapColumns.length === 0 ? (
                    <div className="px-3 py-4 text-[10px] text-brand-black/40">
                      Нет недель в выбранном диапазоне.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-[820px] w-full text-xs">
                        <thead>
                          <tr className="border-b border-brand-gray/60 bg-surface-muted/50">
                            <th className="px-3 py-2 text-left">Сотрудник</th>
                            {bottleneckAnalysis.heatmapColumns.map((column) => (
                              <th key={column.periodId} className="px-2 py-2 text-center text-[10px]">
                                {column.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {bottleneckAnalysis.heatmapRows.map((row) => (
                            <tr key={row.resourceId} className="border-b border-brand-gray/60">
                              <td className="px-3 py-2 text-brand-black">{row.resourceName}</td>
                              {row.cells.map((cell) => {
                                const cellClass =
                                  cell.percent > 100
                                    ? "bg-danger-soft"
                                    : cell.percent >= 80
                                    ? "bg-brand-gray/60"
                                    : cell.percent >= 60
                                    ? "bg-accent-soft"
                                    : "bg-success-soft";
                                return (
                                  <td
                                    key={`${row.resourceId}-${cell.periodId}`}
                                    className={`px-2 py-2 text-center text-brand-black/70 ${cellClass}`}
                                    title={`Часы: ${formatLoadValue(cell.hours)} | Емкость: ${formatLoadValue(cell.capacityHours)} | ${cell.percent.toFixed(1)}%`}
                                  >
                                    {formatLoadValue(cell.hours)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                          {bottleneckAnalysis.heatmapRows.length === 0 && (
                            <tr>
                              <td
                                colSpan={bottleneckAnalysis.heatmapColumns.length + 1}
                                className="px-3 py-4 text-center text-brand-black/40"
                              >
                                Нет активных сотрудников для построения heatmap
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Автоотчет периода</span>
                <span className="text-[10px] font-normal text-brand-black/60">
                  Формирование плана и план-факта по Daily/Weekly/Cycle/Quarter
                </span>
              </div>

              <div className="p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                  <label className="flex items-center gap-1">
                    <span className="text-brand-black/60">Тип периода</span>
                    <select
                      value={periodReportKind}
                      onChange={(event) => setPeriodReportKind(event.target.value as PeriodReportKind)}
                      className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                    >
                      <option value="day">Daily</option>
                      <option value="week">Weekly</option>
                      <option value="cycle">Cycle</option>
                      <option value="quarter">Quarter</option>
                    </select>
                  </label>

                  {periodReportKind === "day" ? (
                    <label className="flex items-center gap-1">
                      <span className="text-brand-black/60">Дата</span>
                      <input
                        type="date"
                        value={periodReportDay}
                        onChange={(event) => setPeriodReportDay(event.target.value)}
                        className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                      />
                    </label>
                  ) : (
                    <label className="flex items-center gap-1">
                      <span className="text-brand-black/60">Период</span>
                      <select
                        value={periodReportPeriodId}
                        onChange={(event) => setPeriodReportPeriodId(event.target.value)}
                        className="min-w-44 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                      >
                        {periodReportPeriods.map(period => (
                          <option key={period.id} value={period.id}>
                            {period.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <span className="text-brand-black/50">
                    {renderReportRangeLabel(selectedPeriodReportRange)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGeneratePeriodPlan}
                    disabled={periodReportLoading || !selectedPeriodReportRange}
                    className="px-3 py-1.5 rounded border border-brand-yellow/70 text-[10px] text-brand-black bg-brand-yellow/30 hover:bg-brand-yellow/50 disabled:opacity-50"
                  >
                    Сформировать план периода
                  </button>
                  <button
                    type="button"
                    onClick={handleGeneratePeriodPlanFact}
                    disabled={periodReportLoading || !selectedPeriodReportRange}
                    className="px-3 py-1.5 rounded border border-brand-gray text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                  >
                    Сформировать план-факт
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodReportMarkdownOpen(true)}
                    disabled={!periodReportMarkdown}
                    className="px-3 py-1.5 rounded border border-brand-gray text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                  >
                    Открыть текст отчета
                  </button>
                  {periodReportLoading && (
                    <span className="text-[10px] text-brand-black/60">Формирование...</span>
                  )}
                  {periodReportError && (
                    <span className="text-[10px] text-red-600">{periodReportError}</span>
                  )}
                </div>

                {periodPlanReport && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[10px]">
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">План</div>
                        <div className="text-brand-black">
                          {formatLoadValue(periodPlanReport.summary.plannedHours)} ч •{" "}
                          {formatMoney(periodPlanReport.summary.plannedCost)}
                        </div>
                      </div>
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Прогресс (план)</div>
                        <div className="text-brand-black">
                          {periodPlanReport.summary.plannedProgressStart === null ||
                          periodPlanReport.summary.plannedProgressEnd === null ||
                          periodPlanReport.summary.plannedProgressDelta === null
                            ? "—"
                            : `${periodPlanReport.summary.plannedProgressStart.toFixed(2)}% -> ${periodPlanReport.summary.plannedProgressEnd.toFixed(2)}% (Δ ${periodPlanReport.summary.plannedProgressDelta.toFixed(2)}%)`}
                        </div>
                      </div>
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Себестоимость 1%</div>
                        <div className="text-brand-black">
                          {periodPlanReport.summary.plannedCostPer1Percent === null
                            ? "—"
                            : formatMoney(periodPlanReport.summary.plannedCostPer1Percent)}
                        </div>
                      </div>
                    </div>

                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                        План по группам
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-brand-gray/60 bg-white">
                              <th className="px-3 py-2 text-left">Группа</th>
                              <th className="px-3 py-2 text-right">План, ч</th>
                              <th className="px-3 py-2 text-right">План, $</th>
                              <th className="px-3 py-2 text-right">План, %</th>
                              <th className="px-3 py-2 text-right">Себестоимость 1%</th>
                            </tr>
                          </thead>
                          <tbody>
                            {periodPlanReport.groupRows.map(row => (
                              <tr key={row.groupId} className="border-b border-brand-gray/60">
                                <td className="px-3 py-2 text-brand-black">{row.groupLabel}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.plannedHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.plannedCost)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {row.plannedProgressStart === null ||
                                  row.plannedProgressEnd === null ||
                                  row.plannedProgressDelta === null
                                    ? "—"
                                    : `${row.plannedProgressStart.toFixed(2)} -> ${row.plannedProgressEnd.toFixed(2)} (Δ ${row.plannedProgressDelta.toFixed(2)})`}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {row.plannedCostPer1Percent === null ? "—" : formatMoney(row.plannedCostPer1Percent)}
                                </td>
                              </tr>
                            ))}
                            {periodPlanReport.groupRows.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-3 py-4 text-center text-brand-black/40">
                                  Нет данных по группам
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                        Кто что делает (сотрудник → задачи)
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-brand-gray/60 bg-white">
                              <th className="px-3 py-2 text-left">Сотрудник</th>
                              <th className="px-3 py-2 text-left">Задача</th>
                              <th className="px-3 py-2 text-left">Группа</th>
                              <th className="px-3 py-2 text-right">План, ч</th>
                              <th className="px-3 py-2 text-right">План, $</th>
                            </tr>
                          </thead>
                          <tbody>
                            {periodPlanReport.resourceTaskRows.map(row => (
                              <tr key={`${row.resourceId}-${row.taskId}`} className="border-b border-brand-gray/60">
                                <td className="px-3 py-2 text-brand-black">{row.resourceLabel}</td>
                                <td className="px-3 py-2 text-brand-black/80">{row.taskLabel}</td>
                                <td className="px-3 py-2 text-brand-black/70">{row.groupLabel}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.plannedHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.plannedCost)}
                                </td>
                              </tr>
                            ))}
                            {periodPlanReport.resourceTaskRows.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-3 py-4 text-center text-brand-black/40">
                                  Нет задач в выбранном периоде
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {periodPlanFactReport && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[10px]">
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Часы</div>
                        <div className="text-brand-black">
                          План: {formatLoadValue(periodPlanFactReport.summary.plannedHours)} • Факт:{" "}
                          {formatLoadValue(periodPlanFactReport.summary.actualHours)} • Δ{" "}
                          {formatLoadValue(periodPlanFactReport.summary.deltaHours)}
                        </div>
                      </div>
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Бюджет total</div>
                        <div className="text-brand-black">
                          План: {formatMoney(periodPlanFactReport.summary.plannedCost)} • Факт:{" "}
                          {formatMoney(periodPlanFactReport.summary.actualCost)} • Δ{" "}
                          {formatMoney(periodPlanFactReport.summary.deltaCost)}
                        </div>
                      </div>
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Себестоимость 1%</div>
                        <div className="text-brand-black">
                          План:{" "}
                          {periodPlanFactReport.summary.plannedCostPer1Percent === null
                            ? "—"
                            : formatMoney(periodPlanFactReport.summary.plannedCostPer1Percent)}{" "}
                          • Факт:{" "}
                          {periodPlanFactReport.summary.actualCostPer1Percent === null
                            ? "—"
                            : formatMoney(periodPlanFactReport.summary.actualCostPer1Percent)}
                        </div>
                      </div>
                    </div>

                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                        План-факт по группам
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-brand-gray/60 bg-white">
                              <th className="px-3 py-2 text-left">Группа</th>
                              <th className="px-3 py-2 text-right">План, ч</th>
                              <th className="px-3 py-2 text-right">Факт, ч</th>
                              <th className="px-3 py-2 text-right">Δ, ч</th>
                              <th className="px-3 py-2 text-right">План, $</th>
                              <th className="px-3 py-2 text-right">Факт, $</th>
                              <th className="px-3 py-2 text-right">Δ, $</th>
                              <th className="px-3 py-2 text-right">Себест. 1% план</th>
                              <th className="px-3 py-2 text-right">Себест. 1% факт</th>
                            </tr>
                          </thead>
                          <tbody>
                            {periodPlanFactReport.groupRows.map(row => (
                              <tr key={row.groupId} className="border-b border-brand-gray/60">
                                <td className="px-3 py-2 text-brand-black">{row.groupLabel}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.plannedHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.actualHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.deltaHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.plannedCost)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.actualCost)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.deltaCost)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {row.plannedCostPer1Percent === null ? "—" : formatMoney(row.plannedCostPer1Percent)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {row.actualCostPer1Percent === null ? "—" : formatMoney(row.actualCostPer1Percent)}
                                </td>
                              </tr>
                            ))}
                            {periodPlanFactReport.groupRows.length === 0 && (
                              <tr>
                                <td colSpan={9} className="px-3 py-4 text-center text-brand-black/40">
                                  Нет данных для выбранного периода
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Сверка план/факт</span>
                {renderAnalyticsIntervalControls()}
              </div>
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                  <span className="text-brand-black/60">План</span>
                  <select
                    value={selectedPlanBaselineId}
                    onChange={(event) => handleSelectPlanBaseline(event.target.value)}
                    className="min-w-56 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  >
                    <option value="">— выберите план —</option>
                    {planBaselines.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={refreshPlanBaselines}
                    className="px-2 py-1 rounded border border-brand-gray text-[10px] text-brand-black hover:bg-brand-gray/20"
                  >
                    Обновить
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelectedPlanBaseline}
                    disabled={!selectedPlanBaselineId}
                    className="px-2 py-1 rounded border border-brand-gray text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                  >
                    Удалить
                  </button>
                  {planBaselineLoading && (
                    <span className="text-[10px] text-brand-black/60">Загрузка…</span>
                  )}
                  {planBaselineError && (
                    <span className="text-[10px] text-red-600">{planBaselineError}</span>
                  )}
                </div>

                {!selectedPlanBaselineId && (
                  <div className="text-[10px] text-brand-black/40">
                    Выберите план (baseline), чтобы увидеть сверку с фактом за выбранный период.
                  </div>
                )}

                {reconciliationData && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[10px]">
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Часы</div>
                        <div className="text-brand-black">
                          План: {formatLoadValue(reconciliationData.totals.plannedHours)} • Факт:{" "}
                          {formatLoadValue(reconciliationData.totals.actualHours)} • Δ{" "}
                          {formatLoadValue(reconciliationData.totals.varianceHours)}
                        </div>
                      </div>
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Бюджет (люди)</div>
                        <div className="text-brand-black">
                          План: {formatMoney(reconciliationData.totals.plannedCost)} • Факт:{" "}
                          {formatMoney(reconciliationData.totals.actualCost)} • Δ{" "}
                          {formatMoney(reconciliationData.totals.varianceCost)}
                        </div>
                      </div>
                      <div className="rounded border border-brand-gray/60 bg-white p-3">
                        <div className="text-brand-black/60 mb-1">Сервисы</div>
                        <div className="text-brand-black">
                          План: {formatMoney(reconciliationData.totals.plannedServiceCost)} • Факт:{" "}
                          {formatMoney(reconciliationData.totals.actualServiceCost)} • Δ{" "}
                          {formatMoney(reconciliationData.totals.varianceServiceCost)}
                        </div>
                      </div>
                    </div>

                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                        Сверка по сотрудникам
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-brand-gray/60 bg-white">
                              <th className="px-3 py-2 text-left">Сотрудник</th>
                              <th className="px-3 py-2 text-right">План, ч</th>
                              <th className="px-3 py-2 text-right">Факт, ч</th>
                              <th className="px-3 py-2 text-right">Δ, ч</th>
                              <th className="px-3 py-2 text-right">План, $</th>
                              <th className="px-3 py-2 text-right">Факт, $</th>
                              <th className="px-3 py-2 text-right">Δ, $</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reconciliationData.resourceRows.slice(0, 30).map((row) => (
                              <tr key={row.resourceId} className="border-b border-brand-gray/60">
                                <td className="px-3 py-2 text-brand-black">{row.resourceName}</td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.plannedHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.actualHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatLoadValue(row.varianceHours)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.plannedCost)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.actualCost)}
                                </td>
                                <td className="px-3 py-2 text-right text-brand-black/70">
                                  {formatMoney(row.varianceCost)}
                                </td>
                              </tr>
                            ))}
                            {reconciliationData.resourceRows.length === 0 && (
                              <tr>
                                <td colSpan={7} className="px-3 py-4 text-center text-brand-black/40">
                                  Нет данных для сверки по сотрудникам
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="border border-brand-gray rounded-md overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                        <span>План/факт по периодам</span>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-normal">
                          <label className="flex items-center gap-1">
                            <span className="text-brand-black/60">Период</span>
                            <select
                              value={planFactPeriodKind}
                              onChange={(e) => setPlanFactPeriodKind(e.target.value as any)}
                              className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                            >
                              <option value="week">Недели</option>
                              <option value="cycle">Циклы</option>
                              <option value="quarter">Кварталы</option>
                              <option value="year">Годы</option>
                            </select>
                          </label>

                          <label className="flex items-center gap-1">
                            <span className="text-brand-black/60">Разрез</span>
                            <select
                              value={planFactDimension}
                              onChange={(e) => setPlanFactDimension(e.target.value as PlanFactDimension)}
                              className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                            >
                              <option value="resource">Сотрудники</option>
                              <option value="group">Группы</option>
                              <option value="epic">Эпики</option>
                              <option value="task">Задачи</option>
                            </select>
                          </label>

                          <label className="flex items-center gap-1">
                            <span className="text-brand-black/60">Метрика</span>
                            <select
                              value={planFactMetric}
                              onChange={(e) => setPlanFactMetric(e.target.value as any)}
                              className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                            >
                              <option value="progress">Прогресс</option>
                              <option value="load">Загрузка</option>
                              <option value="budget">Бюджет</option>
                            </select>
                          </label>
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        <div className="overflow-x-auto">
                          <table className="min-w-[900px] w-full text-xs">
                            <thead>
                              <tr className="border-b border-brand-gray/60 bg-white">
                                <th className="px-3 py-2 text-left">Период</th>
                                <th className="px-3 py-2 text-left">
                                  {planFactDimension === "resource"
                                    ? "Сотрудник"
                                    : planFactDimension === "group"
                                    ? "Группа"
                                    : planFactDimension === "epic"
                                    ? "Эпик"
                                    : "Задача"}
                                </th>

                                {planFactMetric === "load" && (
                                  <>
                                    <th className="px-3 py-2 text-right">План, ч</th>
                                    <th className="px-3 py-2 text-right">Факт, ч</th>
                                    <th className="px-3 py-2 text-right">Δ, ч</th>
                                  </>
                                )}

                                {planFactMetric === "budget" && (
                                  <>
                                    <th className="px-3 py-2 text-right">План, $</th>
                                    <th className="px-3 py-2 text-right">Факт, $</th>
                                    <th className="px-3 py-2 text-right">Δ, $</th>
                                  </>
                                )}

                                {planFactMetric === "progress" && (
                                  <>
                                    <th className="px-3 py-2 text-right">План, %</th>
                                    <th className="px-3 py-2 text-right">Факт, %</th>
                                    <th className="px-3 py-2 text-right">Δ, %</th>
                                  </>
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              {planFactPeriodRows.slice(0, 300).map((row, idx) => (
                                <tr key={`${row.periodId}::${row.entityId}::${idx}`} className="border-b border-brand-gray/60">
                                  <td className="px-3 py-2 text-brand-black">{row.periodLabel}</td>
                                  <td className="px-3 py-2 text-brand-black/80">{row.entityLabel}</td>

                                  {planFactMetric === "load" && (
                                    <>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {formatLoadValue(row.plannedHours)}
                                      </td>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {formatLoadValue(row.actualHours)}
                                      </td>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {formatLoadValue(row.deltaHours)}
                                      </td>
                                    </>
                                  )}

                                  {planFactMetric === "budget" && (
                                    <>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {formatMoney(row.plannedCost)}
                                      </td>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {formatMoney(row.actualCost)}
                                      </td>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {formatMoney(row.deltaCost)}
                                      </td>
                                    </>
                                  )}

                                  {planFactMetric === "progress" && (
                                    <>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {row.plannedProgressPercent === null
                                          ? "—"
                                          : `${row.plannedProgressPercent.toFixed(1)}%`}
                                      </td>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {row.actualProgressPercent === null
                                          ? "—"
                                          : `${row.actualProgressPercent.toFixed(1)}%`}
                                      </td>
                                      <td className="px-3 py-2 text-right text-brand-black/70">
                                        {row.deltaProgressPercent === null
                                          ? "—"
                                          : `${row.deltaProgressPercent.toFixed(1)}%`}
                                      </td>
                                    </>
                                  )}
                                </tr>
                              ))}
                              {planFactPeriodRows.length === 0 && (
                                <tr>
                                  <td colSpan={5} className="px-3 py-4 text-center text-brand-black/40">
                                    Нет данных для выбранного периода/разреза
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        {planFactPeriodRows.length > 300 && (
                          <div className="text-[10px] text-brand-black/50">
                            Показаны первые 300 строк (всего: {planFactPeriodRows.length}).
                          </div>
                        )}

                        <div className="border border-brand-gray rounded-md overflow-hidden">
                          <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                            Сервисы по периодам
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="border-b border-brand-gray/60 bg-white">
                                  <th className="px-3 py-2 text-left">Период</th>
                                  <th className="px-3 py-2 text-right">План, $</th>
                                  <th className="px-3 py-2 text-right">Факт, $</th>
                                  <th className="px-3 py-2 text-right">Δ, $</th>
                                </tr>
                              </thead>
                              <tbody>
                                {planFactServicePeriodRows.map(row => (
                                  <tr key={row.periodId} className="border-b border-brand-gray/60">
                                    <td className="px-3 py-2 text-brand-black">{row.periodLabel}</td>
                                    <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(row.planned)}</td>
                                    <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(row.actual)}</td>
                                    <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(row.delta)}</td>
                                  </tr>
                                ))}
                                {planFactServicePeriodRows.length === 0 && (
                                  <tr>
                                    <td colSpan={4} className="px-3 py-4 text-center text-brand-black/40">
                                      Нет сервисов в выбранном периоде
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="text-[10px] text-brand-black/50">
                          Прогресс по периодам считается через накопленные часы относительно baseline (MS Project style
                          baseline/variance).
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="border border-brand-gray rounded-md overflow-hidden">
                        <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                          Сроки (топ отклонений)
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-brand-gray/60 bg-white">
                                <th className="px-3 py-2 text-left">Задача</th>
                                <th className="px-3 py-2 text-left">План</th>
                                <th className="px-3 py-2 text-left">Факт/прогноз</th>
                                <th className="px-3 py-2 text-right">Δ, дн</th>
                              </tr>
                            </thead>
                            <tbody>
                              {reconciliationData.taskDeadlineRows.slice(0, 20).map((row) => (
                                <tr key={row.taskId} className="border-b border-brand-gray/60">
                                  <td className="px-3 py-2 text-brand-black">{row.taskName}</td>
                                  <td className="px-3 py-2 text-brand-black/70">
                                    {row.baselineFinish ? formatShortDateWithYear(row.baselineFinish) : "—"}
                                  </td>
                                  <td className="px-3 py-2 text-brand-black/70">
                                    {row.currentFinish ? formatShortDateWithYear(row.currentFinish) : "—"}
                                  </td>
                                  <td className="px-3 py-2 text-right text-brand-black/70">
                                    {row.deltaDays === null ? "—" : row.deltaDays}
                                  </td>
                                </tr>
                              ))}
                              {reconciliationData.taskDeadlineRows.length === 0 && (
                                <tr>
                                  <td colSpan={4} className="px-3 py-4 text-center text-brand-black/40">
                                    Нет данных для сверки сроков
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="border border-brand-gray rounded-md overflow-hidden">
                        <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                          Прогресс (топ отклонений)
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-brand-gray/60 bg-white">
                                <th className="px-3 py-2 text-left">Задача</th>
                                <th className="px-3 py-2 text-right">План, %</th>
                                <th className="px-3 py-2 text-right">Факт, %</th>
                                <th className="px-3 py-2 text-right">Δ, %</th>
                              </tr>
                            </thead>
                            <tbody>
                              {reconciliationData.taskProgressRows.slice(0, 20).map((row) => (
                                <tr key={row.taskId} className="border-b border-brand-gray/60">
                                  <td className="px-3 py-2 text-brand-black">{row.taskName}</td>
                                  <td className="px-3 py-2 text-right text-brand-black/70">
                                    {row.plannedProgress === null ? "—" : Math.round(row.plannedProgress)}
                                  </td>
                                  <td className="px-3 py-2 text-right text-brand-black/70">
                                    {row.actualProgress === null ? "—" : Math.round(row.actualProgress)}
                                  </td>
                                  <td className="px-3 py-2 text-right text-brand-black/70">
                                    {row.deltaProgress === null ? "—" : Math.round(row.deltaProgress)}
                                  </td>
                                </tr>
                              ))}
                              {reconciliationData.taskProgressRows.length === 0 && (
                                <tr>
                                  <td colSpan={4} className="px-3 py-4 text-center text-brand-black/40">
                                    Нет данных для сверки прогресса
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {analyticsDatePickerOpen && analyticsDateMenuPosition && createPortal(
              <div
                ref={analyticsDatePickerRef}
                onMouseDown={stopMouseDown}
                className="absolute z-[1000] w-64 bg-white border border-brand-gray rounded-md shadow-md p-3 text-[10px]"
                style={{ top: analyticsDateMenuPosition.top, left: analyticsDateMenuPosition.left }}
              >
                <div className="flex items-center justify-between mb-3">
                  <button
                    onClick={prevMonth}
                    onMouseDown={stopMouseDown}
                    className="p-1 hover:bg-brand-gray rounded transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 text-brand-black" />
                  </button>
                  <span className="text-xs font-semibold text-brand-black">
                    {calendarDate.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}
                  </span>
                  <button
                    onClick={nextMonth}
                    onMouseDown={stopMouseDown}
                    className="p-1 hover:bg-brand-gray rounded transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 text-brand-black" />
                  </button>
                </div>

                <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-2">
                  <div className="text-[9px] font-medium text-brand-black/50 text-center py-1">
                    Н/ЦЦ
                  </div>
                  {CALENDAR_WEEK_DAYS.map((day) => (
                    <div
                      key={day}
                      className="text-[10px] font-medium text-brand-black/60 text-center py-1"
                    >
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1">
                  {calendarRows.map((row, rowIndex) => (
                    <React.Fragment key={`row-analytics-${rowIndex}`}>
                      <div className="text-[9px] text-brand-black/50 text-center py-1">
                        {row.label || "—"}
                      </div>
                      {row.cells.map((day, index) => {
                        if (day === null) {
                          return <div key={`empty-analytics-${rowIndex}-${index}`} />;
                        }
                        const selectedDate =
                          analyticsDatePickerOpen === "start" ? analyticsIntervalStart : analyticsIntervalEnd;
                        const isSelected =
                          Boolean(selectedDate) &&
                          day === selectedDate!.getDate() &&
                          calendarDate.getMonth() === selectedDate!.getMonth() &&
                          calendarDate.getFullYear() === selectedDate!.getFullYear();
                        const today = new Date();
                        const isToday =
                          day === today.getDate() &&
                          calendarDate.getMonth() === today.getMonth() &&
                          calendarDate.getFullYear() === today.getFullYear();
                        return (
                          <button
                            key={`day-analytics-${rowIndex}-${index}`}
                            onClick={() => selectAnalyticsIntervalDate(day)}
                            onMouseDown={stopMouseDown}
                            className={`
                              py-1 text-[10px] rounded transition-colors
                              ${isSelected
                                ? 'bg-brand-yellow text-brand-black font-semibold'
                                : isToday
                                ? 'bg-brand-yellow/20 text-brand-black font-medium'
                                : 'hover:bg-brand-gray text-brand-black'
                              }
                            `}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>,
              document.body
            )}

            {analyticsRolePopupOpen && (
              <div
                className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/40"
                onClick={closeAnalyticsRolePopup}
              >
                <div
                  className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg"
                  onClick={(event) => event.stopPropagation()}
                  onMouseDown={stopMouseDown}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold text-brand-black">Выбор ролей</span>
                    <button
                      type="button"
                      onClick={closeAnalyticsRolePopup}
                      className="text-xs text-brand-black/60 hover:text-brand-black"
                    >
                      Закрыть
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto rounded border border-brand-gray/60 px-3 py-2">
                    {roles.map(role => (
                      <label key={role.id} className="flex items-center gap-2 py-1 text-xs text-brand-black">
                        <input
                          type="checkbox"
                          checked={analyticsRoleDraftIds.includes(role.id)}
                          onChange={() => toggleAnalyticsRoleDraft(role.id)}
                          className="h-4 w-4 accent-brand-yellow"
                        />
                        <span>{role.name}</span>
                      </label>
                    ))}
                    {roles.length === 0 && (
                      <div className="py-2 text-[10px] text-brand-black/40">
                        Нет ролей для выбора
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-[10px] text-brand-black/60">
                      Выбрано: {analyticsRoleDraftIds.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={closeAnalyticsRolePopup}
                        className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        onClick={applyAnalyticsRoleSelection}
                        disabled={analyticsRoleDraftIds.length === 0}
                        className="px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold disabled:opacity-50"
                      >
                        Сохранить
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Попап выбора ролей для типа задачи сценария удалён - сценарии используют каталог проекта */}

            {analyticsResourcePopupOpen && (
              <div
                className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/40"
                onClick={closeAnalyticsResourcePopup}
              >
                <div
                  className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg"
                  onClick={(event) => event.stopPropagation()}
                  onMouseDown={stopMouseDown}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold text-brand-black">Выбор сотрудников</span>
                    <button
                      type="button"
                      onClick={closeAnalyticsResourcePopup}
                      className="text-xs text-brand-black/60 hover:text-brand-black"
                    >
                      Закрыть
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto rounded border border-brand-gray/60 px-3 py-2">
                    {resources.map(resource => (
                      <label
                        key={resource.id}
                        className="flex items-center gap-2 py-1 text-xs text-brand-black"
                      >
                        <input
                          type="checkbox"
                          checked={analyticsResourceDraftIds.includes(resource.id)}
                          onChange={() => toggleAnalyticsResourceDraft(resource.id)}
                          className="h-4 w-4 accent-brand-yellow"
                        />
                        <span>{getResourceDisplayName(resource)}</span>
                      </label>
                    ))}
                    {resources.length === 0 && (
                      <div className="py-2 text-[10px] text-brand-black/40">
                        Нет сотрудников для выбора
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-[10px] text-brand-black/60">
                      Выбрано: {analyticsResourceDraftIds.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={closeAnalyticsResourcePopup}
                        className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        onClick={applyAnalyticsResourceSelection}
                        disabled={analyticsResourceDraftIds.length === 0}
                        className="px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold disabled:opacity-50"
                      >
                        Сохранить
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Прошлые циклы: сверка с документом анализа</span>
                {renderAnalyticsIntervalControls()}
              </div>
              <div className="p-4 space-y-2 text-[11px]">
                {pastPeriodReport.error && (
                  <div className="text-[10px] text-red-600">{pastPeriodReport.error}</div>
                )}
                {!pastPeriodReport.error && !pastPeriodReport.loaded && (
                  <div className="text-[10px] text-brand-black/60">
                    Загружаю исходные данные для сверки…
                  </div>
                )}
                {!pastPeriodReport.error && pastPeriodReport.loaded && pastPeriodReport.rows.length === 0 && (
                  <div className="text-[10px] text-brand-black/60">
                    Нет данных для сверки (не найдено циклов в анализе или нет факта).
                  </div>
                )}
                {!pastPeriodReport.error && pastPeriodReport.loaded && pastPeriodReport.rows.length > 0 && (
                  <div className="max-h-[320px] overflow-auto pr-1 space-y-2">
                    {pastPeriodReport.rows
                      .slice()
                      .sort((a, b) => a.cycleNumber - b.cycleNumber)
                      .map(row => {
                        const analysisHours = row.analysisFact?.totals.totalHours ?? null;
                        const analysisCost = row.analysisFact?.totals.totalCost ?? null;
                        const hasTotals = analysisHours !== null && analysisCost !== null;
                        return (
                          <div key={`past-period-row-${row.cycleNumber}`} className="rounded border border-brand-gray/60 bg-white p-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-semibold text-brand-black">{row.periodLabel}</div>
                              <div className="text-[10px] text-brand-black/60">
                                Факт (проект): {formatHoursValue(row.actual.totalHours)} ч • {formatMoney(row.actual.totalCost)}
                              </div>
                            </div>
                            <div className="mt-1 text-[10px] text-brand-black/70">
                              {hasTotals ? (
                                <>
                                  Факт (анализ): {formatHoursValue(analysisHours)} ч • {formatMoney(analysisCost)}
                                  {typeof row.deltas.factHours === "number" && typeof row.deltas.factCost === "number" && (
                                    <>
                                      {" "}• Δ {formatHoursValue(row.deltas.factHours)} ч / {formatMoney(row.deltas.factCost)}
                                    </>
                                  )}
                                </>
                              ) : (
                                <span className="text-brand-black/50">Факт (анализ): нет числовых итогов</span>
                              )}
                            </div>
                            {row.cannotCompareReasons.length > 0 && (
                              <div className="mt-1 text-[10px] text-brand-black/50">
                                Нельзя сравнить: {row.cannotCompareReasons.join(" ")}
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Свод по отчетным циклам</span>
                {renderAnalyticsIntervalControls()}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  {renderTableHead("analyticsCycles", analyticsCycleColumns)}
                  <tbody>
                    {analyticsCycleRows.map(item => (
                      <tr
                        key={item.period.id}
                        className={`border-b border-brand-gray/60 ${item.hasPlan ? "bg-brand-yellow/10" : ""}`}
                      >
                        {analyticsCycleColumns.map(column => (
                          <td
                            key={`${item.period.id}-${column.key}`}
                            className={`px-3 py-2 text-brand-black/70 ${getTableAlignClass(column.align)}`}
                          >
                            {column.render(item)}
                        </td>
                        ))}
                      </tr>
                    ))}
                    {analyticsCycleRows.length === 0 && (
                      <tr>
                        <td colSpan={analyticsCycleColumns.length} className="px-3 py-4 text-center text-brand-black/40">
                          Нет данных для отчетных циклов
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Свод по отчетным неделям</span>
                {renderAnalyticsIntervalControls()}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  {renderTableHead("analyticsWeeks", analyticsWeekColumns)}
                  <tbody>
                    {analyticsWeekRows.map(item => (
                      <tr
                        key={item.period.id}
                        className={`border-b border-brand-gray/60 ${item.hasPlan ? "bg-brand-yellow/10" : ""}`}
                      >
                        {analyticsWeekColumns.map(column => (
                          <td
                            key={`${item.period.id}-${column.key}`}
                            className={`px-3 py-2 text-brand-black/70 ${getTableAlignClass(column.align)}`}
                          >
                            {column.render(item)}
                        </td>
                        ))}
                      </tr>
                    ))}
                    {analyticsWeekRows.length === 0 && (
                      <tr>
                        <td colSpan={analyticsWeekColumns.length} className="px-3 py-4 text-center text-brand-black/40">
                          Нет данных для отчетных недель
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Разрез по ролям</span>
                {renderAnalyticsIntervalControls()}
                <button
                  type="button"
                  onClick={openAnalyticsRolePopup}
                  className="flex items-center gap-2 text-xs border border-brand-gray rounded px-2 py-1 bg-white hover:bg-surface-muted"
                >
                  <span>Выбрать роли</span>
                  <span className="text-[9px] text-brand-black/50">
                    {analyticsRoleSelectionLabel}
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 p-4">
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                    Циклы
                  </div>
                  <table className="w-full text-xs">
                    {renderTableHead("analyticsRoleCycles", analyticsCycleColumns)}
                    <tbody>
                      {analyticsRoleCycleRows.map(item => (
                        <tr
                          key={item.period.id}
                          className={`border-b border-brand-gray/60 ${item.hasPlan ? "bg-brand-yellow/10" : ""}`}
                        >
                          {analyticsCycleColumns.map(column => (
                            <td
                              key={`${item.period.id}-${column.key}`}
                              className={`px-3 py-2 text-brand-black/70 ${getTableAlignClass(column.align)}`}
                            >
                              {column.render(item)}
                          </td>
                          ))}
                        </tr>
                      ))}
                      {analyticsRoleCycleRows.length === 0 && (
                        <tr>
                          <td colSpan={analyticsCycleColumns.length} className="px-3 py-3 text-center text-brand-black/40">
                            Нет данных по роли
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                    Недели
                  </div>
                  <table className="w-full text-xs">
                    {renderTableHead("analyticsRoleWeeks", analyticsWeekColumns)}
                    <tbody>
                      {analyticsRoleWeekRows.map(item => (
                        <tr
                          key={item.period.id}
                          className={`border-b border-brand-gray/60 ${item.hasPlan ? "bg-brand-yellow/10" : ""}`}
                        >
                          {analyticsWeekColumns.map(column => (
                            <td
                              key={`${item.period.id}-${column.key}`}
                              className={`px-3 py-2 text-brand-black/70 ${getTableAlignClass(column.align)}`}
                            >
                              {column.render(item)}
                          </td>
                          ))}
                        </tr>
                      ))}
                      {analyticsRoleWeekRows.length === 0 && (
                        <tr>
                          <td colSpan={analyticsWeekColumns.length} className="px-3 py-3 text-center text-brand-black/40">
                            Нет данных по роли
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="border border-brand-gray rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                <span>Разрез по сотрудникам</span>
                {renderAnalyticsIntervalControls()}
                <button
                  type="button"
                  onClick={openAnalyticsResourcePopup}
                  className="flex items-center gap-2 text-xs border border-brand-gray rounded px-2 py-1 bg-white hover:bg-surface-muted"
                >
                  <span>Выбрать сотрудников</span>
                  <span className="text-[9px] text-brand-black/50">
                    {analyticsResourceSelectionLabel}
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 p-4">
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                    Циклы
                  </div>
                  <table className="w-full text-xs">
                    {renderTableHead("analyticsResourceCycles", analyticsCycleColumns)}
                    <tbody>
                      {analyticsResourceCycleRows.map(item => (
                        <tr
                          key={item.period.id}
                          className={`border-b border-brand-gray/60 ${item.hasPlan ? "bg-brand-yellow/10" : ""}`}
                        >
                          {analyticsCycleColumns.map(column => (
                            <td
                              key={`${item.period.id}-${column.key}`}
                              className={`px-3 py-2 text-brand-black/70 ${getTableAlignClass(column.align)}`}
                            >
                              {column.render(item)}
                          </td>
                          ))}
                        </tr>
                      ))}
                      {analyticsResourceCycleRows.length === 0 && (
                        <tr>
                          <td colSpan={analyticsCycleColumns.length} className="px-3 py-3 text-center text-brand-black/40">
                            Нет данных по сотруднику
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="border border-brand-gray rounded-md overflow-hidden">
                  <div className="px-3 py-2 text-[10px] font-semibold text-brand-black bg-white">
                    Недели
                  </div>
                  <table className="w-full text-xs">
                    {renderTableHead("analyticsResourceWeeks", analyticsWeekColumns)}
                    <tbody>
                      {analyticsResourceWeekRows.map(item => (
                        <tr
                          key={item.period.id}
                          className={`border-b border-brand-gray/60 ${item.hasPlan ? "bg-brand-yellow/10" : ""}`}
                        >
                          {analyticsWeekColumns.map(column => (
                            <td
                              key={`${item.period.id}-${column.key}`}
                              className={`px-3 py-2 text-brand-black/70 ${getTableAlignClass(column.align)}`}
                            >
                              {column.render(item)}
                          </td>
                          ))}
                        </tr>
                      ))}
                      {analyticsResourceWeekRows.length === 0 && (
                        <tr>
                          <td colSpan={analyticsWeekColumns.length} className="px-3 py-3 text-center text-brand-black/40">
                            Нет данных по сотруднику
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {saveDialogOpen && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Сохранить состояние</span>
              <button
                onClick={() => setSaveDialogOpen(false)}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>
            <label className="text-[10px] text-brand-black/60">Название</label>
            <input
              value={saveNameDraft}
              onChange={(e) => setSaveNameDraft(e.target.value)}
              autoFocus
              className="mt-2 w-full rounded border border-brand-gray px-3 py-2 text-xs"
              placeholder="Например: Итоги спринта"
            />
            <div className="mt-2 text-[10px] text-brand-black/60">
              Итоговое имя:{" "}
              {saveNameDraft.trim()
                ? `${saveNameDraft.trim()} ${formatDateTimeStamp(new Date())}`
                : "—"}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setSaveDialogOpen(false)}
                className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
              >
                Отмена
              </button>
              <button
                onClick={handleSaveState}
                disabled={!saveNameDraft.trim()}
                className="px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold disabled:opacity-50"
              >
                Save
              </button>
            </div>
            <div className="mt-4 border-t border-brand-gray/60 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-black">Сохранения проекта</span>
              </div>
              <div className="mb-2 flex items-center gap-2 text-[10px] text-brand-black/60">
                <span>Фильтр по дате</span>
                <input
                  type="date"
                  value={savedStateDateFilter}
                  onChange={(e) => setSavedStateDateFilter(e.target.value)}
                  className="rounded border border-brand-gray px-2 py-1 text-xs"
                />
                {savedStateDateFilter && (
                  <button
                    onClick={() => setSavedStateDateFilter("")}
                    className="text-[10px] text-brand-black/60 hover:text-brand-black"
                  >
                    Сбросить
                  </button>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto rounded-md border border-brand-gray">
                {filteredSavedStates.map(item => (
                  <div key={item.id} className="flex items-center justify-between border-b border-brand-gray/60 px-3 py-2">
                    <div>
                      <div className="text-xs text-brand-black">{item.name}</div>
                      <div className="text-[10px] text-brand-black/60">
                        {formatDateTimeStamp(new Date(item.createdAt))}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDownloadSavedState(item.id, item.name)}
                      className="px-3 py-1 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10"
                    >
                      Скачать
                    </button>
                  </div>
                ))}
                {filteredSavedStates.length === 0 && (
                  <div className="px-3 py-4 text-center text-xs text-brand-black/40">
                    Нет сохраненных состояний
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {loadDialogOpen && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-lg border border-brand-gray bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Загрузить состояние</span>
              <button
                onClick={() => setLoadDialogOpen(false)}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>
            <div className="mb-3 flex items-center gap-2 text-[10px] text-brand-black/60">
              <input
                ref={loadFileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleLoadFileChange}
              />
              <button
                type="button"
                onClick={() => loadFileInputRef.current?.click()}
                className="px-2 py-1 text-[10px] rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10"
              >
                Загрузить файл
              </button>
              {loadFileError && <span className="text-[10px] text-red-600">{loadFileError}</span>}
            </div>
            <div className="mb-3 flex items-center gap-2 text-[10px] text-brand-black/60">
              <span>Фильтр по дате</span>
              <input
                type="date"
                value={savedStateDateFilter}
                onChange={(e) => setSavedStateDateFilter(e.target.value)}
                className="rounded border border-brand-gray px-2 py-1 text-xs"
              />
              {savedStateDateFilter && (
                <button
                  onClick={() => setSavedStateDateFilter("")}
                  className="text-[10px] text-brand-black/60 hover:text-brand-black"
                >
                  Сбросить
                </button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-md border border-brand-gray">
              {filteredSavedStates.map(item => (
                <div key={item.id} className="flex items-center justify-between border-b border-brand-gray/60 px-3 py-2">
                  <div>
                    <div className="text-xs text-brand-black">{item.name}</div>
                    <div className="text-[10px] text-brand-black/60">
                      {formatDateTimeStamp(new Date(item.createdAt))}
                    </div>
                  </div>
                  <button
                    onClick={() => handleLoadState(item.id)}
                    className="px-3 py-1 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10"
                  >
                    Load
                  </button>
                </div>
              ))}
              {filteredSavedStates.length === 0 && (
                <div className="px-3 py-4 text-center text-xs text-brand-black/40">
                  Нет сохраненных состояний
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {pendingLoadAction && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Подтвердить загрузку</span>
              <button
                onClick={cancelPendingLoad}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>
            <div className="text-xs text-brand-black/70 mb-3">
              {pendingLoadAction.label}
            </div>
            <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
              Замена сотрет все данные текущего проекта. Рекомендуем сохранить данные на компьютер.
            </div>
            <div className="flex items-center justify-between">
              <button
                onClick={() => downloadSnapshotFile(createSnapshot(), projectName)}
                className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10"
              >
                Скачать текущие данные
              </button>
              <div className="flex gap-2">
                <button
                  onClick={cancelPendingLoad}
                  className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                >
                  Отмена
                </button>
                <button
                  onClick={confirmPendingLoad}
                  className="px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold"
                >
                  Продолжить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {newDialogOpen && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Новый проект</span>
              <button
                onClick={() => setNewDialogOpen(false)}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>
            <label className="text-[10px] text-brand-black/60">Название проекта</label>
            <input
              value={newProjectNameDraft}
              onChange={(e) => setNewProjectNameDraft(e.target.value)}
              autoFocus
              className="mt-2 w-full rounded border border-brand-gray px-3 py-2 text-xs"
              placeholder="Введите название"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setNewDialogOpen(false)}
                className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
              >
                Отмена
              </button>
              <button
                onClick={handleCreateNewProject}
                disabled={!newProjectNameDraft.trim()}
                className="px-3 py-1.5 text-xs rounded-md bg-brand-yellow text-brand-black font-semibold disabled:opacity-50"
              >
                New
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Application Header */}
      <header
        className="order-10 relative z-30 flex h-20 flex-nowrap items-center justify-between overflow-hidden border-b border-brand-gray bg-white px-6 shadow-sm"
      >
        <div className="flex flex-1 min-w-0 items-center gap-8 overflow-hidden">
          {/* Company Logo - Larger */}
          <Image
            src={withBasePath("/logo-bb.png")}
            alt="Business Booster Logo"
            width={100}
            height={100}
            className="object-contain"
          />

          <button
            type="button"
            onMouseDown={stopMouseDown}
            onClick={() => {
              window.location.href = withBasePath("/");
            }}
            className="flex-shrink-0 p-2 rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10 transition-colors"
            title="Все проекты"
            aria-label="Все проекты"
          >
            <Folders className="w-5 h-5" />
          </button>
          
          <div className="flex min-w-0 flex-nowrap items-center gap-6 overflow-hidden">
            {/* Editable Project Name */}
            {editingProjectName ? (
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                disabled={isProjectArchived}
                onBlur={() => {
                  if (projectName.trim().length === 0) {
                    setProjectName("Разработка нового ББ");
                  }
                  setEditingProjectName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (projectName.trim().length === 0) {
                      setProjectName("Разработка нового ББ");
                    }
                    setEditingProjectName(false);
                  }
                }}
                autoFocus
                className="min-w-0 max-w-[360px] text-2xl font-semibold text-brand-black bg-transparent border-b-2 border-brand-yellow focus:outline-none px-1 truncate"
              />
            ) : (
              <button
                onClick={() => setEditingProjectName(true)}
                disabled={isProjectArchived}
                title={
                  isProjectArchived
                    ? "Проект в архиве (режим просмотра). Для редактирования верните в активные."
                    : projectName
                }
                className="min-w-0 max-w-[360px] text-2xl font-semibold text-brand-black hover:text-brand-yellow transition-colors truncate disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:text-brand-black"
              >
                {projectName}
              </button>
            )}

            {isProjectArchived && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-md">
                <span className="text-[11px] font-semibold text-red-700">
                  Проект в архиве (только просмотр)
                </span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onMouseDown={stopMouseDown}
                onClick={openSaveDialog}
                disabled={isProjectArchived}
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                Save
              </button>
              <button
                type="button"
                onMouseDown={stopMouseDown}
                onClick={openLoadDialog}
                disabled={isProjectArchived}
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                Load
              </button>
              <button
                type="button"
                onMouseDown={stopMouseDown}
                onClick={openNewDialog}
                disabled={isProjectArchived}
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                New
              </button>
              <button
                type="button"
                onMouseDown={stopMouseDown}
                onClick={() => setActiveTab("scenarios")}
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-yellow/10 transition-colors"
              >
                Scenarios
              </button>
            </div>
            
            {/* Project Start Date - Editable */}
            <div className="relative">
              <button
                ref={datePickerTriggerRef}
                onMouseDown={stopMouseDown}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isProjectArchived) return;
                  setShowDatePicker(!showDatePicker);
                }}
                disabled={isProjectArchived}
                className="flex items-center gap-2 px-3 py-1.5 bg-brand-yellow/10 border border-brand-yellow/40 rounded-md hover:bg-brand-yellow/15 transition-colors"
              >
                <Calendar className="w-4 h-4 text-brand-black/60" />
                <span className="text-xs font-medium text-brand-black/60">
                  Старт:
                </span>
                <span className="text-sm font-semibold text-brand-black">
                  {formatLongDate(projectStartDate)}
                </span>
              </button>

              {/* Custom Calendar Dropdown */}
              {showDatePicker && projectDateMenuPosition && createPortal(
                <div
                  ref={datePickerRef}
                  onMouseDown={stopMouseDown}
                  className="absolute z-[1000] w-64 bg-white border border-brand-gray rounded-md shadow-md p-3 text-[10px]"
                  style={{ top: projectDateMenuPosition.top, left: projectDateMenuPosition.left }}
                >
                  {/* Calendar Header */}
                  <div className="flex items-center justify-between mb-3">
                    <button
                      onClick={prevMonth}
                      onMouseDown={stopMouseDown}
                      className="p-1 hover:bg-brand-gray rounded transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4 text-brand-black" />
                    </button>
                    <span className="text-xs font-semibold text-brand-black">
                      {calendarDate.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}
                    </span>
                    <button
                      onClick={nextMonth}
                      onMouseDown={stopMouseDown}
                      className="p-1 hover:bg-brand-gray rounded transition-colors"
                    >
                      <ChevronRight className="w-4 h-4 text-brand-black" />
                    </button>
                  </div>

                  {/* Days of Week */}
                  <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-2">
                    <div className="text-[9px] font-medium text-brand-black/50 text-center py-1">
                      Н/ЦЦ
                    </div>
                    {CALENDAR_WEEK_DAYS.map((day) => (
                      <div
                        key={day}
                        className="text-[10px] font-medium text-brand-black/60 text-center py-1"
                      >
                        {day}
                      </div>
                    ))}
                  </div>

                  {/* Calendar Days */}
                  <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1">
                    {calendarRows.map((row, rowIndex) => (
                      <React.Fragment key={`row-project-${rowIndex}`}>
                        <div className="text-[9px] text-brand-black/50 text-center py-1">
                          {row.label || "—"}
                        </div>
                        {row.cells.map((day, index) => {
                          if (day === null) {
                            return <div key={`empty-project-${rowIndex}-${index}`} />;
                          }

                          const isSelected =
                            day === projectStartDate.getDate() &&
                            calendarDate.getMonth() === projectStartDate.getMonth() &&
                            calendarDate.getFullYear() === projectStartDate.getFullYear();

                          const isToday =
                            day === new Date().getDate() &&
                            calendarDate.getMonth() === new Date().getMonth() &&
                            calendarDate.getFullYear() === new Date().getFullYear();

                          return (
                            <button
                              key={`day-project-${rowIndex}-${index}`}
                              onClick={() => selectDate(day)}
                              onMouseDown={stopMouseDown}
                              className={`
                                py-1 text-[10px] rounded transition-colors
                                ${isSelected
                                  ? 'bg-brand-yellow text-brand-black font-semibold'
                                  : isToday
                                  ? 'bg-brand-yellow/20 text-brand-black font-medium'
                                  : 'hover:bg-brand-gray text-brand-black'
                                }
                              `}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </React.Fragment>
                    ))}
                  </div>

                  {/* Today Button */}
                  <button
                    onClick={() => {
                      const today = new Date();
                      setProjectStartDate(today);
                      setCalendarDate(today);
                      setShowDatePicker(false);
                    }}
                    onMouseDown={stopMouseDown}
                    className="w-full mt-3 py-1 text-[10px] font-medium bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors"
                  >
                    Сегодня
                  </button>
                </div>,
                document.body
              )}
            </div>

            {/* Project Deadline - Auto-calculated */}
            <div
              className="flex items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-md"
            >
              <Calendar className="w-4 h-4 text-red-600" />
              <span className="text-xs font-medium text-red-600">
                Дедлайн:
              </span>
              <span className="text-sm font-semibold text-red-700">
                {formatLongDate(projectDeadline)}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-shrink-0 flex-nowrap items-center justify-end gap-2">
          {mainTabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                (tab.id === "dict"
                  ? activeTab === "dict" || activeTab === "team" || activeTab === "services"
                  : activeTab === tab.id)
                  ? "bg-accent-soft border-brand-yellow/70 text-brand-black"
                  : "border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>
      <div
        className={`order-40 flex flex-col min-h-0 ${
          (activeTab === "scenarios" || activeTab === "gantt") ? "flex-1" : ""
        } ${
          isProjectArchived ? "pointer-events-none select-none" : ""
        }`}
      >
      {activeTab === "scenarios" && (
        <div className="order-40 flex-1 overflow-auto bg-white">
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-brand-black">Сценарии оценки</h3>
              <button
                onClick={() => {
                  refreshScenarios();
                  handleCreateNewScenario();
                }}
                disabled={isProjectArchived}
                className="inline-flex items-center gap-1 px-3 py-1 bg-accent text-brand-black rounded text-xs hover:bg-accent-strong transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-accent"
              >
                <Plus className="w-3 h-3" />
                Новый сценарий
              </button>
            </div>

            {scenarioError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-600">
                {scenarioError}
              </div>
            )}

            {/* Scenario Editor */}
            {(editingScenario !== null || scenarioNameDraft.trim().length > 0) && (
              <div className="border border-brand-gray rounded-lg p-4 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <label className="text-xs text-brand-black/60">Название:</label>
                    <input
                      type="text"
                      value={scenarioNameDraft}
                      onChange={(e) => setScenarioNameDraft(e.target.value)}
                      className="w-full max-w-[420px] px-2 py-1 border border-brand-gray rounded text-xs focus:outline-none focus:ring-1 focus:ring-accent-strong"
                      placeholder="Введите название сценария"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <div className="relative">
                      <button
                        ref={scenarioDatePickerTriggerRef}
                        onMouseDown={stopMouseDown}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (scenarioShowDatePicker) {
                            setScenarioShowDatePicker(false);
                            return;
                          }
                          openScenarioStartDatePicker();
                        }}
                        className="flex items-center gap-2 px-3 py-1.5 bg-brand-yellow/10 border border-brand-yellow/40 rounded-md hover:bg-brand-yellow/15 transition-colors"
                        title="Старт сценария"
                      >
                        <Calendar className="w-4 h-4 text-brand-black/60" />
                        <span className="text-xs font-medium text-brand-black/60">Старт:</span>
                        <span className="text-sm font-semibold text-brand-black">
                          {formatLongDate(scenarioStartDateDraft)}
                        </span>
                      </button>

                      {scenarioShowDatePicker && scenarioDateMenuPosition && createPortal(
                        <div
                          ref={scenarioDatePickerRef}
                          onMouseDown={stopMouseDown}
                          className="absolute z-[1000] w-64 bg-white border border-brand-gray rounded-md shadow-md p-3 text-[10px]"
                          style={{ top: scenarioDateMenuPosition.top, left: scenarioDateMenuPosition.left }}
                        >
                          <div className="flex items-center justify-between mb-3">
                            <button
                              onClick={prevMonth}
                              onMouseDown={stopMouseDown}
                              className="p-1 hover:bg-brand-gray rounded transition-colors"
                            >
                              <ChevronLeft className="w-4 h-4 text-brand-black" />
                            </button>
                            <span className="text-xs font-semibold text-brand-black">
                              {calendarDate.toLocaleString("ru-RU", { month: "long", year: "numeric" })}
                            </span>
                            <button
                              onClick={nextMonth}
                              onMouseDown={stopMouseDown}
                              className="p-1 hover:bg-brand-gray rounded transition-colors"
                            >
                              <ChevronRight className="w-4 h-4 text-brand-black" />
                            </button>
                          </div>

                          <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-2">
                            <div className="text-[9px] font-medium text-brand-black/50 text-center py-1">Н/ЦЦ</div>
                            {CALENDAR_WEEK_DAYS.map(day => (
                              <div
                                key={`scenario-weekday-${day}`}
                                className="text-[10px] font-medium text-brand-black/60 text-center py-1"
                              >
                                {day}
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1">
                            {calendarRows.map((row, rowIndex) => (
                              <React.Fragment key={`row-scenario-${rowIndex}`}>
                                <div className="text-[9px] text-brand-black/50 text-center py-1">
                                  {row.label || "—"}
                                </div>
                                {row.cells.map((day, index) => {
                                  if (day === null) {
                                    return <div key={`empty-scenario-${rowIndex}-${index}`} />;
                                  }

                                  const isSelected =
                                    day === scenarioStartDateDraft.getDate() &&
                                    calendarDate.getMonth() === scenarioStartDateDraft.getMonth() &&
                                    calendarDate.getFullYear() === scenarioStartDateDraft.getFullYear();

                                  const isToday =
                                    day === new Date().getDate() &&
                                    calendarDate.getMonth() === new Date().getMonth() &&
                                    calendarDate.getFullYear() === new Date().getFullYear();

                                  return (
                                    <button
                                      key={`day-scenario-${rowIndex}-${index}`}
                                      onClick={() => selectScenarioStartDate(day)}
                                      onMouseDown={stopMouseDown}
                                      className={`
                                        py-1 text-[10px] rounded transition-colors
                                        ${isSelected
                                          ? "bg-brand-yellow text-brand-black font-semibold"
                                          : isToday
                                          ? "bg-brand-yellow/20 text-brand-black font-medium"
                                          : "hover:bg-brand-gray text-brand-black"
                                        }
                                      `}
                                    >
                                      {day}
                                    </button>
                                  );
                                })}
                              </React.Fragment>
                            ))}
                          </div>

                          <button
                            onClick={() => {
                              const today = new Date();
                              setScenarioStartDateDraft(today);
                              setCalendarDate(today);
                              setScenarioShowDatePicker(false);
                            }}
                            onMouseDown={stopMouseDown}
                            className="w-full mt-3 py-1 text-[10px] font-medium bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors"
                          >
                            Сегодня
                          </button>
                        </div>,
                        document.body
                      )}
                    </div>

                    <div
                      className="flex items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-md"
                      title="Дедлайн сценария"
                    >
                      <Calendar className="w-4 h-4 text-red-600" />
                      <span className="text-xs font-medium text-red-600">Дедлайн:</span>
                      <span className="text-sm font-semibold text-red-700">
                        {scenarioCalculatedSchedule && !isScenarioScheduleOutdated
                          ? formatLongDate(parseDateKey(scenarioCalculatedSchedule.forecastFinish))
                          : formatLongDate(scenarioDraftMetrics.forecastFinish)}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2 px-3 py-1.5 bg-surface-muted border border-brand-gray rounded-md"
                      title="Длительность сценария в календарных днях"
                    >
                      <span className="text-xs font-medium text-brand-black/60">Календ. дни:</span>
                      <span className="text-sm font-semibold text-brand-black">
                        {scenarioCalculatedSchedule && !isScenarioScheduleOutdated
                          ? scenarioCalculatedSchedule.totalCalendarDays
                          : scenarioDraftMetrics.forecastCalendarDurationDays}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2 px-3 py-1.5 bg-surface-muted border border-brand-gray rounded-md"
                      title="Общий бюджет сценария"
                    >
                      <span className="text-xs font-medium text-brand-black/60">Бюджет:</span>
                      <span className="text-sm font-semibold text-brand-black">
                        {formatMoney(scenarioDraftMetrics.totalCost)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Подсказка: каталог редактируется в проекте */}
                <div className="flex items-start justify-between gap-4 rounded-md border border-brand-gray/70 bg-surface-muted p-3">
                  <div className="text-[11px] text-brand-black/70">
                    <div className="font-medium text-brand-black/80">Сценарии используют каталог проекта</div>
                    <div className="mt-0.5">
                      Для изменения типов задач, ролей и сотрудников перейдите в <span className="font-medium">Каталог</span> проекта.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("dict")}
                    className="shrink-0 px-3 py-1 text-[11px] rounded border border-brand-gray bg-white text-brand-black hover:bg-accent-soft"
                  >
                    Открыть Каталог
                  </button>
                </div>

                {/* Блок расчёта расписания */}
                <div className="flex items-center justify-between gap-4 rounded-md border border-brand-gray/70 bg-white p-3">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={handleCalculateScenarioSchedule}
                      disabled={scenarioCalculating || isProjectArchived}
                      className="px-4 py-2 text-xs font-medium rounded border border-accent bg-accent text-brand-black hover:bg-accent-strong disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {scenarioCalculating ? "Расчёт..." : "Сделать расчёт"}
                    </button>
                    {scenarioCalculatedSchedule && (
                      <div className="flex items-center gap-3 text-[11px]">
                        {isScenarioScheduleOutdated ? (
                          <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded border border-amber-200 font-medium">
                            Расчёт устарел
                          </span>
                        ) : (
                          <span className="px-2 py-1 bg-green-100 text-green-700 rounded border border-green-200 font-medium">
                            Расчёт актуален
                          </span>
                        )}
                        <span className="text-brand-black/60">
                          Рабочих дней: <span className="font-semibold text-brand-black">{scenarioCalculatedSchedule.totalDurationDays}</span>
                        </span>
                        <span className="text-brand-black/60">
                          Дедлайн: <span className="font-semibold text-brand-black">{formatLongDate(parseDateKey(scenarioCalculatedSchedule.forecastFinish))}</span>
                        </span>
                      </div>
                    )}
                    {!scenarioCalculatedSchedule && (
                      <span className="text-[11px] text-brand-black/50">
                        Нажмите "Сделать расчёт" для распределения задач по дням с учётом загрузки сотрудников
                      </span>
                    )}
                  </div>
                </div>

                {scenarioTaskTypesView.length === 0 && (
                  <div className="flex items-start justify-between gap-4 rounded-md border border-red-200 bg-red-50 p-3">
                    <div className="text-[11px] text-red-700">
                      <div className="font-medium">Нет типов работ для строк сценария.</div>
                      <div className="mt-0.5">
                        Добавьте типы работ в <span className="font-medium">Каталог → Типы задач</span>, затем вернитесь и создайте сценарий.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("dict")}
                      className="shrink-0 px-3 py-1 text-[11px] rounded border border-red-300 bg-white text-red-700 hover:bg-red-100"
                    >
                      Перейти в Каталог
                    </button>
                  </div>
                )}

                {scenarioResourcesView.length === 0 && (
                  <div className="flex items-start justify-between gap-4 rounded-md border border-red-200 bg-red-50 p-3">
                    <div className="text-[11px] text-red-700">
                      <div className="font-medium">Нет сотрудников для назначения.</div>
                      <div className="mt-0.5">
                        Добавьте сотрудников в <span className="font-medium">Каталог → Команда</span>, затем вернитесь к сценарию.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("team")}
                      className="shrink-0 px-3 py-1 text-[11px] rounded border border-red-300 bg-white text-red-700 hover:bg-red-100"
                    >
                      Перейти в Команду
                    </button>
                  </div>
                )}

                {(
                  <div className="space-y-2">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-brand-gray">
                          <th className="text-left py-2 px-2 text-brand-black/60 font-medium">Задача</th>
                          <th className="text-left py-2 px-2 text-brand-black/60 font-medium w-56">Исполнитель</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-24">Загрузка</th>
                          <th className="text-left py-2 px-2 text-brand-black/60 font-medium w-56">Зависимость</th>
                          <th className="text-left py-2 px-2 text-brand-black/60 font-medium w-20">Тип</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-20">Единиц</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-20">Часы/ед</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-28">Ставка (override)</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-20">Итого ч.</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-28">Итого $</th>
                          <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-16">Действия</th>
                        </tr>
                      </thead>
                      <tbody>
                        {/* Отдельные задачи (без эпика) */}
                        {scenarioLines.filter(line => !line.epicId).map(line => {
                        const taskType = scenarioTaskTypesView.find(tt => tt.id === line.taskTypeId);
                        const norm = scenarioWorkNormsView.find(wn => wn.taskTypeId === line.taskTypeId) ?? null;
                        const lineNorm =
                          (line.workNormId ? scenarioWorkNormsView.find(wn => wn.id === line.workNormId) : null) ?? norm;
                        const hoursPerUnitFromNorm = getScenarioNormHoursPerTask(lineNorm);
                        const totalHours = getScenarioLineTotalHours(line, norm, scenarioWorkNormsView);
                        const defaultRate = getScenarioLineDefaultRate(line, taskType ?? null, scenarioResourcesView);
                        const rate = getScenarioLineRate(line, taskType ?? null, scenarioResourcesView);
                        const cost = totalHours > 0 && rate > 0 ? totalHours * rate : 0;

                        const defaultResourceId = taskType?.preferredRoleIds[0]
                          ? scenarioResourcesView.find(r => r.roleId === taskType.preferredRoleIds[0] && r.isActive)?.id ?? ""
                          : "";
                        const defaultResource = defaultResourceId
                          ? scenarioResourcesView.find(r => r.id === defaultResourceId) ?? null
                          : null;
                        const defaultAssigneeLabel = defaultResource ? getResourceDisplayName(defaultResource) : "";
                        const assignment = line.assignments?.[0] ?? null;
                        const explicitAssigneeId = assignment?.resourceId ?? "";
                        const effectiveAssigneeId = explicitAssigneeId || defaultResourceId;
                        // Загрузка берется из каталога на текущую дату (как в каталоге команды)
                        const effectiveAssigneeLoadHours = getScenarioResourceEffectiveLoad(
                          effectiveAssigneeId,
                          scenarioStartDateDraft
                        );

                        const dependency = line.dependencies?.[0] ?? null;
                        const predecessorLineId = dependency?.predecessorLineId ?? "";
                        const dependencyType = dependency?.type ?? "FS";
                        const dependencyLag = 0;

                        const dropPosition =
                          scenarioDropTarget?.lineId === line.id ? scenarioDropTarget.position : null;
                        
                        // Check if this line has unfixable errors
                        const lineErrors = scenarioUnfixableErrors.filter(e => e.lineId === line.id);
                        const hasErrors = lineErrors.length > 0;
                        
                        return (
                          <tr
                            key={line.id}
                            className={`border-b border-brand-gray/50 hover:bg-brand-gray/20 ${
                              dropPosition === "before"
                                ? "border-t-2 border-brand-yellow"
                                : dropPosition === "after"
                                ? "border-b-2 border-brand-yellow"
                                : ""
                            } ${hasErrors ? "bg-red-50/50" : ""}`}
                            onDragOver={(event) => handleScenarioDragOver(event, line.id)}
                            onDrop={handleScenarioDrop}
                            onDragEnd={handleScenarioDragEnd}
                          >
                            <td className="py-2 px-2 text-brand-black">
                              <div className="flex items-center gap-1">
                                {hasErrors && (
                                  <span
                                    className="text-red-500 cursor-help flex-shrink-0"
                                    title={lineErrors.map(e => e.message).join("\n")}
                                  >
                                    ⚠
                                  </span>
                                )}
                                <input
                                  type="text"
                                  list="scenario-tasktype-names"
                                  value={(line.title ?? taskType?.name ?? "").trimStart()}
                                  onChange={(e) => {
                                    const nextTitle = e.target.value;
                                    const matched = scenarioTaskTypesView.find(tt => tt.name === nextTitle) ?? null;
                                    if (matched) {
                                      const nextUnits =
                                        line.units > 0
                                          ? line.units
                                          : getScenarioDefaultUnitsForTaskType(matched.id);
                                      updateScenarioLine(line.id, { title: matched.name, taskTypeId: matched.id, units: nextUnits });
                                    } else {
                                      updateScenarioLine(line.id, { title: nextTitle, taskTypeId: "" });
                                    }
                                  }}
                                  className={`flex-1 text-xs border rounded px-2 py-1 bg-white ${hasErrors ? "border-red-300" : "border-brand-gray"}`}
                                  placeholder="Введите название задачи"
                                  title="Название задачи"
                                />
                              </div>
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={explicitAssigneeId}
                                onChange={(e) => {
                                  const nextResourceId = e.target.value;
                                  if (!nextResourceId) {
                                    updateScenarioLine(line.id, { assignments: [] });
                                    return;
                                  }
                                  // Загрузка теперь берется из каталога автоматически
                                  updateScenarioLine(line.id, {
                                    assignments: [{ resourceId: nextResourceId }],
                                  });
                                }}
                                className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                                disabled={scenarioResourcesView.length === 0}
                                title="Исполнитель"
                              >
                                <option value="">
                                  {defaultAssigneeLabel ? `${defaultAssigneeLabel}` : "—"}
                                </option>
                                {scenarioResourcesView
                                  .filter(r => r.isActive !== false)
                                  .slice()
                                  .sort((a, b) => getResourceDisplayName(a).localeCompare(getResourceDisplayName(b), "ru"))
                                  .map(resource => (
                                    <option key={resource.id} value={resource.id}>
                                      {getResourceDisplayName(resource)}
                                    </option>
                                  ))}
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={effectiveAssigneeId ? effectiveAssigneeLoadHours : ""}
                                onChange={(e) => {
                                  if (!effectiveAssigneeId) return;
                                  const parsed = parseFloat(e.target.value);
                                  if (!Number.isFinite(parsed)) return;
                                  const nextLoad = Math.max(0, roundScenarioNumber(parsed));
                                  // Обновляем загрузку в каталоге (единый источник данных)
                                  upsertResourceLoad(effectiveAssigneeId, nextLoad, scenarioStartDateDraft);
                                }}
                                className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                disabled={!effectiveAssigneeId}
                                title="Загрузка (ч/нед) - изменение обновит каталог ресурсов"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={predecessorLineId}
                                onChange={(e) => {
                                  const nextPred = e.target.value;
                                  if (!nextPred) {
                                    updateScenarioLine(line.id, { dependencies: [] });
                                    return;
                                  }
                                  updateScenarioLine(line.id, {
                                    dependencies: [{ predecessorLineId: nextPred, type: dependencyType, lag: dependencyLag }],
                                  });
                                }}
                                className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                                title="Зависимость"
                              >
                                <option value="">Нет</option>
                                {scenarioLines
                                  .filter(other => other.id !== line.id)
                                  .map((other, optionIndex) => {
                                    const otherType = scenarioTaskTypesView.find(tt => tt.id === other.taskTypeId) ?? null;
                                    const title = (other.title || "").trim();
                                    const label = title || otherType?.name || other.taskTypeId || `Строка ${optionIndex + 1}`;
                                    return (
                                      <option key={other.id} value={other.id}>
                                        {label}
                                      </option>
                                    );
                                  })}
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={dependencyType}
                                onChange={(e) => {
                                  if (!predecessorLineId) return;
                                  updateScenarioLine(line.id, {
                                    dependencies: [{ predecessorLineId, type: e.target.value as DependencyType, lag: dependencyLag }],
                                  });
                                }}
                                className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                                disabled={!predecessorLineId}
                                title="Тип связи"
                              >
                                <option value="FS">FS</option>
                                <option value="SS">SS</option>
                                <option value="FF">FF</option>
                                <option value="SF">SF</option>
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={line.units || ""}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  const units = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
                                  updateScenarioLine(line.id, { units });
                                }}
                                className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                value={line.customHoursPerUnit ?? ""}
                                onChange={(e) => {
                                  const parsed = e.target.value ? parseFloat(e.target.value) : undefined;
                                  if (!parsed) {
                                    updateScenarioLine(line.id, { customHoursPerUnit: undefined });
                                    return;
                                  }
                                  const nextUnits = line.units > 0 ? Math.max(1, Math.round(line.units)) : 1;
                                  updateScenarioLine(line.id, { customHoursPerUnit: roundScenarioNumber(parsed), units: nextUnits });
                                }}
                                className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                placeholder={hoursPerUnitFromNorm > 0 ? hoursPerUnitFromNorm.toFixed(1) : "-"}
                                title="Часы на 1 единицу (для этой строки)"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                value={rate > 0 ? rate : ""}
                                onChange={(e) => {
                                  if (!effectiveAssigneeId) return;
                                  const parsed = e.target.value ? parseFloat(e.target.value) : undefined;
                                  if (!parsed || !Number.isFinite(parsed)) return;
                                  // Обновляем ставку в каталоге (единый источник данных)
                                  upsertResourceRate(effectiveAssigneeId, roundScenarioNumber(parsed), scenarioStartDateDraft);
                                }}
                                className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                placeholder={defaultRate > 0 ? roundScenarioNumber(defaultRate).toFixed(1) : "-"}
                                disabled={!effectiveAssigneeId}
                                title="Ставка за час - изменение обновит каталог ресурсов"
                              />
                            </td>
                            <td className="py-2 px-2 text-right text-brand-black">{totalHours > 0 ? totalHours.toFixed(1) : "-"}</td>
                            <td className="py-2 px-2 text-right text-brand-black font-medium">
                              {cost > 0 ? formatMoney(cost) : "-"}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                draggable
                                onDragStart={(event) => handleScenarioDragStart(event, line.id)}
                                onDragEnd={handleScenarioDragEnd}
                                className="inline-flex items-center justify-center w-8 h-8 rounded border border-brand-gray bg-white text-brand-black/60 hover:text-brand-black hover:border-brand-gray/80 transition-colors"
                                title="Перетащить строку"
                              >
                                <GripVertical className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => insertScenarioLineAt(line.id)}
                                className="ml-1 inline-flex items-center justify-center w-8 h-8 rounded border border-brand-gray bg-white text-brand-black/60 hover:text-brand-black hover:border-brand-gray/80 transition-colors"
                                title="Вставить строку ниже"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteScenarioLine(line.id)}
                                className="ml-1 inline-flex items-center justify-center w-8 h-8 rounded border border-brand-gray bg-white text-brand-black/60 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
                                title="Удалить строку"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                        })}

                        {/* Эпики с их задачами */}
                        {scenarioEpics.map(epic => {
                          const epicLines = scenarioLines.filter(line => line.epicId === epic.id);
                          const epicUniformUnits =
                            epicLines.length === 0
                              ? null
                              : (() => {
                                  const firstUnits = Number.isFinite(epicLines[0].units)
                                    ? Math.max(0, Math.round(epicLines[0].units))
                                    : 0;
                                  const allSame = epicLines.every(line => {
                                    const lineUnits = Number.isFinite(line.units)
                                      ? Math.max(0, Math.round(line.units))
                                      : 0;
                                    return lineUnits === firstUnits;
                                  });
                                  return allSame ? firstUnits : null;
                                })();
                          const epicTotalHours = epicLines.reduce((sum, line) => {
                            const norm = scenarioWorkNormsView.find(wn => wn.taskTypeId === line.taskTypeId) ?? null;
                            return sum + getScenarioLineTotalHours(line, norm, scenarioWorkNormsView);
                          }, 0);
                          const epicTotalCost = epicLines.reduce((sum, line) => {
                            const taskType = scenarioTaskTypesView.find(tt => tt.id === line.taskTypeId) ?? null;
                            const norm = scenarioWorkNormsView.find(wn => wn.taskTypeId === line.taskTypeId) ?? null;
                            const totalHours = getScenarioLineTotalHours(line, norm, scenarioWorkNormsView);
                            const rate = getScenarioLineRate(line, taskType, scenarioResourcesView);
                            return sum + (totalHours > 0 && rate > 0 ? totalHours * rate : 0);
                          }, 0);

                          return (
                            <React.Fragment key={epic.id}>
                              {/* Заголовок эпика */}
                              <tr className="bg-accent-soft/50 border-b-2 border-brand-yellow/50">
                                <td colSpan={8} className="py-2 px-2">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => toggleScenarioEpicCollapse(epic.id)}
                                      className="p-1 hover:bg-brand-gray/30 rounded"
                                      title={epic.isCollapsed ? "Развернуть" : "Свернуть"}
                                    >
                                      {epic.isCollapsed ? (
                                        <ChevronRight className="w-4 h-4 text-brand-black" />
                                      ) : (
                                        <ChevronDown className="w-4 h-4 text-brand-black" />
                                      )}
                                    </button>
                                    <Folders className="w-4 h-4 text-brand-yellow" />
                                    <input
                                      type="text"
                                      value={epic.name}
                                      onChange={(e) => renameScenarioEpic(epic.id, e.target.value)}
                                      className="flex-1 text-xs font-semibold border border-transparent hover:border-brand-gray rounded px-2 py-1 bg-transparent focus:bg-white focus:border-brand-gray"
                                      title="Название эпика"
                                    />
                                    <label className="flex items-center gap-1 rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black/70">
                                      <span className="whitespace-nowrap">Единиц всем:</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={epicUniformUnits ?? ""}
                                        onChange={(e) => {
                                          const parsed = parseFloat(e.target.value);
                                          const units = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
                                          updateScenarioEpicUnits(epic.id, units);
                                        }}
                                        className="w-16 text-right px-1 py-0.5 border border-brand-gray rounded text-xs bg-white"
                                        placeholder="разные"
                                        disabled={epicLines.length === 0}
                                        title="Массово установить единицы для всех задач в эпике"
                                      />
                                    </label>
                                    <span className="text-[10px] text-brand-black/60">
                                      {epicLines.length} задач
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right text-xs font-medium text-brand-black">
                                  {epicTotalHours > 0 ? epicTotalHours.toFixed(1) : "-"}
                                </td>
                                <td className="py-2 px-2 text-right text-xs font-semibold text-brand-black">
                                  {epicTotalCost > 0 ? formatMoney(epicTotalCost) : "-"}
                                </td>
                                <td className="py-2 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => deleteScenarioEpic(epic.id)}
                                    className="inline-flex items-center justify-center w-8 h-8 rounded border border-brand-gray bg-white text-brand-black/60 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
                                    title="Удалить эпик со всеми задачами"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>

                              {/* Задачи эпика (если не свёрнут) */}
                              {!epic.isCollapsed && epicLines.map(line => {
                                const taskType = scenarioTaskTypesView.find(tt => tt.id === line.taskTypeId);
                                const norm = scenarioWorkNormsView.find(wn => wn.taskTypeId === line.taskTypeId) ?? null;
                                const lineNorm =
                                  (line.workNormId ? scenarioWorkNormsView.find(wn => wn.id === line.workNormId) : null) ??
                                  norm;
                                const hoursPerUnitFromNorm = getScenarioNormHoursPerTask(lineNorm);
                                const totalHours = getScenarioLineTotalHours(line, norm, scenarioWorkNormsView);
                                const defaultRate = getScenarioLineDefaultRate(line, taskType ?? null, scenarioResourcesView);
                                const rate = getScenarioLineRate(line, taskType ?? null, scenarioResourcesView);
                                const cost = totalHours > 0 && rate > 0 ? totalHours * rate : 0;

                                const defaultResourceId = taskType?.preferredRoleIds[0]
                                  ? scenarioResourcesView.find(r => r.roleId === taskType.preferredRoleIds[0] && r.isActive)?.id ?? ""
                                  : "";
                                const defaultResource = defaultResourceId
                                  ? scenarioResourcesView.find(r => r.id === defaultResourceId) ?? null
                                  : null;
                                const defaultAssigneeLabel = defaultResource ? getResourceDisplayName(defaultResource) : "";
                                const assignment = line.assignments?.[0] ?? null;
                                const explicitAssigneeId = assignment?.resourceId ?? "";
                                const effectiveAssigneeId = explicitAssigneeId || defaultResourceId;
                                // Загрузка берется из каталога на текущую дату (как в каталоге команды)
                                const effectiveAssigneeLoadHours = getScenarioResourceEffectiveLoad(
                                  effectiveAssigneeId,
                                  scenarioStartDateDraft
                                );

                                const dependency = line.dependencies?.[0] ?? null;
                                const predecessorLineId = dependency?.predecessorLineId ?? "";
                                const dependencyType = dependency?.type ?? "FS";
                                const dependencyLag = 0;

                                // Check if this line has unfixable errors
                                const lineErrors = scenarioUnfixableErrors.filter(e => e.lineId === line.id);
                                const hasErrors = lineErrors.length > 0;

                                return (
                                  <tr
                                    key={line.id}
                                    className={`border-b border-brand-gray/50 hover:bg-brand-gray/20 bg-white/50 ${hasErrors ? "bg-red-50/50" : ""}`}
                                  >
                                    <td className="py-2 px-2 pl-8 text-brand-black">
                                      <div className="flex items-center gap-1">
                                        {hasErrors && (
                                          <span
                                            className="text-red-500 cursor-help flex-shrink-0"
                                            title={lineErrors.map(e => e.message).join("\n")}
                                          >
                                            ⚠
                                          </span>
                                        )}
                                        <input
                                          type="text"
                                          list="scenario-tasktype-names"
                                          value={(line.title ?? taskType?.name ?? "").trimStart()}
                                          onChange={(e) => {
                                            const nextTitle = e.target.value;
                                            const matched = scenarioTaskTypesView.find(tt => tt.name === nextTitle) ?? null;
                                            if (matched) {
                                              const nextUnits =
                                                line.units > 0
                                                  ? line.units
                                                  : getScenarioDefaultUnitsForTaskType(matched.id);
                                              updateScenarioLine(line.id, { title: matched.name, taskTypeId: matched.id, units: nextUnits });
                                            } else {
                                              updateScenarioLine(line.id, { title: nextTitle, taskTypeId: "" });
                                            }
                                          }}
                                          className={`flex-1 text-xs border rounded px-2 py-1 bg-white ${hasErrors ? "border-red-300" : "border-brand-gray"}`}
                                          placeholder="Название задачи"
                                          title="Название задачи"
                                        />
                                      </div>
                                    </td>
                                    <td className="py-2 px-2">
                                      <select
                                        value={explicitAssigneeId}
                                        onChange={(e) => {
                                          const nextResourceId = e.target.value;
                                          if (!nextResourceId) {
                                            updateScenarioLine(line.id, { assignments: [] });
                                            return;
                                          }
                                          // Загрузка теперь берется из каталога автоматически
                                          updateScenarioLine(line.id, {
                                            assignments: [{ resourceId: nextResourceId }],
                                          });
                                        }}
                                        className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                                        disabled={scenarioResourcesView.length === 0}
                                        title="Исполнитель"
                                      >
                                        <option value="">
                                          {defaultAssigneeLabel ? `${defaultAssigneeLabel}` : "—"}
                                        </option>
                                        {scenarioResourcesView
                                          .filter(r => r.isActive !== false)
                                          .slice()
                                          .sort((a, b) => getResourceDisplayName(a).localeCompare(getResourceDisplayName(b), "ru"))
                                          .map(resource => (
                                            <option key={resource.id} value={resource.id}>
                                              {getResourceDisplayName(resource)}
                                            </option>
                                          ))}
                                      </select>
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={effectiveAssigneeId ? effectiveAssigneeLoadHours : ""}
                                        onChange={(e) => {
                                          if (!effectiveAssigneeId) return;
                                          const parsed = parseFloat(e.target.value);
                                          if (!Number.isFinite(parsed)) return;
                                          const nextLoad = Math.max(0, roundScenarioNumber(parsed));
                                          // Обновляем загрузку в каталоге (единый источник данных)
                                          upsertResourceLoad(effectiveAssigneeId, nextLoad, scenarioStartDateDraft);
                                        }}
                                        className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                        disabled={!effectiveAssigneeId}
                                        title="Загрузка (ч/нед) - изменение обновит каталог ресурсов"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <select
                                        value={predecessorLineId}
                                        onChange={(e) => {
                                          const nextPred = e.target.value;
                                          if (!nextPred) {
                                            updateScenarioLine(line.id, { dependencies: [] });
                                            return;
                                          }
                                          updateScenarioLine(line.id, {
                                            dependencies: [{ predecessorLineId: nextPred, type: dependencyType, lag: dependencyLag }],
                                          });
                                        }}
                                        className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                                        title="Зависимость"
                                      >
                                        <option value="">Нет</option>
                                        {scenarioLines
                                          .filter(other => other.id !== line.id)
                                          .map((other, optionIndex) => {
                                            const otherType = scenarioTaskTypesView.find(tt => tt.id === other.taskTypeId) ?? null;
                                            const title = (other.title || "").trim();
                                            const label = title || otherType?.name || other.taskTypeId || `Строка ${optionIndex + 1}`;
                                            return (
                                              <option key={other.id} value={other.id}>
                                                {label}
                                              </option>
                                            );
                                          })}
                                      </select>
                                    </td>
                                    <td className="py-2 px-2">
                                      <select
                                        value={dependencyType}
                                        onChange={(e) => {
                                          if (!predecessorLineId) return;
                                          updateScenarioLine(line.id, {
                                            dependencies: [{ predecessorLineId, type: e.target.value as DependencyType, lag: dependencyLag }],
                                          });
                                        }}
                                        className="w-full text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                                        disabled={!predecessorLineId}
                                        title="Тип связи"
                                      >
                                        <option value="FS">FS</option>
                                        <option value="SS">SS</option>
                                        <option value="FF">FF</option>
                                        <option value="SF">SF</option>
                                      </select>
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={line.units || ""}
                                        onChange={(e) => {
                                          const parsed = parseFloat(e.target.value);
                                          const units = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
                                          updateScenarioLine(line.id, { units });
                                        }}
                                        className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.1"
                                        value={line.customHoursPerUnit ?? ""}
                                        onChange={(e) => {
                                          const parsed = e.target.value ? parseFloat(e.target.value) : undefined;
                                          if (!parsed) {
                                            updateScenarioLine(line.id, { customHoursPerUnit: undefined });
                                            return;
                                          }
                                          const nextUnits = line.units > 0 ? Math.max(1, Math.round(line.units)) : 1;
                                          updateScenarioLine(line.id, { customHoursPerUnit: roundScenarioNumber(parsed), units: nextUnits });
                                        }}
                                        className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                        placeholder={hoursPerUnitFromNorm > 0 ? hoursPerUnitFromNorm.toFixed(1) : "-"}
                                        title="Часы на 1 единицу (для этой строки)"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.1"
                                        value={rate > 0 ? rate : ""}
                                        onChange={(e) => {
                                          if (!effectiveAssigneeId) return;
                                          const parsed = e.target.value ? parseFloat(e.target.value) : undefined;
                                          if (!parsed || !Number.isFinite(parsed)) return;
                                          // Обновляем ставку в каталоге (единый источник данных)
                                          upsertResourceRate(effectiveAssigneeId, roundScenarioNumber(parsed), scenarioStartDateDraft);
                                        }}
                                        className="w-full text-right px-1 py-0.5 border border-brand-gray rounded text-xs"
                                        placeholder={defaultRate > 0 ? roundScenarioNumber(defaultRate).toFixed(1) : "-"}
                                        disabled={!effectiveAssigneeId}
                                        title="Ставка за час - изменение обновит каталог ресурсов"
                                      />
                                    </td>
                                    <td className="py-2 px-2 text-right text-brand-black">{totalHours > 0 ? totalHours.toFixed(1) : "-"}</td>
                                    <td className="py-2 px-2 text-right text-brand-black font-medium">
                                      {cost > 0 ? formatMoney(cost) : "-"}
                                    </td>
                                    <td className="py-2 px-2 text-right">
                                      <button
                                        type="button"
                                        onClick={() => deleteScenarioLine(line.id)}
                                        className="inline-flex items-center justify-center w-8 h-8 rounded border border-brand-gray bg-white text-brand-black/60 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
                                        title="Удалить задачу из эпика"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-brand-black">
                          <td colSpan={8} className="py-2 px-2 text-right font-semibold text-brand-black">ИТОГО:</td>
                          <td className="py-2 px-2 text-right font-semibold text-brand-black">
                            {scenarioDraftMetrics.totalHours.toFixed(1)} ч
                          </td>
                          <td className="py-2 px-2 text-right font-semibold text-brand-black">
                            {formatMoney(scenarioDraftMetrics.totalCost)}
                          </td>
                          <td className="py-2 px-2" />
                        </tr>
                        <tr>
                          <td colSpan={8} className="py-1 px-2 text-right text-brand-black/60 text-[10px]">Прогноз по графику:</td>
                          <td colSpan={3} className="py-1 px-2 text-right text-brand-black/60 text-[10px]">
                            {scenarioCalculatedSchedule && !isScenarioScheduleOutdated
                              ? `${scenarioCalculatedSchedule.totalDurationDays} раб. дней • до ${formatShortDateWithYear(parseDateKey(scenarioCalculatedSchedule.forecastFinish))}`
                              : `${scenarioDraftMetrics.forecastDurationDays} раб. дней • до ${formatShortDateWithYear(scenarioDraftMetrics.forecastFinish)}`}
                          </td>
                        </tr>
                      </tfoot>
                      </table>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <datalist id="scenario-tasktype-names">
                        {scenarioTaskTypesView
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name, "ru"))
                          .map(tt => (
                            <option key={`scenario-tt-${tt.id}`} value={tt.name} />
                          ))}
                      </datalist>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={addScenarioLine}
                          className="inline-flex items-center gap-1 px-3 py-1 border border-brand-gray text-brand-black rounded text-xs hover:bg-brand-gray/30 transition-colors"
                          title="Добавить строку"
                        >
                          <Plus className="w-3 h-3" />
                          Строка
                        </button>
                        <div className="flex items-center gap-1">
                          <select
                            value={scenarioEpicTemplateId}
                            onChange={(e) => setScenarioEpicTemplateId(e.target.value)}
                            className="text-xs border border-brand-gray rounded px-2 py-1 bg-white"
                            title="Выберите тип эпика"
                          >
                            <option value="">Тип эпика...</option>
                            {epicTemplates.map(template => (
                              <option key={template.id} value={template.id}>
                                {template.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={addEpicTemplateToScenario}
                            disabled={!scenarioEpicTemplateId}
                            className="inline-flex items-center gap-1 px-3 py-1 border border-brand-gray text-brand-black rounded text-xs hover:bg-brand-gray/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Добавить задачи из типа эпика"
                          >
                            <Plus className="w-3 h-3" />
                            Добавить эпик
                          </button>
                        </div>
                      </div>
                      <div className="text-[10px] text-brand-black/60">
                        Часы считаются как <span className="font-medium">Единиц × Часы/ед</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    onClick={handleCancelScenarioEdit}
                    className="px-3 py-1 border border-brand-gray text-brand-black rounded text-xs hover:bg-brand-gray/30 transition-colors"
                  >
                    Отмена
                  </button>
                  <button
                    onClick={handleSaveScenario}
                    disabled={isProjectArchived}
                    className="px-3 py-1 bg-accent text-brand-black rounded text-xs hover:bg-accent-strong transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-accent"
                  >
                    {editingScenario ? "Сохранить" : "Создать"}
                  </button>
                </div>
              </div>
            )}

            {/* Scenarios List */}
            {scenarios.length > 0 && editingScenario === null && scenarioLines.length === 0 && (
              <div className="space-y-4">
                <h4 className="text-xs font-medium text-brand-black/60">Сохранённые сценарии (выберите для сравнения)</h4>
                <div className="grid gap-3">
                  {scenarios.map(scenario => (
                    <div
                      key={scenario.id}
                      className={`p-3 border rounded-lg ${selectedScenarioIds.includes(scenario.id) ? "border-accent bg-accent-soft" : "border-brand-gray"} hover:border-accent transition-colors`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={selectedScenarioIds.includes(scenario.id)}
                            onChange={() => toggleScenarioSelection(scenario.id)}
                            className="w-4 h-4 accent-brand-yellow"
                          />
                          <div>
                            <div className="font-medium text-brand-black text-xs">{scenario.name}</div>
                            <div className="text-[10px] text-brand-black/50">
                              {new Date(scenario.createdAt).toLocaleDateString("ru-RU")}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => requestScenarioToProjectConvert(scenario.id, { saveAsPlan: true })}
                            disabled={isProjectArchived}
                            className="px-2 py-1 text-[10px] rounded border border-brand-gray bg-white text-brand-black hover:bg-accent-soft disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                            title="Сделать сценарий рабочим и сохранить baseline-план"
                          >
                            В проект + план
                          </button>
                          <button
                            onClick={() => handleEditScenario(scenario.id)}
                            className="p-1 text-brand-black/60 hover:text-accent-strong transition-colors"
                            title="Редактировать"
                          >
                            <FolderOpen className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleCloneScenario(scenario.id)}
                            className="p-1 text-brand-black/60 hover:text-accent-strong transition-colors"
                            title="Клонировать"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteScenario(scenario.id)}
                            className="p-1 text-brand-black/60 hover:text-red-500 transition-colors"
                            title="Удалить"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {selectedScenarioIds.length > 0 && (
                  <div className="border border-brand-gray rounded-lg p-4 bg-white">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-brand-black">Сравнение</h4>
                      <button
                        type="button"
                        onClick={() => loadScenariosForComparison()}
                        className="px-2 py-1 text-[10px] rounded border border-brand-gray bg-white text-brand-black hover:bg-accent-soft"
                      >
                        Обновить
                      </button>
                    </div>
                    <div className="mt-2 text-[10px] text-brand-black/60">
                      Выбрано: {selectedScenarioIds.length}
                    </div>

                    {comparisonLoading && (
                      <div className="mt-3 text-[11px] text-brand-black/60">
                        Считаю метрики сценариев…
                      </div>
                    )}

                    {!comparisonLoading && comparisonData.length === 0 && (
                      <div className="mt-3 text-[11px] text-brand-black/60">
                        Нет данных для сравнения (попробуйте нажать «Обновить»).
                      </div>
                    )}

                    {!comparisonLoading && comparisonRows.length > 0 && (
                      <div className="mt-3 space-y-4">
                        <div className="flex flex-wrap items-center gap-3 rounded-md border border-brand-gray/70 bg-surface-muted/40 px-3 py-2 text-[10px]">
                          <label className="flex items-center gap-2">
                            <span className="text-brand-black/60">Baseline:</span>
                            <select
                              value={comparisonBaselineScenarioId}
                              onChange={event => setComparisonBaselineScenarioId(event.target.value)}
                              className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black"
                            >
                              {comparisonRows.map(row => (
                                <option key={`baseline-opt-${row.scenarioId}`} value={row.scenarioId}>
                                  {row.scenarioName}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="flex items-center gap-2">
                            <span className="text-brand-black/60">Top-2 метрика:</span>
                            <select
                              value={comparisonTopMetric}
                              onChange={event => setComparisonTopMetric(event.target.value as TopMetric)}
                              className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black"
                            >
                              <option value="balance">Баланс (бюджет/срок)</option>
                              <option value="duration">Срок</option>
                              <option value="budget">Бюджет</option>
                              <option value="cost_per_percent">Стоимость 1%</option>
                            </select>
                          </label>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="min-w-[1100px] w-full text-xs">
                            <thead>
                              <tr className="border-b border-brand-gray">
                                <th className="text-left py-2 px-2 text-brand-black/60 font-medium">Сценарий</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-24">Старт</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-32">Финиш / Δ</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-28">Календ. дни / Δ</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-28">Раб. дни / Δ</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-24">Часы</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-32">Бюджет / Δ</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-32">Стоимость 1% / Δ</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-28">Команда</th>
                                <th className="text-right py-2 px-2 text-brand-black/60 font-medium w-24">Действия</th>
                              </tr>
                            </thead>
                            <tbody>
                              {comparisonRows.map(row => {
                                const isBaseline = row.scenarioId === comparisonBaselineScenarioId;
                                const isExpanded = Boolean(comparisonExpandedRoleRows[row.scenarioId]);
                                return (
                                  <React.Fragment key={`cmp-row-${row.scenarioId}`}>
                                    <tr
                                      className={`border-b border-brand-gray/50 ${
                                        isBaseline ? "bg-brand-yellow/10" : "bg-white"
                                      }`}
                                    >
                                      <td className="py-2 px-2 text-brand-black">
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => toggleComparisonRoleRow(row.scenarioId)}
                                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-brand-gray bg-white text-brand-black/70 hover:bg-accent-soft"
                                            title={isExpanded ? "Скрыть детали по ролям" : "Показать детали по ролям"}
                                          >
                                            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                          </button>
                                          <div>
                                            <div className="font-medium">{row.scenarioName}</div>
                                            <div className="text-[10px] text-brand-black/55">
                                              {isBaseline ? "Baseline" : `Balance score: ${row.balanceScore.toFixed(3)}`}
                                            </div>
                                          </div>
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        {formatShortDateWithYear(row.startDate)}
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        <div>{formatShortDateWithYear(row.finishDate)}</div>
                                        <div className={`text-[10px] ${getComparisonDeltaClassName(row.delta.finishDateDays)}`}>
                                          {isBaseline ? "baseline" : formatComparisonDaysDelta(row.delta.finishDateDays)}
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        <div>{row.calendarDays}</div>
                                        <div className={`text-[10px] ${getComparisonDeltaClassName(row.delta.calendarDays)}`}>
                                          {isBaseline ? "baseline" : formatComparisonDaysDelta(row.delta.calendarDays)}
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        <div>{row.durationDays}</div>
                                        <div className={`text-[10px] ${getComparisonDeltaClassName(row.delta.durationDays)}`}>
                                          {isBaseline ? "baseline" : formatComparisonDaysDelta(row.delta.durationDays)}
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        {formatHoursValue(row.totalHours)}
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        <div>{formatMoney(row.totalBudget)}</div>
                                        <div className={`text-[10px] ${getComparisonDeltaClassName(row.delta.budget)}`}>
                                          {isBaseline ? "baseline" : formatComparisonMoneyDelta(row.delta.budget)}
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        <div>{formatMoney(row.costPerPercent)}</div>
                                        <div className={`text-[10px] ${getComparisonDeltaClassName(row.delta.costPerPercent)}`}>
                                          {isBaseline ? "baseline" : formatComparisonMoneyDelta(row.delta.costPerPercent)}
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right text-brand-black">
                                        <div>{row.totalHeadcount} чел</div>
                                        <div className="text-[10px] text-brand-black/55">
                                          {formatLoadValue(row.totalWeeklyLoadHours)} ч/нед
                                        </div>
                                      </td>
                                      <td className="py-2 px-2 text-right">
                                        <button
                                          type="button"
                                          onClick={() => openScenarioOptimizer(row.scenarioId, row.scenarioName)}
                                          className="px-2 py-1 text-[10px] rounded border border-brand-gray bg-white text-brand-black hover:bg-accent-soft"
                                        >
                                          Оптимизировать
                                        </button>
                                      </td>
                                    </tr>
                                    {isExpanded && (
                                      <tr className="border-b border-brand-gray/30 bg-surface-muted/35">
                                        <td colSpan={10} className="px-3 py-3">
                                          <div className="grid gap-3 xl:grid-cols-2">
                                            <div className="rounded border border-brand-gray/60 bg-white p-2">
                                              <h6 className="text-[11px] font-semibold text-brand-black">Распределение по ролям</h6>
                                              {row.roleBreakdown.length === 0 ? (
                                                <div className="mt-2 text-[10px] text-brand-black/60">Нет назначений по ролям.</div>
                                              ) : (
                                                <div className="mt-2 overflow-x-auto">
                                                  <table className="w-full text-[10px]">
                                                    <thead>
                                                      <tr className="border-b border-brand-gray/50">
                                                        <th className="px-1 py-1 text-left font-medium text-brand-black/60">Роль</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">Сотр.</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">Ч/нед</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">$/нед</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">Труд, $</th>
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      {row.roleBreakdown.map(role => (
                                                        <tr key={`role-breakdown-${row.scenarioId}-${role.roleId}`} className="border-b border-brand-gray/30">
                                                          <td className="px-1 py-1 text-brand-black">
                                                            <span className="inline-flex items-center gap-1">
                                                              <span
                                                                className="inline-block h-2.5 w-2.5 rounded-full"
                                                                style={{ backgroundColor: role.roleColor }}
                                                              />
                                                              {role.roleName}
                                                            </span>
                                                          </td>
                                                          <td className="px-1 py-1 text-right text-brand-black">{role.headcount}</td>
                                                          <td className="px-1 py-1 text-right text-brand-black">{formatLoadValue(role.weeklyLoadHours)}</td>
                                                          <td className="px-1 py-1 text-right text-brand-black">{formatMoney(role.weeklyCapacityCost)}</td>
                                                          <td className="px-1 py-1 text-right text-brand-black">{formatMoney(role.capacityCost)}</td>
                                                        </tr>
                                                      ))}
                                                    </tbody>
                                                  </table>
                                                </div>
                                              )}
                                            </div>

                                            <div className="rounded border border-brand-gray/60 bg-white p-2">
                                              <h6 className="text-[11px] font-semibold text-brand-black">Cash flow по месяцам</h6>
                                              {row.cashFlow.length === 0 ? (
                                                <div className="mt-2 text-[10px] text-brand-black/60">Нет данных по месяцам.</div>
                                              ) : (
                                                <div className="mt-2 max-h-44 overflow-y-auto overflow-x-auto">
                                                  <table className="w-full text-[10px]">
                                                    <thead>
                                                      <tr className="border-b border-brand-gray/50">
                                                        <th className="px-1 py-1 text-left font-medium text-brand-black/60">Месяц</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">Команда</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">Сервисы</th>
                                                        <th className="px-1 py-1 text-right font-medium text-brand-black/60">Итого</th>
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      {row.cashFlow.map(month => (
                                                        <tr key={`cashflow-${row.scenarioId}-${month.monthKey}`} className="border-b border-brand-gray/30">
                                                          <td className="px-1 py-1 text-brand-black">{month.monthLabel}</td>
                                                          <td className="px-1 py-1 text-right text-brand-black">{formatMoney(month.teamCost)}</td>
                                                          <td className="px-1 py-1 text-right text-brand-black">{formatMoney(month.serviceCost)}</td>
                                                          <td className="px-1 py-1 text-right font-medium text-brand-black">{formatMoney(month.totalCost)}</td>
                                                        </tr>
                                                      ))}
                                                    </tbody>
                                                  </table>
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <ScenarioComparisonCharts
                          rows={comparisonTopRows}
                          metric={comparisonTopMetric}
                          formatMoney={formatMoney}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Empty state */}
            {scenarios.length === 0 && editingScenario === null && scenarioLines.length === 0 && (
              <div className="text-center py-12 text-brand-black/50">
                <p className="text-sm">Нет сохранённых сценариев</p>
                <p className="text-xs mt-1">Создайте первый сценарий для оценки проекта</p>
              </div>
            )}
          </div>
        </div>
      )}


      {activeTab === "gantt" && (
        <div className="order-20 flex items-center justify-between border-b border-brand-gray bg-white px-6 py-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => scrollToDayIndex(0)}
              className="flex items-center gap-2 px-3 py-2 text-xs text-brand-black bg-white hover:bg-surface-muted border border-brand-gray/80 rounded-md transition-colors"
              title="Перейти к старту проекта"
            >
              <span>Старт</span>
            </button>
            <button
              onClick={() => scrollToDayIndex(getDayIndexFromDate(new Date()))}
              className="flex items-center gap-2 px-3 py-2 text-xs text-brand-black bg-white hover:bg-surface-muted border border-brand-gray/80 rounded-md transition-colors"
              title="Перейти к сегодняшнему дню"
            >
              <span>Сегодня</span>
            </button>
            <button
              onClick={() => scrollToDayIndex(deadlineDayIndex)}
              className="flex items-center gap-2 px-3 py-2 text-xs text-brand-black bg-white hover:bg-surface-muted border border-brand-gray/80 rounded-md transition-colors"
              title="Перейти к дедлайну проекта"
            >
              <span>Дедлайн</span>
            </button>
            <label className="flex items-center gap-2 text-xs text-brand-black/70">
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => {
                  const nextValue = e.target.checked;
                  setShowHeatmap(nextValue);
                  if (nextValue) {
                    setInactiveHeatmapExpanded(false);
                  }
                }}
                className="w-3 h-3 cursor-pointer"
              />
              Загрузка
            </label>
            <button
              onClick={() => setCollapseLastWeek(prev => !prev)}
              aria-pressed={collapseLastWeek}
              className={`flex items-center gap-2 px-3 py-2 text-xs border rounded-md transition-colors ${
                collapseLastWeek
                  ? "bg-brand-yellow/20 border-brand-yellow/60 text-brand-black"
                  : "bg-white border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
              }`}
            >
              Свернуть последнюю неделю (7 дн.)
            </button>
            <button
              onClick={() => setCollapseOlderPeriod(prev => !prev)}
              aria-pressed={collapseOlderPeriod}
              className={`flex items-center gap-2 px-3 py-2 text-xs border rounded-md transition-colors ${
                collapseOlderPeriod
                  ? "bg-brand-yellow/20 border-brand-yellow/60 text-brand-black"
                  : "bg-white border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
              }`}
            >
              Свернуть более раннее
            </button>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3 px-4 py-2 bg-brand-yellow/10 border border-brand-yellow/30 rounded-md">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-brand-black rounded-sm"></div>
                <span className="text-xs font-medium text-brand-black">CP:</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="font-semibold text-brand-black">
                  {criticalPathStats.criticalCount} из {criticalPathStats.totalTasks} задач
                </span>
                <span className="text-brand-black/60">•</span>
                <span className="font-semibold text-brand-black">
                  {criticalPathStats.projectLengthDays} дней
                </span>
                <span className="text-brand-black/60">•</span>
                <span className="font-semibold text-brand-black">
                  {criticalPathStats.criticalPercentage}% критичных
                </span>
              </div>
            </div>
            <div className="text-xs text-brand-black/60">
              CPM Auto-Scheduling • {tasks.length} задач
            </div>
          </div>
        </div>
      )}

      {/* Main Gantt Container */}
      <div
        className={activeTab === "gantt" ? "order-30 flex-1 overflow-auto" : "order-30 hidden"}
        ref={ganttScrollRef}
        data-gantt-scroll-container="true"
      >
        <div className="min-w-max">
          {/* Header Row - Tasks + Timeline Days */}
          <div
            className="flex border-b-2 border-brand-gray bg-white sticky top-0"
            style={{ height: `${HEADER_HEIGHT}px`, zIndex: GANTT_LAYER_HEADER }}
          >
            {/* Task Names Header */}
            <div
              className="flex items-center gap-3 px-4 border-r border-brand-gray bg-white sticky left-0"
              style={{ 
                width: `${TASK_NAME_WIDTH}px`, 
                minWidth: `${TASK_NAME_WIDTH}px`,
                zIndex: GANTT_LAYER_HEADER_LEFT,
              }}
            >
              <h2 className="text-sm font-semibold text-brand-black">
                Задачи
              </h2>
              <button
                onClick={addGroup}
                className="flex h-10 items-center gap-2 whitespace-nowrap px-3 text-xs text-brand-black bg-white hover:bg-surface-muted border border-brand-gray/80 rounded-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Добавить группу</span>
              </button>
              <button
                onClick={openGanttResourceFilter}
                className="flex h-10 w-[120px] shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 text-xs text-brand-black bg-white hover:bg-surface-muted border border-brand-gray/80 rounded-md transition-colors"
              >
                <Filter className="w-4 h-4" />
                <span>Фильтр</span>
              </button>
            </div>

            {/* Timeline Days Header */}
            <div className="flex" ref={ganttTimelineStartRef}>
              {leftSpacerWidth > 0 && (
                <div
                  aria-hidden="true"
                  style={{ width: `${leftSpacerWidth}px`, minWidth: `${leftSpacerWidth}px` }}
                />
              )}
              {visibleTimelineColumns.map((column) => {
                if (column.kind === "collapsed") {
                  return (
                    <div
                      key={`collapsed-${column.hiddenKind}-${column.startIndex}-${column.endIndex}`}
                      className="flex flex-col items-center justify-center border-r border-brand-gray text-[10px] font-semibold text-brand-black bg-brand-gray/20"
                      style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                      title={`Свернуто: ${column.rangeLabel}`}
                    >
                      <div>{column.label}</div>
                    </div>
                  );
                }
                const day = column.day;
                return (
                  <div
                    key={day.index}
                    className={`flex flex-col items-center justify-center border-r border-brand-gray text-xs font-semibold text-brand-black py-2 ${
                      day.isDeadline
                        ? 'bg-red-100/80'
                        : day.isToday
                        ? 'bg-blue-100/80'
                        : day.isWeekend
                        ? 'bg-gray-100/80'
                        : ''
                    }`}
                    style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                  >
                    <div>{day.dateLabel}</div>
                    <div className="text-[10px] font-normal text-brand-black/50 mt-0.5">
                      {day.dayOfWeek}
                    </div>
                  </div>
                );
              })}
              {rightSpacerWidth > 0 && (
                <div
                  aria-hidden="true"
                  style={{ width: `${rightSpacerWidth}px`, minWidth: `${rightSpacerWidth}px` }}
                />
              )}
            </div>
          </div>

          {/* Body - Task Rows */}
          <div className="relative">
            {/* Task Rows - Grouped by Groups */}
            {ganttRenderableGroups.map(group => {
                const groupResources = groupResourcesMap.get(group.id) || [];
                const groupTintColor = mixHexWithWhite(group.color, GROUP_TINT_ALPHA);
                
                return (
                  <React.Fragment key={group.id}>
                    {/* Group Header */}
                    <div 
                      className={`flex border-b-2 border-brand-gray ${
                        dropTarget?.position === 'group' && dropTarget?.groupId === group.id 
                          ? 'ring-2 ring-brand-yellow/60 ring-inset' 
                          : ''
                      } ${
                        groupDropTarget?.groupId === group.id && groupDropTarget.position === "before"
                          ? "border-t-2 border-brand-yellow"
                          : ""
                      } ${
                        groupDropTarget?.groupId === group.id && groupDropTarget.position === "after"
                          ? "border-b-2 border-brand-yellow"
                          : ""
                      }`}
                      style={{ 
                        backgroundColor: groupTintColor,
                        height: '40px'
                      }}
                      onDragOver={(e) => handleGroupHeaderDragOver(e, group.id)}
                      onDrop={(e) => handleGroupHeaderDrop(e, group.id)}
                      onDragLeave={() => {
                        if (draggedGroupId) {
                          setGroupDropTarget(null);
                          return;
                        }
                        setDropTarget(null);
                      }}
                    >
                      <div 
                        className="group flex items-center gap-3 px-4 border-r border-brand-gray sticky left-0"
                        style={{ 
                          width: `${TASK_NAME_WIDTH}px`, 
                          minWidth: `${TASK_NAME_WIDTH}px`,
                          backgroundColor: groupTintColor,
                          zIndex: GANTT_LAYER_LEFT_STICKY,
                        }}
                      >
                        <button
                          type="button"
                          draggable
                          onDragStart={(event) => handleGroupDragStart(event, group.id)}
                          onDragEnd={handleGroupDragEnd}
                          className="cursor-grab text-brand-black/40 hover:text-brand-black/70"
                          aria-label="Перетащить группу"
                          title="Перетащить группу"
                        >
                          <GripVertical className="w-4 h-4" />
                        </button>

                        <button 
                          onClick={() => toggleGroupCollapse(group.id)}
                          className="hover:bg-brand-yellow/20 p-1 rounded transition-colors"
                        >
                          {group.isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>

                        {/* Color Picker */}
                        <input
                          type="color"
                          value={group.color}
                          onChange={(e) => updateGroupColor(group.id, e.target.value)}
                          className="w-6 h-6 rounded cursor-pointer border border-brand-gray"
                          title="Изменить цвет группы"
                        />

                        {/* Editable Group Name */}
                        {editingGroupId === group.id ? (
                          <input
                            type="text"
                            value={group.name}
                            onChange={(e) => {
                              const newName = e.target.value;
                              setGroups(prevGroups =>
                                prevGroups.map(g =>
                                  g.id === group.id ? { ...g, name: newName } : g
                                )
                              );
                            }}
                            onBlur={() => {
                              updateGroupName(group.id, group.name);
                              setEditingGroupId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                updateGroupName(group.id, group.name);
                                setEditingGroupId(null);
                              }
                            }}
                            autoFocus
                            className="font-bold text-brand-black bg-transparent border-b-2 border-brand-yellow focus:outline-none px-1"
                          />
                        ) : (
                          <button
                            onClick={() => setEditingGroupId(group.id)}
                            className="font-bold text-brand-black hover:text-brand-yellow transition-colors"
                          >
                            {group.name}
                          </button>
                        )}

                        <div className="ml-auto flex items-center gap-2">
                          {groupResources.length > 0 && renderResourceBadges(groupResources)}
                          <button
                            onClick={() => openGroupDeletePrompt(group)}
                            className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-red-100 rounded"
                            title="Удалить группу"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                          </button>
                        </div>
                      </div>
                      <div className="flex">
                        {leftSpacerWidth > 0 && (
                          <div
                            aria-hidden="true"
                            style={{ width: `${leftSpacerWidth}px`, minWidth: `${leftSpacerWidth}px` }}
                          />
                        )}
                        {visibleTimelineColumns.map((column) => {
                          if (column.kind === "collapsed") {
                            return (
                              <div
                                key={`collapsed-${column.hiddenKind}-${column.startIndex}-${column.endIndex}`}
                                aria-hidden="true"
                                className="border-r border-brand-gray bg-brand-gray/30"
                                style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                                title={`Свернуто: ${column.rangeLabel}`}
                              />
                            );
                          }
                          const day = column.day;
                          return (
                            <div
                              key={`${group.id}-header-${day.index}`}
                              className={`border-r border-brand-gray ${
                                day.isDeadline
                                  ? 'bg-red-100/60'
                                  : day.isToday
                                  ? 'bg-blue-100/70'
                                  : day.isWeekend
                                  ? 'bg-gray-100/80'
                                  : ''
                              }`}
                              style={{
                                width: `${DAY_WIDTH}px`,
                                minWidth: `${DAY_WIDTH}px`,
                                backgroundColor:
                                  !day.isDeadline && !day.isWeekend && !day.isToday
                                    ? groupTintColor
                                    : undefined,
                              }}
                            />
                          );
                        })}
                        {rightSpacerWidth > 0 && (
                          <div
                            aria-hidden="true"
                            style={{ width: `${rightSpacerWidth}px`, minWidth: `${rightSpacerWidth}px` }}
                          />
                        )}
                      </div>
                    </div>

                    {/* Tasks in Group */}
                    {!group.isCollapsed && (() => {
                      const rootTasks = visibleTasks
                        .filter(t => t.groupId === group.id && t.parentId === null)
                        .sort((a, b) => a.order - b.order);
                      
                      return (
                        <>
                          {rootTasks.length === 0 ? (
                            <div className="relative h-0">
                            <InsertTaskLine
                              afterTaskId={null}
                              groupId={group.id}
                              parentId={null}
                              level={0}
                              isFirst={true}
                                source="group-empty"
                            />
                            </div>
                          ) : (
                            <>
                              {rootTasks.map((task, index) =>
                                renderTask(task, index === 0 ? null : rootTasks[index - 1].id)
                              )}
                              <div className="relative h-0">
                              <InsertTaskLine
                                  afterTaskId={rootTasks[rootTasks.length - 1].id}
                                groupId={group.id}
                                parentId={null}
                                level={0}
                                  source="group-end"
                              />
                              </div>
                            </>
                          )}
                        </>
                      );
                    })()}
                  </React.Fragment>
                );
              })}

            {showHeatmap && (
              <div className="border-t-2 border-brand-gray bg-white">
                {resources.length === 0 && (
                  <div className="px-4 py-3 text-xs text-brand-black/40">
                    Добавьте сотрудников, чтобы увидеть загрузку
                  </div>
                )}
                {resources.length > 0 && (
                  <>
                    <div className="border-b border-brand-gray/70 bg-surface-muted/70 px-3 py-1 text-[10px] font-semibold text-brand-black">
                      Активные сотрудники ({activeHeatmapResources.length})
                    </div>
                    {activeHeatmapResources.length > 0 ? (
                      activeHeatmapResources.map(resource => renderHeatmapResourceRow(resource))
                    ) : (
                      <div className="px-4 py-3 text-xs text-brand-black/40">
                        Нет активных сотрудников
                      </div>
                    )}
                    <button
                      type="button"
                      aria-expanded={inactiveHeatmapExpanded}
                      onClick={() => setInactiveHeatmapExpanded(prev => !prev)}
                      className="flex w-full items-center justify-between border-b border-brand-gray/70 bg-surface-muted/70 px-3 py-1 text-left text-[10px] font-semibold text-brand-black hover:bg-surface-muted"
                    >
                      <span>Неактивные сотрудники ({inactiveHeatmapResources.length})</span>
                      {inactiveHeatmapExpanded ? (
                        <ChevronUp className="h-3 w-3 text-brand-black/70" />
                      ) : (
                        <ChevronDown className="h-3 w-3 text-brand-black/70" />
                      )}
                    </button>
                    {inactiveHeatmapExpanded && (
                      <>
                        {inactiveHeatmapResources.length > 0 ? (
                          inactiveHeatmapResources.map(resource => renderHeatmapResourceRow(resource))
                        ) : (
                          <div className="px-4 py-3 text-xs text-brand-black/40">
                            Нет неактивных сотрудников
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
            
            {/* Пустое пространство внизу для лучшего UX */}
            <div className="h-8" />
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

const hasProjectPath = (pathname: string) => {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const normalizedPath = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname;
  const segments = normalizedPath.split("/").filter(Boolean);
  return segments[0] === "p" && Boolean(segments[1]);
};

function PageRouter() {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const shouldShowProject = useMemo(() => {
    const projectId = searchParams.get("projectId");
    if (projectId && projectId.trim().length > 0) return true;
    if (searchParams.get("new") === "1") return true;
    return hasProjectPath(pathname);
  }, [pathname, searchParams]);

  return shouldShowProject ? <ProjectApp /> : <ProjectsList />;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center text-sm text-brand-black/60">
          Загрузка...
        </div>
      }
    >
      <PageRouter />
    </Suspense>
  );
}
