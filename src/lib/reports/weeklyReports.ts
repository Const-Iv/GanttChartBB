import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { createDefaultWeeklyProfile } from "@/lib/initialState";
import { formatDateKey, getTaskWorkingDates, parseDateKey } from "@/lib/schedule/dates";
import type {
  ProjectSnapshot,
  ReportingPeriod,
  Task,
  TaskAssignment,
  WeeklyReportComputedSnapshot,
  WeeklyReportHistoryEntry,
  WeeklyReportLineConfig,
  WeeklyReportLineSnapshot,
  WeeklyReportNarrativeBlocks,
  WeeklyReportProfile,
  WeeklyReportRollupStatus,
  WeeklyReportSourceRollup,
  WeeklyReportSourceType,
} from "@/lib/types";

const LEGACY_PERIOD_HEADING = /^#####\s+(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})$/m;
const BLOCK_HEADINGS = [
  "Хорошие новости:",
  "С чем справляемся:",
  "Ключевые цели на будущую неделю:",
  "Выводы:",
];

const PROGRESS_DONE_THRESHOLD = 99.95;

export const DEFAULT_WEEKLY_PROFILE_ID = "default";

export const createEmptyWeeklyNarrative = (): WeeklyReportNarrativeBlocks => ({
  goodNews: "",
  challenges: "",
  nextGoals: "",
  conclusions: "",
});

const roundPercent = (value: number) => Math.round(value * 100) / 100;
const roundHours = (value: number) => Math.round(value * 10) / 10;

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

