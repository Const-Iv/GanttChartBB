import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { DEFAULT_WEEKLY_PROJECT_MANAGER_NAME, createDefaultWeeklyProfile } from "@/lib/initialState";
import { SSOT_CANONICAL_ACTUAL_CUTOVER_DATE } from "@/lib/metrics/canonicalActivation";
import { buildActualWorkLedger } from "@/lib/metrics/actualWorkLedger";
import {
  buildProgressRollup,
  buildProjectProgressRollup,
  getTaskProgressPercent,
} from "@/lib/progress/projectProgress";
import { formatDateKey, getTaskWorkingDates, isWorkingDay, parseDateKey } from "@/lib/schedule/dates";
import taskLoadModel from "@/lib/schedule/taskLoadModel";
import { formatWorkHours, parseWorkHours } from "@/lib/workHoursFormat";
import type {
  ProjectSnapshot,
  ReportingPeriod,
  Task,
  TaskAssignment,
  WeeklyReportComputedSnapshot,
  WeeklyReportLineFact,
  WeeklyReportHistoryEntry,
  WeeklyReportLineConfig,
  WeeklyReportLineSnapshot,
  WeeklyReportNarrativeBlocks,
  WeeklyReportProfile,
  WeeklyReportRollupStatus,
  WeeklyReportSourceRollup,
  WeeklyReportSourceType,
  WorkNorm,
} from "@/lib/types";

const { resolveTaskLoadModel: resolveTaskLoadModelModel } = taskLoadModel;

const REPORT_PERIOD_HEADING = /^(?:#{1,6}\s*)?(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})$/m;
const REPORT_SECTION_SPLIT = /\n(?=(?:#{1,6}\s*)?\d{2}\.\d{2}\.\d{4}\s*-\s*\d{2}\.\d{2}\.\d{4})/g;
const COURSE_PROGRESS_HEADING = "Прогресс по курсам:";
const COURSE_PROGRESS_HEADINGS = [COURSE_PROGRESS_HEADING, "Вехи:"];
const BLOCK_HEADINGS = [
  "Хорошие новости:",
  "С чем справляемся:",
  "Ключевые цели на будущую неделю:",
  "Выводы:",
];

const PROGRESS_DONE_THRESHOLD = 99.95;
const DEFAULT_COURSE_WEEKLY_LINE_LIMIT = 22;
const DISPLAYABLE_PROGRESS_THRESHOLD = 0.05;
const WEEKLY_PROGRESS_DELTA_THRESHOLD = 0.01;
const MANUAL_WEEKLY_PLACEHOLDER = "🔥";

const COURSE_STAGE_RULES: Array<{ stage: string; patterns: RegExp[] }> = [
  {
    stage: "проверка скриптов",
    patterns: [/провер\w*\s+скрипт/iu, /ревью\s+скрипт/iu],
  },
  {
    stage: "актуализация скриптов",
    patterns: [/актуализац\w*\s+скрипт/iu, /скрипт/iu, /сценар/iu],
  },
  {
    stage: "тесты и задания",
    patterns: [/тест/iu, /задан/iu, /дз\b/iu],
  },
  {
    stage: "ТЗ на слайды",
    patterns: [/\bтз\b.*слайд/iu, /техническ\w*\s+задан\w*.*слайд/iu],
  },
  {
    stage: "презентации",
    patterns: [/презентац/iu, /актуализац\w*\s+слайд/iu, /слайд/iu],
  },
  {
    stage: "озвучка",
    patterns: [/озвуч/iu, /запис\w*\s+голос/iu],
  },
  {
    stage: "генерация аватара",
    patterns: [/аватар/iu],
  },
  {
    stage: "финальный монтаж",
    patterns: [/монтаж/iu, /финальн\w*\s+сбор/iu],
  },
];

export const DEFAULT_WEEKLY_PROFILE_ID = "default";

export const createEmptyWeeklyNarrative = (): WeeklyReportNarrativeBlocks => ({
  goodNews: "",
  challenges: "",
  nextGoals: "",
  conclusions: "",
});

const roundPercent = (value: number) => Math.round(value * 100) / 100;
const roundHours = (value: number) => Math.round(value * 60) / 60;

const parseRuDate = (value: string): Date | null => {
  const match = String(value || "").trim().match(/^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/);
  if (!match) return null;
  const [, dayRaw, monthRaw, yearRaw] = match;
  const year = yearRaw.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw);
  const date = new Date(year, Number(monthRaw) - 1, Number(dayRaw));
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatFullDate = (date: Date | null) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear());
  return `${day}.${month}.${year}`;
};

const formatShortYearDate = (date: Date | null) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
};

const formatCompactHours = (value: number) => formatWorkHours(value);

export const formatActualLedgerSeconds = (value: number) => {
  const totalSeconds = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const formatOverallPercent = (value: number) => roundPercent(value).toFixed(2);

const formatLinePercent = (value: number) => roundPercent(value).toFixed(1).replace(".", ",");

const normalizeText = (value: string) => value.trim().replace(/\s+/g, " ");

const normalizeLookupKey = (value: string) =>
  normalizeText(value)
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();

const escapeMarkdownPipe = (value: string) => value.replace(/\|/g, "\\|");

export const buildShortCourseTitle = (title: string, fallbackIndex: number) => {
  const normalized = normalizeText(title);
  const match = normalized.match(/^Курс\s*(?:№\s*)?(\d+(?:[.,]\d+)?)/iu);
  if (match?.[1]) {
    return `Курс ${match[1].replace(",", ".")}`;
  }
  return normalized || `Курс ${fallbackIndex}`;
};

export const resolveDefaultWeeklyProjectManager = (snapshot: ProjectSnapshot) => {
  const projectRoleIds = new Set(
    snapshot.roles
      .filter((role) => /проджект|project/i.test(role.name))
      .map((role) => role.id)
  );
  const projectManager = snapshot.resources
    .filter((resource) => resource.isActive !== false)
    .find((resource) => projectRoleIds.has(resource.roleId || ""));
  const fullName = projectManager
    ? normalizeText(`${projectManager.firstName || ""} ${projectManager.lastName || ""}`)
    : "";
  return fullName || DEFAULT_WEEKLY_PROJECT_MANAGER_NAME;
};

const buildProgressBar = (percent: number, filled: string, empty: string) => {
  const safePercent = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const filledCount = Math.max(0, Math.min(10, Math.floor(safePercent / 10)));
  return `${filled.repeat(filledCount)}${empty.repeat(10 - filledCount)}`;
};

const isDateInRange = (date: Date, startDate: Date, endDate: Date) => {
  const current = normalizeToLocalMidnight(date).getTime();
  const start = normalizeToLocalMidnight(startDate).getTime();
  const end = normalizeToLocalMidnight(endDate).getTime();
  return current >= start && current <= end;
};

const collectTaskPlannedDailyMap = (
  task: Task,
  workNormByTaskTypeId: Map<string, WorkNorm>
) => {
  const loadModel = resolveTaskLoadModelModel(task, {
    norm: task.taskTypeId ? workNormByTaskTypeId.get(task.taskTypeId) ?? null : null,
    getWorkingDateKeys: (taskWindow) =>
      getTaskWorkingDates(taskWindow as Task).map((date) => formatDateKey(date)),
    getSegmentWorkingDateKeys: (taskWindow, segment) =>
      collectSegmentWorkingDates(
        segment as NonNullable<Task["segments"]>[number],
        new Set(taskWindow.manualWorkingDates ?? []),
        !isWorkingDay(
          segment.startDate instanceof Date ? segment.startDate : new Date(segment.startDate ?? new Date())
        )
      ).map((date) => formatDateKey(date)),
  });

  const normalized: Record<string, number> = {};
  Object.entries(loadModel.dailyHoursByDate).forEach(([dateKey, hours]) => {
    normalized[dateKey] = roundHours(hours);
  });
  return normalized;
};

const collectAssignmentActualDailyMap = (assignment: TaskAssignment, task: Task | null) => {
  const explicit = assignment.actualDaily && typeof assignment.actualDaily === "object" ? assignment.actualDaily : null;
  if (explicit && Object.keys(explicit).length > 0) {
    const normalized: Record<string, number> = {};
    Object.entries(explicit).forEach(([dateKey, hours]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
      normalized[dateKey] = roundHours(hours);
    });
    if (Object.keys(normalized).length > 0) return normalized;
  }
  const totalHours =
    typeof assignment.actualHours === "number" && Number.isFinite(assignment.actualHours) && assignment.actualHours > 0
      ? assignment.actualHours
      : 0;
  if (totalHours <= 0) return {};
  const fallbackDate = task?.startDate ? formatDateKey(new Date(task.startDate)) : formatDateKey(new Date());
  return { [fallbackDate]: roundHours(totalHours) };
};

const getLeafTasks = (snapshot: ProjectSnapshot) => snapshot.tasksData.filter((task) => !task.isParent);

const getTaskProgress = (task: Task) => {
  return getTaskProgressPercent(task);
};

const getRollupStatus = (progressPercent: number, completedTaskCount: number, totalTaskCount: number): WeeklyReportRollupStatus => {
  if (totalTaskCount > 0 && completedTaskCount >= totalTaskCount) return "done";
  if (progressPercent > 0.01) return "in-progress";
  return "todo";
};

const summarizeTaskNames = (tasks: Task[]) => {
  const names = tasks
    .map((task) => normalizeText(task.name))
    .filter(Boolean)
    .slice(0, 2);
  return names.join(", ");
};

const buildRollupComment = (tasks: Task[], progressPercent: number) => {
  if (tasks.length === 0) return "источник не найден";
  if (progressPercent >= PROGRESS_DONE_THRESHOLD) return "завершено";
  const active = tasks
    .filter((task) => getTaskProgress(task) < PROGRESS_DONE_THRESHOLD)
    .sort((left, right) => {
      const progressDelta = getTaskProgress(right) - getTaskProgress(left);
      if (Math.abs(progressDelta) > 0.001) return progressDelta;
      return (left.order || 0) - (right.order || 0);
    });
  const names = summarizeTaskNames(active.length > 0 ? active : tasks);
  return names || "в работе";
};

const buildRollupFromTasks = (
  sourceType: WeeklyReportSourceType,
  sourceId: string,
  sourceLabel: string,
  tasks: Task[],
  workNormByTaskTypeId: Map<string, WorkNorm>
): WeeklyReportSourceRollup => {
  const leafTasks = tasks.filter((task) => !task.isParent);
  const rollup = buildProgressRollup(leafTasks, Array.from(workNormByTaskTypeId.values()));
  const progressPercent = rollup.progressPercent;
  const completedTaskCount = rollup.completedTaskCount;
  const totalTaskCount = rollup.totalTaskCount;

  return {
    sourceType,
    sourceId,
    sourceLabel,
    progressPercent: roundPercent(progressPercent),
    completedTaskCount,
    totalTaskCount,
    status: getRollupStatus(progressPercent, completedTaskCount, totalTaskCount),
    comment: rollup.hasPlannedHours ? buildRollupComment(leafTasks, progressPercent) : "нет плановых часов",
  };
};

const findPeriodByRange = (reportingPeriods: ReportingPeriod[] | undefined, startDate: Date, endDate: Date) => {
  return (reportingPeriods || []).find((period) => {
    const periodStart = normalizeToLocalMidnight(new Date(period.startDate)).getTime();
    const periodEnd = normalizeToLocalMidnight(new Date(period.endDate)).getTime();
    return (
      periodStart === normalizeToLocalMidnight(startDate).getTime() &&
      periodEnd === normalizeToLocalMidnight(endDate).getTime()
    );
  });
};

const parseHeadingBlock = (section: string, heading: string) => {
  const normalizedHeading = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headingMatch = new RegExp(`(?:^|\\n)\\*{0,2}${normalizedHeading}\\*{0,2}\\s*\\n?`, "m").exec(section);
  if (!headingMatch || typeof headingMatch.index !== "number") return "";
  const startIndex = headingMatch.index + headingMatch[0].length;
  const remainder = section.slice(startIndex);

  const nextHeadingIndexes = BLOCK_HEADINGS
    .filter((item) => item !== heading)
    .map((item) => {
      const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = new RegExp(`\\n\\*{0,2}${escaped}\\*{0,2}\\s*\\n?`, "m").exec(remainder);
      return typeof match?.index === "number" ? startIndex + match.index : -1;
    })
    .filter((index) => index >= 0);

  const endIndex = nextHeadingIndexes.length > 0 ? Math.min(...nextHeadingIndexes) : section.length;
  return section.slice(startIndex, endIndex).trim();
};

const parseFirstHeadingBlock = (section: string, headings: string[]) => {
  for (const heading of headings) {
    const block = parseHeadingBlock(section, heading);
    if (block) return block;
  }
  return "";
};

const extractLatestLink = (section: string, label: string) => {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = section.match(new RegExp(`\\[${escaped}\\]\\(([^)]+)\\)`));
  return match?.[1]?.trim() || "";
};

const parseMetricNumber = (raw: string) => {
  const normalized = raw.replace(",", ".").replace(/[^\d.-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};

const WORK_HOURS_VALUE_PATTERN = "[+-]?\\d+(?::[0-5]\\d|[,.]\\d+)?";

const parseLegacyLine = (line: string, index: number): WeeklyReportLineSnapshot | null => {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const statusMatch = trimmed.match(/^(✅|▶️|⏸️|⚠️|❌)/u);
  if (!statusMatch) return null;
  const icon = statusMatch[1];
  let remainder = trimmed.slice(icon.length).trim();
  let progressPercent = 0;
  const progressMatch = remainder.match(/\(([\d.,]+)%\)\s*$/);
  if (progressMatch) {
    progressPercent = parseMetricNumber(progressMatch[1]);
    remainder = remainder.slice(0, progressMatch.index).trim();
  }
  let comment = "";
  const commentMatch = remainder.match(/^(.*)\(([^()]*)\)\s*$/);
  if (commentMatch) {
    remainder = commentMatch[1].trim();
    comment = normalizeText(commentMatch[2]);
  }
  const status: WeeklyReportRollupStatus =
    icon === "✅" ? "done" : progressPercent > 0 ? "in-progress" : "todo";
  return {
    configId: `legacy-line-${index + 1}`,
    title: remainder,
    sourceType: "group",
    sourceId: "",
    sourceLabel: remainder,
    progressPercent: roundPercent(progressPercent),
    completedTaskCount: status === "done" ? 1 : 0,
    totalTaskCount: 1,
    status,
    comment,
  };
};

export const parseLegacyWeeklyArchive = (
  archiveMarkdown: string,
  reportingPeriods: ReportingPeriod[] = []
): WeeklyReportHistoryEntry[] => {
  const sections = archiveMarkdown
    .split(REPORT_SECTION_SPLIT)
    .map((section) => section.trim())
    .filter(Boolean);

  const entries: Array<WeeklyReportHistoryEntry | null> = sections.map((section, index) => {
      const headingMatch = section.match(REPORT_PERIOD_HEADING);
      if (!headingMatch) return null;

      const startDate = parseRuDate(headingMatch[1]);
      const endDate = parseRuDate(headingMatch[2]);
      if (!startDate || !endDate) return null;

      const matchedPeriod = findPeriodByRange(reportingPeriods, startDate, endDate);
      const projectNameMatch = section.match(/\*\*([^*\n]+)\*\*/);
      const startLabelMatch = section.match(/🛫\*\*Старт:\*\*\s*\*\*(\d{2}\.\d{2}\.\d{2,4})\*\*/u);
      const finishLabelMatch = section.match(/🏁\*\*Финиш:\*\*\s*([\s\S]*?)\s*\*\*-\s*(\d{2}\.\d{2}\.\d{2,4})\*\*/u);
      const overallMatch = section.match(/\*\*([^*\n:]+):\s*([\d.]+)%\*\*/u);
      const elapsedMatch = section.match(/\*\*Прошло времени до дедлайна:\s*([\d.]+)%\*\*/u);
      const weeklyPlanMatch = section.match(new RegExp(`Время за неделю:\\s*(${WORK_HOURS_VALUE_PATTERN})\\s*ч\\s*\\(план\\)`, "u"));
      const weeklyFactMatch = section.match(new RegExp(`Время за неделю:\\s*(${WORK_HOURS_VALUE_PATTERN})\\s*ч\\s*\\(факт\\)`, "gu"));
      const totalActualMatch = section.match(new RegExp(`🗓️Время всего:\\s*(${WORK_HOURS_VALUE_PATTERN})\\s*ч\\s*\\(факт\\)`, "u"));
      const managerMatch = section.match(/🏄‍♂️Проджект:\s*([^\n]+)/u);
      const milestonesBlock = parseFirstHeadingBlock(section, COURSE_PROGRESS_HEADINGS);

      const lineSnapshots = milestonesBlock
        .split("\n")
        .map((line, lineIndex) => parseLegacyLine(line, lineIndex))
        .filter((line): line is WeeklyReportLineSnapshot => Boolean(line));

      const kickoffDate = startLabelMatch ? parseRuDate(startLabelMatch[1]) : null;
      const deadlineDate = finishLabelMatch ? parseRuDate(finishLabelMatch[2]) : null;
      const overallProgressLabel = overallMatch ? normalizeText(overallMatch[1]) : "Реализовано по проекту";
      const overallProgressPercent = overallMatch ? parseMetricNumber(overallMatch[2]) : 0;

      const snapshot: WeeklyReportComputedSnapshot = {
        projectName: projectNameMatch ? normalizeText(projectNameMatch[1]) : "Проект",
        periodId: matchedPeriod?.id || `legacy-${formatDateKey(startDate)}`,
        periodLabel: matchedPeriod?.label || `${formatFullDate(startDate)} - ${formatFullDate(endDate)}`,
        rangeStartDate: startDate,
        rangeEndDate: endDate,
        kickoffDate,
        finishLabel: finishLabelMatch ? normalizeText(finishLabelMatch[1].replace(/\*\*/g, "")) : "",
        deadlineDate,
        overallProgressLabel,
        overallProgressPercent: roundPercent(overallProgressPercent),
        elapsedToDeadlinePercent: elapsedMatch ? parseMetricNumber(elapsedMatch[1]) : null,
        weeklyPlannedHours: weeklyPlanMatch ? roundHours(parseWorkHours(weeklyPlanMatch[1])) : 0,
        weeklyActualHours:
          weeklyFactMatch && weeklyFactMatch.length > 0
            ? roundHours(parseWorkHours(weeklyFactMatch[weeklyFactMatch.length - 1]?.match(new RegExp(WORK_HOURS_VALUE_PATTERN))?.[0] || "0"))
            : 0,
        totalActualHours: totalActualMatch ? roundHours(parseWorkHours(totalActualMatch[1])) : 0,
        projectManagerName: managerMatch ? normalizeText(managerMatch[1]) : "",
        idealConceptLabel: "ИК",
        idealConceptUrl: extractLatestLink(section, "ИК"),
        projectLinkLabel: "Проект",
        projectLinkUrl: extractLatestLink(section, "Проект"),
        groupRollups: [],
        milestoneRollups: [],
        lineSnapshots,
        lineFacts: [],
      };

      const narrative: WeeklyReportNarrativeBlocks = {
        goodNews: parseHeadingBlock(section, "Хорошие новости:"),
        challenges: parseHeadingBlock(section, "С чем справляемся:"),
        nextGoals: parseHeadingBlock(section, "Ключевые цели на будущую неделю:"),
        conclusions: parseHeadingBlock(section, "Выводы:"),
      };

      const entry: WeeklyReportHistoryEntry = {
        id: `legacy-${matchedPeriod?.id || formatDateKey(startDate)}-${index + 1}`,
        periodId: snapshot.periodId,
        periodLabel: snapshot.periodLabel,
        rangeStartDate: startDate,
        rangeEndDate: endDate,
        source: "legacy" as const,
        generatedAt: endDate,
        updatedAt: endDate,
        snapshot,
        recommendations: { ...narrative },
        narrative,
        markdown: section.trim(),
      };
      return entry;
    });

  return entries
    .filter((entry): entry is WeeklyReportHistoryEntry => entry !== null)
    .sort((left, right) => right.rangeStartDate.getTime() - left.rangeStartDate.getTime());
};

export const buildWeeklyProfileFromEntry = (
  entry: WeeklyReportHistoryEntry | null,
  projectStartDate: Date,
  fallbackProjectUrl = ""
): WeeklyReportProfile => {
  if (!entry?.snapshot) {
    return {
      ...createDefaultWeeklyProfile(projectStartDate),
      id: DEFAULT_WEEKLY_PROFILE_ID,
      projectLinkUrl: fallbackProjectUrl,
    };
  }
  return {
    id: DEFAULT_WEEKLY_PROFILE_ID,
    kickoffDate: entry.snapshot.kickoffDate || new Date(projectStartDate),
    finishLabel: entry.snapshot.finishLabel,
    deadlineDate: entry.snapshot.deadlineDate,
    overallProgressLabel: entry.snapshot.overallProgressLabel,
    projectManagerName: entry.snapshot.projectManagerName,
    idealConceptLabel: entry.snapshot.idealConceptLabel || "ИК",
    idealConceptUrl: entry.snapshot.idealConceptUrl,
    projectLinkLabel: entry.snapshot.projectLinkLabel || "Проект",
    projectLinkUrl: entry.snapshot.projectLinkUrl || fallbackProjectUrl,
  };
};

const findBestSourceMatch = (
  title: string,
  snapshot: ProjectSnapshot
): { sourceType: WeeklyReportSourceType; sourceId: string } | null => {
  const normalizedTitle = normalizeLookupKey(title);
  if (!normalizedTitle) return null;

  const groups = snapshot.groups.map((group) => ({
    sourceType: "group" as const,
    sourceId: group.id,
    score:
      normalizeLookupKey(group.name) === normalizedTitle
        ? 100
        : normalizeLookupKey(group.name).includes(normalizedTitle) || normalizedTitle.includes(normalizeLookupKey(group.name))
        ? 80
        : 0,
  }));

  const milestones = getLeafTasks(snapshot)
    .filter((task) => task.isMilestone === true)
    .map((task) => ({
      sourceType: "milestone" as const,
      sourceId: task.id,
      score:
        normalizeLookupKey(task.name) === normalizedTitle
          ? 95
          : normalizeLookupKey(task.name).includes(normalizedTitle) || normalizedTitle.includes(normalizeLookupKey(task.name))
          ? 75
          : 0,
    }));

  const best = [...groups, ...milestones]
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)[0];

  return best ? { sourceType: best.sourceType, sourceId: best.sourceId } : null;
};

export const buildDefaultCourseWeeklyLineConfig = (
  snapshot: ProjectSnapshot,
  limit = DEFAULT_COURSE_WEEKLY_LINE_LIMIT
): WeeklyReportLineConfig[] => {
  return snapshot.groups
    .slice()
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    .slice(0, limit)
    .map((group, index) => {
      const groupTasks = getLeafTasks(snapshot).filter((task) => task.groupId === group.id);
      const progressPercent = buildProgressRollup(groupTasks, snapshot.workNorms).progressPercent;
      return {
        group,
        index,
        progressPercent,
      };
    })
    .filter((item) => item.progressPercent >= DISPLAYABLE_PROGRESS_THRESHOLD)
    .map((item, order) => ({
      id: `weekly-course-${item.group.id}`,
      title: buildShortCourseTitle(item.group.name, item.index + 1),
      sourceType: "group",
      sourceId: item.group.id,
      order,
    }));
};

export const resolveWeeklyLineConfig = (
  snapshot: ProjectSnapshot,
  lineConfig: WeeklyReportLineConfig[]
) => (lineConfig.length > 0 ? lineConfig : buildDefaultCourseWeeklyLineConfig(snapshot));

export const buildSuggestedWeeklyLineConfig = (
  snapshot: ProjectSnapshot,
  seedEntry: WeeklyReportHistoryEntry | null
): WeeklyReportLineConfig[] => {
  if (!seedEntry?.snapshot || seedEntry.snapshot.lineSnapshots.length === 0) {
    return [];
  }

  return seedEntry.snapshot.lineSnapshots
    .map((line, index) => {
      const matchedSource = findBestSourceMatch(line.title, snapshot);
      return {
        id: `weekly-line-${index + 1}`,
        title: line.title,
        sourceType: matchedSource?.sourceType || "group",
        sourceId: matchedSource?.sourceId || "",
        order: index,
      };
    })
    .sort((left, right) => left.order - right.order);
};

const buildGroupRollups = (
  snapshot: ProjectSnapshot,
  workNormByTaskTypeId: Map<string, WorkNorm>
) =>
  snapshot.groups
    .map((group) =>
      buildRollupFromTasks(
        "group",
        group.id,
        group.name,
        getLeafTasks(snapshot).filter((task) => task.groupId === group.id),
        workNormByTaskTypeId
      )
    )
    .sort((left, right) => left.sourceLabel.localeCompare(right.sourceLabel, "ru", { sensitivity: "base" }));

const buildMilestoneRollups = (
  snapshot: ProjectSnapshot,
  workNormByTaskTypeId: Map<string, WorkNorm>
) =>
  getLeafTasks(snapshot)
    .filter((task) => task.isMilestone === true)
    .map((task) => buildRollupFromTasks("milestone", task.id, task.name, [task], workNormByTaskTypeId))
    .sort((left, right) => left.sourceLabel.localeCompare(right.sourceLabel, "ru", { sensitivity: "base" }));

const getRollupBySourceKey = (rollups: WeeklyReportSourceRollup[]) => {
  const map = new Map<string, WeeklyReportSourceRollup>();
  rollups.forEach((rollup) => {
    map.set(`${rollup.sourceType}:${rollup.sourceId}`, rollup);
  });
  return map;
};

const resolveLineSnapshots = (
  lineConfig: WeeklyReportLineConfig[],
  groupRollups: WeeklyReportSourceRollup[],
  milestoneRollups: WeeklyReportSourceRollup[]
): WeeklyReportLineSnapshot[] => {
  const sourceMap = getRollupBySourceKey([...groupRollups, ...milestoneRollups]);
  return lineConfig
    .slice()
    .sort((left, right) => left.order - right.order)
    .map((config) => {
      const rollup = sourceMap.get(`${config.sourceType}:${config.sourceId}`);
      return {
        configId: config.id,
        title: config.title,
        sourceType: config.sourceType,
        sourceId: config.sourceId,
        sourceLabel: rollup?.sourceLabel || config.title,
        progressPercent: rollup?.progressPercent ?? 0,
        completedTaskCount: rollup?.completedTaskCount ?? 0,
        totalTaskCount: rollup?.totalTaskCount ?? 0,
        status: rollup?.status ?? "todo",
        comment: rollup?.comment || "источник не найден",
      };
    });
};

const getPreviousEntryForPeriod = (
  history: WeeklyReportHistoryEntry[],
  selectedPeriod: ReportingPeriod
) => {
  return history
    .filter((entry) => entry.rangeEndDate.getTime() < new Date(selectedPeriod.startDate).getTime())
    .sort((left, right) => right.rangeEndDate.getTime() - left.rangeEndDate.getTime())[0] || null;
};

const getPreviousLineBySource = (
  entry: WeeklyReportHistoryEntry | null,
  line: WeeklyReportLineSnapshot
) => {
  const lineKey = `${line.sourceType}:${line.sourceId}`;
  return (
    entry?.snapshot?.lineSnapshots.find((candidate) => `${candidate.sourceType}:${candidate.sourceId}` === lineKey) || null
  );
};

const getReportTasks = (
  snapshot: ProjectSnapshot,
  lineConfig: WeeklyReportLineConfig[]
) => {
  const groupIds = new Set(
    lineConfig
      .filter((line) => line.sourceType === "group")
      .map((line) => line.sourceId)
  );
  const milestoneIds = new Set(
    lineConfig
      .filter((line) => line.sourceType === "milestone")
      .map((line) => line.sourceId)
  );
  const tasks = getLeafTasks(snapshot).filter(
    (task) => groupIds.has(task.groupId) || milestoneIds.has(task.id)
  );
  const hasConfiguredSources = groupIds.size > 0 || milestoneIds.size > 0;
  return tasks.length > 0 || hasConfiguredSources ? tasks : getLeafTasks(snapshot);
};

const getTaskReportEndDate = (task: Task) => {
  const workingDates = getTaskWorkingDates(task);
  if (workingDates.length > 0) {
    return normalizeToLocalMidnight(workingDates[workingDates.length - 1]);
  }
  const startDate = normalizeToLocalMidnight(new Date(task.startDate));
  if (Number.isNaN(startDate.getTime())) return null;
  const duration = Math.max(1, Math.round(Number(task.duration) || 1));
  const endDate = new Date(startDate);
  endDate.setDate(startDate.getDate() + duration - 1);
  return normalizeToLocalMidnight(endDate);
};

export const inferWeeklyDeadlineDate = (
  snapshot: ProjectSnapshot,
  lineConfig: WeeklyReportLineConfig[]
) => {
  const reportTasks = getReportTasks(snapshot, lineConfig);
  return reportTasks.reduce<Date | null>((latest, task) => {
    const taskEndDate = getTaskReportEndDate(task);
    if (!taskEndDate) return latest;
    if (!latest || taskEndDate.getTime() > latest.getTime()) return taskEndDate;
    return latest;
  }, null);
};

const inferProjectDeadlineDate = (snapshot: ProjectSnapshot) =>
  getLeafTasks(snapshot).reduce<Date | null>((latest, task) => {
    const taskEndDate = getTaskReportEndDate(task);
    if (!taskEndDate) return latest;
    if (!latest || taskEndDate.getTime() > latest.getTime()) return taskEndDate;
    return latest;
  }, null);

const getLegacyProjectActualHours = (snapshot: ProjectSnapshot) => {
  const taskById = new Map(snapshot.tasksData.map((task) => [task.id, task]));
  const projectTaskIds = new Set(getLeafTasks(snapshot).map((task) => task.id));
  return roundHours(
    snapshot.assignments.reduce((sum, assignment) => {
      if (!projectTaskIds.has(assignment.taskId)) return sum;
      const actualDaily = collectAssignmentActualDailyMap(assignment, taskById.get(assignment.taskId) || null);
      return (
        sum +
        Object.values(actualDaily).reduce((dailySum, hours) => dailySum + (Number.isFinite(hours) ? hours : 0), 0)
      );
    }, 0)
  );
};

type WeeklyActualLedgerContext = {
  secondsByTaskIdForPeriod: Map<string, number>;
  evidence: NonNullable<WeeklyReportComputedSnapshot["actualLedger"]>;
};

const buildWeeklyActualLedgerContext = (
  snapshot: ProjectSnapshot,
  period: ReportingPeriod,
  reportTasks: Task[]
): WeeklyActualLedgerContext => {
  const ledger = buildActualWorkLedger({
    tasks: snapshot.tasksData,
    assignments: snapshot.assignments,
    resources: snapshot.resources,
  });
  const leafTasks = getLeafTasks(snapshot);
  const reportTaskIds = new Set(reportTasks.map(task => task.id));
  const periodStart = new Date(period.startDate);
  const periodEnd = new Date(period.endDate);
  const periodEntries = ledger.entries.filter(entry => {
    if (!entry.dateKey) return false;
    return isDateInRange(parseDateKey(entry.dateKey), periodStart, periodEnd);
  });
  const reportLineEntries = periodEntries.filter(
    entry => entry.bucket === "budgeted" && reportTaskIds.has(entry.taskId)
  );
  const secondsByTaskIdForPeriod = new Map<string, number>();
  reportLineEntries.forEach(entry => {
    secondsByTaskIdForPeriod.set(
      entry.taskId,
      (secondsByTaskIdForPeriod.get(entry.taskId) || 0) + entry.seconds
    );
  });
  const projectBudgetedEntries = ledger.entries.filter(entry => entry.bucket === "budgeted");

  return {
    secondsByTaskIdForPeriod,
    evidence: {
      formulaVersion: ledger.formulaVersion,
      cutoverDate: SSOT_CANONICAL_ACTUAL_CUTOVER_DATE,
      completeness: ledger.completeness,
      asReportedTotalHours: getLegacyProjectActualHours(snapshot),
      reportLines: {
        includedTaskCount: reportTasks.length,
        excludedTaskCount: Math.max(0, leafTasks.length - reportTasks.length),
        includedFactCount: reportLineEntries.length,
        excludedFactCount: Math.max(0, periodEntries.length - reportLineEntries.length),
        actualSeconds: reportLineEntries.reduce((sum, entry) => sum + entry.seconds, 0),
      },
      projectTotal: {
        includedTaskCount: leafTasks.length,
        excludedTaskCount: Math.max(0, snapshot.tasksData.length - leafTasks.length),
        includedFactCount: projectBudgetedEntries.length,
        excludedFactCount: Math.max(0, ledger.entries.length - projectBudgetedEntries.length),
        actualSeconds: ledger.totals.budgetedSeconds,
      },
    },
  };
};

const getWeeklyHours = (
  snapshot: ProjectSnapshot,
  period: ReportingPeriod,
  reportTasks: Task[],
  actualLedger: WeeklyActualLedgerContext
) => {
  const workNormByTaskTypeId = new Map(snapshot.workNorms.map((norm) => [norm.taskTypeId, norm]));
  const plannedHours = roundHours(
    reportTasks.reduce((sum, task) => {
      const daily = collectTaskPlannedDailyMap(task, workNormByTaskTypeId);
      return (
        sum +
        Object.entries(daily).reduce((dailySum, [dateKey, hours]) => {
          const date = parseDateKey(dateKey);
          return dailySum + (isDateInRange(date, new Date(period.startDate), new Date(period.endDate)) ? hours : 0);
        }, 0)
      );
    }, 0)
  );
  const actualHours = actualLedger.evidence.reportLines.actualSeconds / 3600;
  return { plannedHours, actualHours };
};

const getTaskWeeklyPlannedHours = (
  task: Task,
  period: ReportingPeriod,
  workNormByTaskTypeId: Map<string, WorkNorm>
) => {
  const daily = collectTaskPlannedDailyMap(task, workNormByTaskTypeId);
  return roundHours(
    Object.entries(daily).reduce((sum, [dateKey, hours]) => {
      const date = parseDateKey(dateKey);
      return sum + (isDateInRange(date, new Date(period.startDate), new Date(period.endDate)) ? hours : 0);
    }, 0)
  );
};

const getTaskWeeklyActualHours = (
  task: Task,
  actualLedger: WeeklyActualLedgerContext
) =>
  (actualLedger.secondsByTaskIdForPeriod.get(task.id) || 0) / 3600;

const inferStageFromText = (value: string) => {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  const matchedRule = COURSE_STAGE_RULES.find((rule) =>
    rule.patterns.some((pattern) => pattern.test(normalized))
  );
  return matchedRule?.stage || null;
};

const inferTaskStage = (task: Task, taskTypeName: string) =>
  inferStageFromText(taskTypeName) || inferStageFromText(task.name);

const isTaskFactDone = (fact: WeeklyReportLineFact["taskFacts"][number]) =>
  fact.status === "done" || fact.progressPercent >= PROGRESS_DONE_THRESHOLD;

const selectLineStage = (taskFacts: WeeklyReportLineFact["taskFacts"]) => {
  const stagedOpenTasks = taskFacts.filter((fact) => fact.stage && !isTaskFactDone(fact));
  const relevantStage =
    stagedOpenTasks.find((fact) => fact.weeklyPlannedHours > 0.01 || fact.weeklyActualHours > 0.01) ||
    stagedOpenTasks[0] ||
    taskFacts.find((fact) => fact.stage);
  return relevantStage?.stage || null;
};

const getTasksForWeeklyLine = (snapshot: ProjectSnapshot, line: WeeklyReportLineConfig) => {
  const leafTasks = getLeafTasks(snapshot);
  if (line.sourceType === "milestone") {
    return leafTasks.filter((task) => task.id === line.sourceId);
  }
  return leafTasks.filter((task) => task.groupId === line.sourceId);
};

const buildWeeklyLineFacts = (params: {
  snapshot: ProjectSnapshot;
  period: ReportingPeriod;
  lineConfig: WeeklyReportLineConfig[];
  workNormByTaskTypeId: Map<string, WorkNorm>;
  actualLedger: WeeklyActualLedgerContext;
}): WeeklyReportLineFact[] => {
  const taskTypeNameById = new Map(params.snapshot.taskTypes.map((taskType) => [taskType.id, taskType.name]));
  return params.lineConfig
    .slice()
    .sort((left, right) => left.order - right.order)
    .map((line) => {
      const taskFacts = getTasksForWeeklyLine(params.snapshot, line)
        .slice()
        .sort((left, right) => (left.order || 0) - (right.order || 0))
        .map((task) => {
          const taskTypeName = task.taskTypeId ? taskTypeNameById.get(task.taskTypeId) || "" : "";
          const weeklyPlannedHours = getTaskWeeklyPlannedHours(task, params.period, params.workNormByTaskTypeId);
          const weeklyActualHours = getTaskWeeklyActualHours(task, params.actualLedger);
          return {
            taskId: task.id,
            taskName: normalizeText(task.name),
            taskTypeName: normalizeText(taskTypeName),
            status: task.status,
            progressPercent: roundPercent(getTaskProgress(task)),
            weeklyPlannedHours,
            weeklyActualHours,
            stage: inferTaskStage(task, taskTypeName),
          };
        });
      const weeklyPlannedHours = roundHours(
        taskFacts.reduce((sum, fact) => sum + fact.weeklyPlannedHours, 0)
      );
      const weeklyActualHours = roundHours(
        taskFacts.reduce((sum, fact) => sum + fact.weeklyActualHours, 0)
      );
      return {
        configId: line.id,
        title: line.title,
        sourceType: line.sourceType,
        sourceId: line.sourceId,
        weeklyPlannedHours,
        weeklyActualHours,
        hasWeeklyPlan: weeklyPlannedHours > 0.01,
        hasWeeklyActual: weeklyActualHours > 0.01,
        stage: selectLineStage(taskFacts),
        taskFacts,
      };
    });
};

const getElapsedToDeadlinePercent = (
  kickoffDate: Date | null,
  deadlineDate: Date | null,
  asOfDate: Date
) => {
  if (!kickoffDate || !deadlineDate) return null;
  const start = normalizeToLocalMidnight(kickoffDate).getTime();
  const end = normalizeToLocalMidnight(deadlineDate).getTime();
  const current = normalizeToLocalMidnight(asOfDate).getTime();
  if (end <= start) return null;
  const clampedCurrent = Math.max(start, Math.min(current, end));
  return roundPercent(((clampedCurrent - start) / (end - start)) * 100);
};

export const validateWeeklyReportSetup = (
  snapshot: ProjectSnapshot,
  profile: WeeklyReportProfile | null,
  lineConfig: WeeklyReportLineConfig[]
) => {
  const errors: string[] = [];
  if (!profile) {
    errors.push("Не заполнен weekly profile.");
    return errors;
  }
  if (!normalizeText(profile.finishLabel)) {
    errors.push("В weekly profile не заполнено описание финиша.");
  }
  const effectiveLineConfig = resolveWeeklyLineConfig(snapshot, lineConfig);
  if (!profile.deadlineDate && !inferProjectDeadlineDate(snapshot)) {
    errors.push("В weekly profile не задан дедлайн.");
  }
  if (effectiveLineConfig.length === 0) {
    errors.push("Не удалось определить список строк блока «Прогресс по курсам».");
  }

  const sourceKeys = new Set([
    ...snapshot.groups.map((group) => `group:${group.id}`),
    ...getLeafTasks(snapshot)
      .filter((task) => task.isMilestone === true)
      .map((task) => `milestone:${task.id}`),
  ]);

  effectiveLineConfig.forEach((line) => {
    if (!normalizeText(line.title)) {
      errors.push(`Строка weekly config ${line.id} не имеет заголовка.`);
    }
    if (!line.sourceId) {
      errors.push(`Строка «${line.title || line.id}» не привязана к источнику.`);
      return;
    }
    if (!sourceKeys.has(`${line.sourceType}:${line.sourceId}`)) {
      errors.push(`Строка «${line.title || line.id}» ссылается на отсутствующий источник.`);
    }
  });

  return errors;
};

export const buildWeeklyComputedSnapshot = (params: {
  snapshot: ProjectSnapshot;
  period: ReportingPeriod;
  profile: WeeklyReportProfile;
  lineConfig: WeeklyReportLineConfig[];
  asOfDate?: Date;
}): WeeklyReportComputedSnapshot => {
  const { snapshot, period, profile, lineConfig } = params;
  const effectiveLineConfig = resolveWeeklyLineConfig(snapshot, lineConfig);
  const reportTasks = getReportTasks(snapshot, effectiveLineConfig);
  const deadlineDate = profile.deadlineDate || inferProjectDeadlineDate(snapshot);
  const workNormByTaskTypeId = new Map(snapshot.workNorms.map((norm) => [norm.taskTypeId, norm]));
  const kickoffDate = profile.kickoffDate || snapshot.projectStartDate;
  const groupRollups = buildGroupRollups(snapshot, workNormByTaskTypeId);
  const milestoneRollups = buildMilestoneRollups(snapshot, workNormByTaskTypeId);
  const lineSnapshots = resolveLineSnapshots(effectiveLineConfig, groupRollups, milestoneRollups);
  const actualLedger = buildWeeklyActualLedgerContext(snapshot, period, reportTasks);
  const lineFacts = buildWeeklyLineFacts({
    snapshot,
    period,
    lineConfig: effectiveLineConfig,
    workNormByTaskTypeId,
    actualLedger,
  });
  const weeklyHours = getWeeklyHours(snapshot, period, reportTasks, actualLedger);
  const projectStartDate = snapshot.projectStartDate || kickoffDate;

  return {
    projectName: snapshot.projectName,
    periodId: period.id,
    periodLabel: period.label,
    rangeStartDate: new Date(period.startDate),
    rangeEndDate: new Date(period.endDate),
    kickoffDate,
    finishLabel: profile.finishLabel,
    deadlineDate,
    overallProgressLabel: profile.overallProgressLabel,
    overallProgressPercent: buildProjectProgressRollup(snapshot).progressPercent,
    elapsedToDeadlinePercent: getElapsedToDeadlinePercent(
      projectStartDate,
      deadlineDate,
      params.asOfDate || new Date(period.endDate)
    ),
    weeklyPlannedHours: weeklyHours.plannedHours,
    weeklyActualHours: weeklyHours.actualHours,
    totalActualHours: actualLedger.evidence.projectTotal.actualSeconds / 3600,
    projectManagerName: normalizeText(profile.projectManagerName) || resolveDefaultWeeklyProjectManager(snapshot),
    idealConceptLabel: profile.idealConceptLabel || "ИК",
    idealConceptUrl: profile.idealConceptUrl,
    projectLinkLabel: profile.projectLinkLabel || "Проект",
    projectLinkUrl: profile.projectLinkUrl,
    groupRollups,
    milestoneRollups,
    lineSnapshots,
    lineFacts,
    actualLedger: actualLedger.evidence,
  };
};

const buildBulletList = (items: string[], marker = "🔥") =>
  items.map((item) => (item === MANUAL_WEEKLY_PLACEHOLDER ? item : `${marker}${item}`)).join("\n");

const buildGoalList = (items: string[]) =>
  items.map((item) => (item === MANUAL_WEEKLY_PLACEHOLDER ? item : `🎯${item}`)).join("\n");

const buildConclusionList = (items: string[]) =>
  items
    .filter(Boolean)
    .map((item, index) => `${index + 1}. ${item}`)
    .join("\n");

type WeeklyReportLineInsight = {
  line: WeeklyReportLineSnapshot;
  fact: WeeklyReportLineFact | null;
  delta: number | null;
  stage: string | null;
  focus: string | null;
  score: number;
};

const buildWeeklyLineFocus = (line: WeeklyReportLineSnapshot, stage: string | null, fallbackIndex: number) => {
  const normalizedStage = normalizeText(stage || "");
  if (!normalizedStage) return null;
  return `${buildShortCourseTitle(line.title || line.sourceLabel, fallbackIndex + 1)} - ${normalizedStage}`;
};

export const buildWeeklyRecommendations = (params: {
  currentEntry: WeeklyReportHistoryEntry | WeeklyReportComputedSnapshot;
  previousEntry?: WeeklyReportHistoryEntry | null;
}): WeeklyReportNarrativeBlocks => {
  const currentSnapshot =
    "snapshot" in params.currentEntry ? params.currentEntry.snapshot : params.currentEntry;
  if (!currentSnapshot) {
    return createEmptyWeeklyNarrative();
  }
  const previousEntry = params.previousEntry || null;

  const lineFactByKey = new Map<string, WeeklyReportLineFact>();
  const lineFacts = Array.isArray(currentSnapshot.lineFacts) ? currentSnapshot.lineFacts : [];
  lineFacts.forEach((fact) => {
    lineFactByKey.set(`${fact.sourceType}:${fact.sourceId}`, fact);
  });

  const lineInsights: WeeklyReportLineInsight[] = currentSnapshot.lineSnapshots
    .map((line, index) => {
      const previousLine = getPreviousLineBySource(previousEntry, line);
      const delta = previousLine ? roundPercent(line.progressPercent - previousLine.progressPercent) : null;
      const fact = lineFactByKey.get(`${line.sourceType}:${line.sourceId}`) || null;
      const stage = fact?.stage || inferStageFromText(line.comment) || inferStageFromText(line.title);
      const score =
        (fact?.hasWeeklyPlan ? 4 : 0) +
        (fact?.hasWeeklyActual ? 2 : 0) +
        (delta !== null && delta > WEEKLY_PROGRESS_DELTA_THRESHOLD ? 1 : 0);
      return { line, fact, delta, stage, focus: buildWeeklyLineFocus(line, stage, index), score };
    });

  const completedThisCycle = lineInsights
    .filter((item) => item.line.status === "done" && (item.delta === null || item.delta > 0))
    .slice(0, 3)
    .map((item) => `${item.line.title} завершен${item.line.title.endsWith("а") ? "а" : ""}`);

  const strongPositive = lineInsights
    .filter((item) => item.delta !== null && item.delta > WEEKLY_PROGRESS_DELTA_THRESHOLD && item.line.status !== "done")
    .sort((left, right) => (right.delta ?? 0) - (left.delta ?? 0))
    .slice(0, 3)
    .map((item) => `${item.focus || item.line.title}: +${formatLinePercent(item.delta || 0)} п.п.`);

  const weeklyOverPlan =
    currentSnapshot.weeklyPlannedHours > 0.01 &&
    currentSnapshot.weeklyActualHours > currentSnapshot.weeklyPlannedHours + 0.01
      ? [
          `Факт недели выше плана на ${formatCompactHours(
            currentSnapshot.weeklyActualHours - currentSnapshot.weeklyPlannedHours
          )} ч.`,
        ]
      : [];

  const goodNewsItems = [...weeklyOverPlan, ...completedThisCycle, ...strongPositive];
  if (goodNewsItems.length === 0) {
    goodNewsItems.push(MANUAL_WEEKLY_PLACEHOLDER);
  }

  const expectedNoFactLines = lineInsights
    .filter(
      (item) =>
        item.fact?.hasWeeklyPlan === true &&
        item.fact.hasWeeklyActual === false &&
        (item.delta === null || item.delta <= WEEKLY_PROGRESS_DELTA_THRESHOLD) &&
        item.line.status !== "done"
    )
    .slice(0, 3)
    .map(
      (item) =>
        `Проблема: ${item.line.title} не имеет подтвержденного недельного факта при плане. Данные: план ${formatCompactHours(
          item.fact?.weeklyPlannedHours || 0
        )} ч, факт ${formatCompactHours(item.fact?.weeklyActualHours || 0)} ч. Решение: добавьте ручной комментарий по договоренности недели.`
    );

  const challengesItems = [...expectedNoFactLines];
  if (currentSnapshot.weeklyPlannedHours > 0.01 && currentSnapshot.weeklyActualHours + 0.01 < currentSnapshot.weeklyPlannedHours) {
    challengesItems.unshift(
      `Проблема: факт недели ниже плана. Данные: отставание ${formatCompactHours(
        currentSnapshot.weeklyPlannedHours - currentSnapshot.weeklyActualHours
      )} ч. Решение: добавьте вручную, какую договорённость или перераспределение приняли.`
    );
  }
  if (
    currentSnapshot.elapsedToDeadlinePercent !== null &&
    currentSnapshot.elapsedToDeadlinePercent > currentSnapshot.overallProgressPercent + 5
  ) {
    challengesItems.unshift(
      `Проблема: темп проекта отстаёт от времени до дедлайна. Данные: разрыв ${formatOverallPercent(
        currentSnapshot.elapsedToDeadlinePercent - currentSnapshot.overallProgressPercent
      )} п.п. Решение: добавьте вручную, какой фокус или ограничение сняли.`
    );
  }
  if (challengesItems.length === 0) {
    challengesItems.push(MANUAL_WEEKLY_PLACEHOLDER);
  }

  const goalsItems = lineInsights
    .filter((item) => item.line.status !== "done" && Boolean(item.focus))
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      return (left.focus || left.line.title).localeCompare(right.focus || right.line.title, "ru", { sensitivity: "base" });
    })
    .slice(0, 5)
    .map((item) => item.focus || "");

  if (goalsItems.length === 0) {
    goalsItems.push(MANUAL_WEEKLY_PLACEHOLDER);
  }

  const previousOverall = previousEntry?.snapshot?.overallProgressPercent ?? null;
  const overallDelta =
    previousOverall === null ? null : roundPercent(currentSnapshot.overallProgressPercent - previousOverall);
  const primaryFocus = goalsItems.find((item) => item !== MANUAL_WEEKLY_PLACEHOLDER) || MANUAL_WEEKLY_PLACEHOLDER;
  const conclusionsItems = [
    overallDelta === null
      ? `Текущий прогресс проекта ${formatOverallPercent(currentSnapshot.overallProgressPercent)}%.`
      : `Общий прогресс за неделю ${overallDelta >= 0 ? "+" : ""}${formatOverallPercent(overallDelta)} п.п. до ${formatOverallPercent(currentSnapshot.overallProgressPercent)}%.`,
    `За неделю отработано ${formatCompactHours(currentSnapshot.weeklyActualHours)} ч при плане ${formatCompactHours(currentSnapshot.weeklyPlannedHours)} ч.`,
    `Фокус следующей недели: ${primaryFocus}.`,
  ].filter(Boolean);

  return {
    goodNews: buildBulletList(goodNewsItems),
    challenges: buildBulletList(challengesItems, "🥲"),
    nextGoals: buildGoalList(goalsItems),
    conclusions: buildConclusionList(conclusionsItems),
  };
};