const formatCompactHours = (value: number) => {
  const rounded = roundHours(value);
  if (Math.abs(rounded - Math.round(rounded)) < 0.001) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(1);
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

const collectTaskSegmentDailyMap = (task: Task) => {
  const map: Record<string, number> = {};
  if (!Array.isArray(task.segments) || task.segments.length === 0) return map;
  task.segments.forEach((segment) => {
    if (typeof segment.loadHours !== "number" || !Number.isFinite(segment.loadHours) || segment.loadHours <= 0) {
      return;
    }
    const dates = getTaskWorkingDates({
      ...task,
      startDate: new Date(segment.startDate),
      duration: Math.max(1, Math.floor(segment.duration || 1)),
    });
    if (dates.length === 0) return;
    const segmentLoadHours = segment.loadHours;
    if (typeof segmentLoadHours !== "number" || !Number.isFinite(segmentLoadHours) || segmentLoadHours <= 0) {
      return;
    }
    const hoursPerDay = segmentLoadHours / dates.length;
    dates.forEach((date, index) => {
      const key = formatDateKey(date);
      const value =
        index === dates.length - 1
          ? segmentLoadHours - hoursPerDay * (dates.length - 1)
          : hoursPerDay;
      map[key] = roundHours((map[key] || 0) + Math.max(0, value));
    });
  });
  return map;
};

const collectTaskPlannedDailyMap = (task: Task) => {
  const explicit = task.plannedDailyHours && typeof task.plannedDailyHours === "object" ? task.plannedDailyHours : null;
  if (explicit) {
    const normalized: Record<string, number> = {};
    Object.entries(explicit).forEach(([dateKey, hours]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
      normalized[dateKey] = roundHours(hours);
    });
    if (Object.keys(normalized).length > 0) return normalized;
  }

  const fromSegments = collectTaskSegmentDailyMap(task);
  if (Object.keys(fromSegments).length > 0) return fromSegments;

  const taskWork = typeof task.work === "number" && Number.isFinite(task.work) && task.work > 0 ? task.work : 0;
  if (taskWork <= 0) return {};
  const dates = getTaskWorkingDates(task);
  if (dates.length === 0) return {};
  const hoursPerDay = taskWork / dates.length;
  const normalized: Record<string, number> = {};
  dates.forEach((date, index) => {
    const key = formatDateKey(date);
    const value =
      index === dates.length - 1
        ? taskWork - hoursPerDay * (dates.length - 1)
        : hoursPerDay;
    normalized[key] = roundHours(Math.max(0, value));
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

const getTaskWeight = (task: Task) => {
  if (typeof task.work === "number" && Number.isFinite(task.work) && task.work > 0) return task.work;
  const plannedHours = Object.values(collectTaskPlannedDailyMap(task)).reduce((sum, hours) => sum + hours, 0);
  if (plannedHours > 0) return plannedHours;
  if (typeof task.workUnits === "number" && Number.isFinite(task.workUnits) && task.workUnits > 0) return task.workUnits;
  return Math.max(1, Math.floor(task.duration || 1));
};

const getLeafTasks = (snapshot: ProjectSnapshot) => snapshot.tasksData.filter((task) => !task.isParent);

const getTaskProgress = (task: Task) => {
  const progress = typeof task.progress === "number" && Number.isFinite(task.progress) ? task.progress : 0;
  return Math.max(0, Math.min(100, progress));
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
  tasks: Task[]
): WeeklyReportSourceRollup => {
  const leafTasks = tasks.filter((task) => !task.isParent);
  const totalWeight = leafTasks.reduce((sum, task) => sum + getTaskWeight(task), 0);
  const weightedProgress = leafTasks.reduce((sum, task) => sum + getTaskWeight(task) * getTaskProgress(task), 0);
  const progressPercent = totalWeight > 0 ? weightedProgress / totalWeight : 0;
  const completedTaskCount = leafTasks.filter((task) => getTaskProgress(task) >= PROGRESS_DONE_THRESHOLD).length;
  const totalTaskCount = leafTasks.length;

  return {
    sourceType,
    sourceId,
    sourceLabel,
    progressPercent: roundPercent(progressPercent),
    completedTaskCount,
    totalTaskCount,
    status: getRollupStatus(progressPercent, completedTaskCount, totalTaskCount),
    comment: buildRollupComment(leafTasks, progressPercent),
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
    .split(/\n(?=#####\s+\d{2}\.\d{2}\.\d{4}\s*-\s*\d{2}\.\d{2}\.\d{4})/g)
    .map((section) => section.trim())
    .filter(Boolean);

  const entries: Array<WeeklyReportHistoryEntry | null> = sections.map((section, index) => {
      const headingMatch = section.match(LEGACY_PERIOD_HEADING);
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
      const weeklyPlanMatch = section.match(/Время за неделю:\s*([\d.,]+)\s*ч\s*\(план\)/u);
      const weeklyFactMatch = section.match(/Время за неделю:\s*([\d.,]+)\s*ч\s*\(факт\)/gu);
      const totalActualMatch = section.match(/🗓️Время всего:\s*([\d.,]+)\s*ч\s*\(факт\)/u);
      const managerMatch = section.match(/🏄‍♂️Проджект:\s*([^\n]+)/u);
      const milestonesBlock = parseHeadingBlock(section, "Вехи:");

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
        weeklyPlannedHours: weeklyPlanMatch ? roundHours(parseMetricNumber(weeklyPlanMatch[1])) : 0,
        weeklyActualHours:
          weeklyFactMatch && weeklyFactMatch.length > 0
            ? roundHours(parseMetricNumber(weeklyFactMatch[weeklyFactMatch.length - 1] || "0"))
            : 0,
        totalActualHours: totalActualMatch ? roundHours(parseMetricNumber(totalActualMatch[1])) : 0,
        projectManagerName: managerMatch ? normalizeText(managerMatch[1]) : "",
        idealConceptLabel: "ИК",
        idealConceptUrl: extractLatestLink(section, "ИК"),
        projectLinkLabel: "Проект",
        projectLinkUrl: extractLatestLink(section, "Проект"),
        groupRollups: [],
        milestoneRollups: [],
        lineSnapshots,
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

const buildGroupRollups = (snapshot: ProjectSnapshot) =>
  snapshot.groups
    .map((group) =>
      buildRollupFromTasks(
        "group",
        group.id,
        group.name,
        getLeafTasks(snapshot).filter((task) => task.groupId === group.id)
      )
    )
    .sort((left, right) => left.sourceLabel.localeCompare(right.sourceLabel, "ru", { sensitivity: "base" }));

const buildMilestoneRollups = (snapshot: ProjectSnapshot) =>
  getLeafTasks(snapshot)
    .filter((task) => task.isMilestone === true)
    .map((task) => buildRollupFromTasks("milestone", task.id, task.name, [task]))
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

const getAllActualHours = (snapshot: ProjectSnapshot) => {
  const taskById = new Map(snapshot.tasksData.map((task) => [task.id, task]));
  return roundHours(
    snapshot.assignments.reduce((sum, assignment) => {
      const actualDaily = collectAssignmentActualDailyMap(assignment, taskById.get(assignment.taskId) || null);
      return (
        sum +
        Object.values(actualDaily).reduce((dailySum, hours) => dailySum + (Number.isFinite(hours) ? hours : 0), 0)
      );
    }, 0)
  );
};

const getWeeklyHours = (snapshot: ProjectSnapshot, period: ReportingPeriod) => {
  const taskById = new Map(snapshot.tasksData.map((task) => [task.id, task]));
  const plannedHours = roundHours(
    getLeafTasks(snapshot).reduce((sum, task) => {
      const daily = collectTaskPlannedDailyMap(task);
      return (
        sum +
        Object.entries(daily).reduce((dailySum, [dateKey, hours]) => {
          const date = parseDateKey(dateKey);
          return dailySum + (isDateInRange(date, new Date(period.startDate), new Date(period.endDate)) ? hours : 0);
        }, 0)
      );
    }, 0)
  );
  const actualHours = roundHours(
    snapshot.assignments.reduce((sum, assignment) => {
      const daily = collectAssignmentActualDailyMap(assignment, taskById.get(assignment.taskId) || null);
      return (
        sum +
        Object.entries(daily).reduce((dailySum, [dateKey, hours]) => {
          const date = parseDateKey(dateKey);
          return dailySum + (isDateInRange(date, new Date(period.startDate), new Date(period.endDate)) ? hours : 0);
        }, 0)
      );
    }, 0)
  );
  return { plannedHours, actualHours };
};

const getOverallProgressPercent = (snapshot: ProjectSnapshot) => {
  const leafTasks = getLeafTasks(snapshot);
  const totalWeight = leafTasks.reduce((sum, task) => sum + getTaskWeight(task), 0);
  if (totalWeight <= 0) return 0;
  return roundPercent(
    leafTasks.reduce((sum, task) => sum + getTaskWeight(task) * getTaskProgress(task), 0) / totalWeight
  );
};

const getElapsedToDeadlinePercent = (
  kickoffDate: Date | null,
  deadlineDate: Date | null,
  reportEndDate: Date
) => {
  if (!kickoffDate || !deadlineDate) return null;
  const start = normalizeToLocalMidnight(kickoffDate).getTime();
  const end = normalizeToLocalMidnight(deadlineDate).getTime();
  const current = normalizeToLocalMidnight(reportEndDate).getTime();
  if (end <= start) return null;
  return roundPercent(((Math.min(current, end) - start) / (end - start)) * 100);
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
  if (!profile.deadlineDate) {
    errors.push("В weekly profile не задан дедлайн.");
  }
  if (lineConfig.length === 0) {
    errors.push("Не настроен список строк блока «Вехи».");
  }

  const sourceKeys = new Set([
    ...snapshot.groups.map((group) => `group:${group.id}`),
    ...getLeafTasks(snapshot)
      .filter((task) => task.isMilestone === true)
      .map((task) => `milestone:${task.id}`),
  ]);

  lineConfig.forEach((line) => {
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
}): WeeklyReportComputedSnapshot => {
  const { snapshot, period, profile, lineConfig } = params;
  const kickoffDate = profile.kickoffDate || snapshot.projectStartDate;
  const groupRollups = buildGroupRollups(snapshot);
  const milestoneRollups = buildMilestoneRollups(snapshot);
  const lineSnapshots = resolveLineSnapshots(lineConfig, groupRollups, milestoneRollups);
  const weeklyHours = getWeeklyHours(snapshot, period);

  return {
    projectName: snapshot.projectName,
    periodId: period.id,
    periodLabel: period.label,
    rangeStartDate: new Date(period.startDate),
    rangeEndDate: new Date(period.endDate),
    kickoffDate,
    finishLabel: profile.finishLabel,
    deadlineDate: profile.deadlineDate,
    overallProgressLabel: profile.overallProgressLabel,
    overallProgressPercent: getOverallProgressPercent(snapshot),
    elapsedToDeadlinePercent: getElapsedToDeadlinePercent(kickoffDate, profile.deadlineDate, new Date(period.endDate)),
    weeklyPlannedHours: weeklyHours.plannedHours,
    weeklyActualHours: weeklyHours.actualHours,
    totalActualHours: getAllActualHours(snapshot),
    projectManagerName: profile.projectManagerName,
    idealConceptLabel: profile.idealConceptLabel || "ИК",
    idealConceptUrl: profile.idealConceptUrl,
    projectLinkLabel: profile.projectLinkLabel || "Проект",
    projectLinkUrl: profile.projectLinkUrl,
    groupRollups,
    milestoneRollups,
    lineSnapshots,
  };
};

const buildBulletList = (items: string[]) => items.map((item) => `🔥${item}`).join("\n");

const buildGoalList = (items: string[]) => items.map((item) => `🎯${item}`).join("\n");

const buildConclusionList = (items: string[]) =>
  items
    .filter(Boolean)
    .map((item, index) => `${index + 1}. ${item}`)
    .join("\n");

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

  const lineInsights = currentSnapshot.lineSnapshots
    .map((line) => {
      const previousLine = getPreviousLineBySource(previousEntry, line);
      const delta = previousLine ? roundPercent(line.progressPercent - previousLine.progressPercent) : null;
      return { line, delta };
    })
    .sort((left, right) => (right.delta ?? Number.NEGATIVE_INFINITY) - (left.delta ?? Number.NEGATIVE_INFINITY));

  const completedThisCycle = lineInsights
    .filter((item) => item.line.status === "done" && (item.delta === null || item.delta > 0))
    .slice(0, 3)
    .map((item) => `${item.line.title} завершен${item.line.title.endsWith("а") ? "а" : ""}`);

  const strongPositive = lineInsights
    .filter((item) => item.delta !== null && item.delta > 0.01 && item.line.status !== "done")
    .slice(0, 3)
    .map((item) => `${item.line.title} +${formatLinePercent(item.delta || 0)} п.п. (${item.line.comment})`);

  const goodNewsItems = [...completedThisCycle, ...strongPositive];
  if (goodNewsItems.length === 0) {
    goodNewsItems.push(`Факт недели ${formatCompactHours(currentSnapshot.weeklyActualHours)} ч, сбор данных по проекту актуален.`);
  }

  const laggingLines = lineInsights
    .filter((item) => (item.delta === null || item.delta <= 0.01) && item.line.status !== "done")
    .slice(0, 3)
    .map((item) => `${item.line.title} без заметного движения (${item.line.comment})`);

  const challengesItems = [...laggingLines];
  if (currentSnapshot.weeklyActualHours + 0.01 < currentSnapshot.weeklyPlannedHours) {
    challengesItems.unshift(
      `Факт недели ниже плана на ${formatCompactHours(currentSnapshot.weeklyPlannedHours - currentSnapshot.weeklyActualHours)} ч.`
    );
  }
  if (
    currentSnapshot.elapsedToDeadlinePercent !== null &&
    currentSnapshot.elapsedToDeadlinePercent > currentSnapshot.overallProgressPercent + 5
  ) {
    challengesItems.unshift(
      `Темп проекта отстаёт от времени до дедлайна на ${formatOverallPercent(
        currentSnapshot.elapsedToDeadlinePercent - currentSnapshot.overallProgressPercent
      )} п.п.`
    );
  }
  if (challengesItems.length === 0) {
    challengesItems.push("Системных блокеров по данным проекта не выявлено.");
  }

  const goalsItems = lineInsights
    .filter((item) => item.line.status !== "done")
    .sort((left, right) => right.line.progressPercent - left.line.progressPercent)
    .slice(0, 5)
    .map((item) => `${item.line.title} — довести следующий шаг (${item.line.comment})`);

  if (goalsItems.length === 0) {
    goalsItems.push("Проверить и зафиксировать новые приоритеты следующего периода.");
  }

  const previousOverall = previousEntry?.snapshot?.overallProgressPercent ?? null;
  const overallDelta =
    previousOverall === null ? null : roundPercent(currentSnapshot.overallProgressPercent - previousOverall);
  const conclusionsItems = [
    overallDelta === null
      ? `Текущий прогресс проекта ${formatOverallPercent(currentSnapshot.overallProgressPercent)}%.`
      : `Общий прогресс за неделю ${overallDelta >= 0 ? "+" : ""}${formatOverallPercent(overallDelta)} п.п. до ${formatOverallPercent(currentSnapshot.overallProgressPercent)}%.`,
    `За неделю отработано ${formatCompactHours(currentSnapshot.weeklyActualHours)} ч при плане ${formatCompactHours(currentSnapshot.weeklyPlannedHours)} ч.`,
    goalsItems.length > 0 ? `Фокус следующей недели: ${goalsItems[0].replace(/^🎯/, "")}.` : "",
  ].filter(Boolean);

  return {
    goodNews: buildBulletList(goodNewsItems),
    challenges: buildBulletList(challengesItems),
    nextGoals: buildGoalList(goalsItems),
    conclusions: buildConclusionList(conclusionsItems),
  };
};

const getLineIcon = (line: WeeklyReportLineSnapshot) => (line.status === "done" ? "✅" : "▶️");

const renderNarrativeBlock = (text: string) => {
  const trimmed = text.trim();
  return trimmed || "—";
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
    const comment = line.comment ? ` (${escapeMarkdownPipe(line.comment)})` : "";
    return `${getLineIcon(line)}${escapeMarkdownPipe(line.title)}${comment} (${formatLinePercent(line.progressPercent)}%)`;
  });

  return [
    `##### ${formatFullDate(snapshot.rangeStartDate)} - ${formatFullDate(snapshot.rangeEndDate)}`,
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
    `${projectManagerLine}  `,
    ...links.map((line) => `${line}  `),
    "",
    "Вехи:",
    ...milestoneLines,
    "",
    "Хорошие новости:",
    renderNarrativeBlock(narrative.goodNews),
    "",
    "С чем справляемся:",
    renderNarrativeBlock(narrative.challenges),
    "",
    "Ключевые цели на будущую неделю:",
    renderNarrativeBlock(narrative.nextGoals),
    "",
    "Выводы:",
    "",
    renderNarrativeBlock(narrative.conclusions),
  ].join("\n").trim();
};

export const buildWeeklyArchiveMarkdown = (entries: WeeklyReportHistoryEntry[]) =>
  entries
    .slice()
    .sort((left, right) => right.rangeStartDate.getTime() - left.rangeStartDate.getTime())
    .map((entry) => entry.markdown.trim())
    .filter(Boolean)
    .join("\n\n");

export const buildGeneratedWeeklyReportEntry = (params: {
  snapshot: ProjectSnapshot;
  period: ReportingPeriod;
  profile: WeeklyReportProfile;
  lineConfig: WeeklyReportLineConfig[];
  history: WeeklyReportHistoryEntry[];
  existingEntry?: WeeklyReportHistoryEntry | null;
  generatedAt?: Date;
}): WeeklyReportHistoryEntry => {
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
  const now = params.generatedAt || new Date();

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