const getLineIcon = (line: WeeklyReportLineSnapshot) => (line.status === "done" ? "✅" : "▶️");

const normalizeNarrativeBlock = (text: string) => {
  const trimmed = text.trim();
  return trimmed;
};

const buildNarrativeSection = (heading: string, text: string, blankAfterHeading = false) => {
  const trimmed = normalizeNarrativeBlock(text);
  if (!trimmed) return [];
  return blankAfterHeading ? [heading, "", trimmed, ""] : [heading, trimmed, ""];
};

export const buildWeeklyMarkdown = (
  snapshot: WeeklyReportComputedSnapshot,
  narrative: WeeklyReportNarrativeBlocks
) => {
  const kickoffLine = `🛫**Старт:** **${formatFullDate(snapshot.kickoffDate)}**`;
  const finishLine = `🏁**Финиш:** ${escapeMarkdownPipe(snapshot.finishLabel)} **- ${formatShortYearDate(snapshot.deadlineDate)}**`;
  const projectManagerLine = `🏄‍♂️Проджект: ${escapeMarkdownPipe(snapshot.projectManagerName || "—")}`;
  const links = [
    snapshot.idealConceptUrl ? `🔅[${escapeMarkdownPipe(snapshot.idealConceptLabel || "ИК")}](${snapshot.idealConceptUrl})` : "",
    snapshot.projectLinkUrl ? `📋[${escapeMarkdownPipe(snapshot.projectLinkLabel || "Проект")}](${snapshot.projectLinkUrl})` : "",
  ].filter(Boolean);
  const milestoneLines = snapshot.lineSnapshots.map((line) => {
    return `${getLineIcon(line)}${escapeMarkdownPipe(line.title)} (${formatLinePercent(line.progressPercent)}%)`;
  });
  const actualLedgerLines = snapshot.actualLedger
    ? [
        `🧮Факт Restated: ${formatActualLedgerSeconds(snapshot.actualLedger.projectTotal.actualSeconds)} (ActualWorkLedger v1; cutover ${snapshot.actualLedger.cutoverDate})  `,
        `↔️As reported: ${formatCompactHours(snapshot.actualLedger.asReportedTotalHours)} ч  `,
        `Scope «строки отчёта»: задач ${snapshot.actualLedger.reportLines.includedTaskCount} включено / ${snapshot.actualLedger.reportLines.excludedTaskCount} исключено; фактов ${snapshot.actualLedger.reportLines.includedFactCount} включено / ${snapshot.actualLedger.reportLines.excludedFactCount} исключено.  `,
        `Scope «проект всего»: задач ${snapshot.actualLedger.projectTotal.includedTaskCount} включено / ${snapshot.actualLedger.projectTotal.excludedTaskCount} исключено; фактов ${snapshot.actualLedger.projectTotal.includedFactCount} включено / ${snapshot.actualLedger.projectTotal.excludedFactCount} исключено.  `,
      ]
    : [];

  return [
    `${formatFullDate(snapshot.rangeStartDate)} - ${formatFullDate(snapshot.rangeEndDate)}`,
    "",
    `**${escapeMarkdownPipe(snapshot.projectName)}**  `,
    `${kickoffLine}  `,
    `${finishLine}  `,
    `**${escapeMarkdownPipe(snapshot.overallProgressLabel)}: ${formatOverallPercent(snapshot.overallProgressPercent)}%**  `,
    `**${buildProgressBar(snapshot.overallProgressPercent, "🟩", "⬜️")}**  `,
    `**Прошло времени до дедлайна: ${snapshot.elapsedToDeadlinePercent === null ? "—" : formatOverallPercent(snapshot.elapsedToDeadlinePercent)}%**  `,
    `${buildProgressBar(snapshot.elapsedToDeadlinePercent || 0, "🟦", "⬜️")}  `,
    `⌛️**Время за неделю: ${formatCompactHours(snapshot.weeklyPlannedHours)} ч (план)**  `,
    `**⌛️Время за неделю: ${formatCompactHours(snapshot.weeklyActualHours)} ч (факт)**  `,
    `🗓️Время всего: ${formatCompactHours(snapshot.totalActualHours)} ч (факт)  `,
    ...actualLedgerLines,
    `${projectManagerLine}  `,
    ...links.map((line) => `${line}  `),
    "",
    COURSE_PROGRESS_HEADING,
    ...milestoneLines,
    "",
    ...buildNarrativeSection("Хорошие новости:", narrative.goodNews),
    ...buildNarrativeSection("С чем справляемся:", narrative.challenges),
    ...buildNarrativeSection("Ключевые цели на будущую неделю:", narrative.nextGoals),
    ...buildNarrativeSection("Выводы:", narrative.conclusions, true),
  ].join("\n").trim();
};

const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/g;
const MARKDOWN_ESCAPE_PATTERN = /\\([\\`*_[\]{}()#+\-.!|>])/g;
const PROGRESS_BAR_ONLY_PATTERN = /^[\s\uFE0F\u{1F7E6}\u{1F7E9}\u2B1C]+$/u;
const LEADING_DECORATION_PATTERN =
  /^(?:[\u{1F300}-\u{1FAFF}\u2300-\u27BF]\uFE0F?(?:\u200D[\u{1F300}-\u{1FAFF}\u2300-\u27BF]\uFE0F?)*\s*)+/u;

const cleanWeeklyTextLine = (line: string) => {
  const withoutMarkdown = line
    .replace(/^#{1,6}\s*/, "")
    .replace(/\*\*/g, "")
    .replace(MARKDOWN_LINK_PATTERN, (_match, label: string, url: string) => `${label}: ${url}`)
    .replace(MARKDOWN_ESCAPE_PATTERN, "$1")
    .trimEnd();

  if (PROGRESS_BAR_ONLY_PATTERN.test(withoutMarkdown.trim())) {
    return "";
  }

  return withoutMarkdown.replace(LEADING_DECORATION_PATTERN, "").trimEnd();
};

export const buildWeeklyCleanText = (markdown: string) => {
  const lines: string[] = [];
  let previousWasBlank = true;

  markdown.split(/\r?\n/).forEach((line) => {
    const cleaned = cleanWeeklyTextLine(line).trim();
    if (!cleaned) {
      if (!previousWasBlank) {
        lines.push("");
      }
      previousWasBlank = true;
      return;
    }

    lines.push(cleaned);
    previousWasBlank = false;
  });

  return lines.join("\n").trim();
};

export const buildWeeklyArchiveMarkdown = (entries: WeeklyReportHistoryEntry[]) =>
  entries
    .slice()
    .sort((left, right) => right.rangeStartDate.getTime() - left.rangeStartDate.getTime())
    .map((entry) => entry.markdown.trim())
    .filter(Boolean)
    .join("\n\n");

export const upsertWeeklyReportHistoryEntry = (
  current: WeeklyReportHistoryEntry[],
  nextEntry: WeeklyReportHistoryEntry
) => {
  const filtered = current.filter((entry) => !(entry.periodId === nextEntry.periodId && entry.source === nextEntry.source));
  return [...filtered, nextEntry].sort((left, right) => right.rangeStartDate.getTime() - left.rangeStartDate.getTime());
};

export const buildGeneratedWeeklyReportEntry = (params: {
  snapshot: ProjectSnapshot;
  period: ReportingPeriod;
  profile: WeeklyReportProfile;
  lineConfig: WeeklyReportLineConfig[];
  history: WeeklyReportHistoryEntry[];
  existingEntry?: WeeklyReportHistoryEntry | null;
  generatedAt?: Date;
}): WeeklyReportHistoryEntry => {
  const now = params.generatedAt || new Date();
  const currentSnapshot = buildWeeklyComputedSnapshot({
    snapshot: params.snapshot,
    period: params.period,
    profile: params.profile,
    lineConfig: params.lineConfig,
  });
  const previousEntry = getPreviousEntryForPeriod(params.history, params.period);
  const recommendations = buildWeeklyRecommendations({
    currentEntry: currentSnapshot,
    previousEntry,
  });
  const existingNarrative = params.existingEntry?.source === "generated" ? params.existingEntry.narrative : null;
  const narrative = existingNarrative || recommendations;

  return {
    id: params.existingEntry?.id || `weekly-${params.period.id}`,
    periodId: params.period.id,
    periodLabel: params.period.label,
    rangeStartDate: new Date(params.period.startDate),
    rangeEndDate: new Date(params.period.endDate),
    source: "generated",
    generatedAt: params.existingEntry?.generatedAt || now,
    updatedAt: now,
    snapshot: currentSnapshot,
    recommendations,
    narrative,
    markdown: buildWeeklyMarkdown(currentSnapshot, narrative),
  };
};
