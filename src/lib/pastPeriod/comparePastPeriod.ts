import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";
import { findEffectiveEntry, normalizeToLocalMidnight } from "@/lib/dateUtils";
import { resolveReportingDateInfo } from "@/lib/reportingCalendar";

type AnalysisCycleKind = "plan" | "fact";

export type AnalysisRoleHoursRow = {
  roleLabel: string;
  hours: number | null;
  percent: number | null;
};

export type AnalysisWorkRow = {
  label: string;
  hours: number | null;
  cost: number | null;
  costPercent: number | null;
};

export type AnalysisCycle = {
  cycleNumber: number;
  kind: AnalysisCycleKind;
  dateRangeText: string | null;
  calculatedAtText: string | null;
  totals: {
    progressStartPercent: number | null;
    progressEndPercent: number | null;
    progressDeltaPercent: number | null;
    totalHours: number | null;
    totalCost: number | null;
    averageRate: number | null;
    costPer1Percent: number | null;
    hoursPer1Percent: number | null;
  };
  roles: AnalysisRoleHoursRow[];
  works: AnalysisWorkRow[];
  notes: {
    hasPlaceholders: boolean;
  };
};

export type PastPeriodCycleActuals = {
  cycleNumber: number;
  period: ReportingPeriod;
  totalHours: number;
  totalCost: number;
  averageRate: number;
  hoursByRoleBucket: Record<string, number>;
  costByRoleBucket: Record<string, number>;
  hoursByGroup: Record<string, number>;
  costByGroup: Record<string, number>;
};

export type PastPeriodCompareRow = {
  cycleNumber: number;
  periodLabel: string;
  analysisFact?: AnalysisCycle;
  analysisPlan?: AnalysisCycle;
  actual: PastPeriodCycleActuals;
  comparable: {
    totals: boolean;
    roles: boolean;
    works: boolean;
    efficiency: boolean;
  };
  deltas: {
    factHours?: number;
    factCost?: number;
    factAverageRate?: number;
    factCostPer1Percent?: number;
    factHoursPer1Percent?: number;
  };
  cannotCompareReasons: string[];
};

export type PastPeriodCompareReport = {
  loaded: boolean;
  error: string | null;
  rows: PastPeriodCompareRow[];
};

export type AnalysisPlanDailyMap = {
  hoursByDateKey: Record<string, number>;
  costByDateKey: Record<string, number>;
  totals: { hours: number; cost: number };
  hasAnyPlan: boolean;
  note: string;
};

const normalizeText = (value: string) => value.trim().replace(/\s+/g, " ");
const normalizeKey = (value: string) => normalizeText(value).toLowerCase();

const parsePercent = (raw: string): number | null => {
  const cleaned = raw.replace(/%/g, "").trim();
  if (!cleaned || cleaned.includes("__")) return null;
  const normalized = cleaned.replace(/\s/g, "").replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
};

const parseMoneyUsd = (raw: string): number | null => {
  const cleaned = raw.trim();
  if (!cleaned || cleaned.includes("__")) return null;
  const withoutCurrency = cleaned.replace(/\$/g, "").replace(/\s/g, "");
  if (!withoutCurrency) return null;
  let normalized = withoutCurrency;
  if (normalized.includes(",") && normalized.includes(".")) {
    // thousands separators with decimals
    normalized = normalized.replace(/,/g, "");
  } else if (normalized.includes(",") && !normalized.includes(".")) {
    // comma as decimal separator
    normalized = normalized.replace(",", ".");
  }
  normalized = normalized.replace(/[^\d.-]/g, "");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
};

const parseHoursText = (raw: string): number | null => {
  const value = raw.trim();
  if (!value || value.includes("__")) return null;
  const match = value.match(/(\d+)\s*ч\s*(\d+)\s*мин/i);
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h + m / 60;
  }
  return null;
};

const parseHmsToHours = (raw: string): number | null => {
  const value = raw.trim();
  if (!value || value.includes("__")) return null;
  const match = value.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] || 0);
  if (![h, m, s].every(Number.isFinite)) return null;
  return h + m / 60 + s / 3600;
};

const extractFirstMatch = (text: string, re: RegExp): string | null => {
  const match = text.match(re);
  return match ? match[1] ?? match[0] : null;
};

const parseAnalysisCycles = (markdown: string): AnalysisCycle[] => {
  const lines = markdown.split(/\r?\n/);
  const sections: Array<{ header: string; start: number; end: number }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.startsWith("#")) continue;
    const header = line.replace(/^#+\s*/, "").trim();
    const headerKey = normalizeKey(header);
    // В JS `\b` работает по ASCII-словам и не подходит для кириллицы.
    // Поэтому используем простую проверку на подстроку + паттерн номера цикла.
    const isCycleHeader =
      headerKey.includes("цикл") && /(^|\s)(план|факт)?\s*\d+\s*цикл/.test(headerKey);
    if (!isCycleHeader) continue;
    sections.push({ header, start: i, end: lines.length - 1 });
  }
  for (let i = 0; i < sections.length; i += 1) {
    sections[i].end = (sections[i + 1]?.start ?? lines.length) - 1;
  }

  const cycles: AnalysisCycle[] = [];
  sections.forEach(section => {
    const headerKey = normalizeKey(section.header);
    const numberMatch = headerKey.match(/(\d+)\s*цикл/);
    const cycleNumber = numberMatch ? Number(numberMatch[1]) : NaN;
    if (!Number.isFinite(cycleNumber)) return;
    const kind: AnalysisCycleKind = headerKey.includes("план") ? "plan" : "fact";
    const block = lines.slice(section.start, section.end + 1).join("\n");

    const dateRangeText = extractFirstMatch(block, /\*\*(\d{1,2}\.\d{1,2}-\d{1,2}\.\d{1,2})\*\*/);
    const calculatedAtText = extractFirstMatch(block, /Дата расчета\s+([0-9]{1,2}\.[0-9]{1,2})/i);

    // В документе часто используется экранированный дефис "\\-" (literal backslash before "-")
    // В RegExp literal это: /\\\\?-/  (optional backslash, then "-")
    // Разделитель в документе может быть: "\\-" (literal backslash-hyphen) или разные тире.
    const progressStartRaw = extractFirstMatch(
      block,
      /Стартовая точка[\s\S]*?(?:\\-|[-–—])\s*([0-9.,]+%)/i
    );
    const progressEndRaw = extractFirstMatch(
      block,
      /Финальная точка[\s\S]*?(?:\\-|[-–—])\s*([0-9.,]+%)/i
    );
    const progressStartPercent = progressStartRaw ? parsePercent(progressStartRaw) : null;
    const progressEndPercent = progressEndRaw ? parsePercent(progressEndRaw) : null;
    const progressDeltaPercent =
      progressStartPercent !== null && progressEndPercent !== null ? progressEndPercent - progressStartPercent : null;

    const totalHoursRaw = extractFirstMatch(block, /Общее затраченное время за цикл\s*(?:\\-|[-–—])\s*([^\n]+)/i);
    const totalCostRaw = extractFirstMatch(block, /Общий затраченный бюджет за цикл\s*(?:\\-|[-–—])\s*([^\n]+)/i);
    const averageRateRaw = extractFirstMatch(block, /Средняя ставка за цикл\s*(?:\\-|[-–—])\s*([^\n]+)/i);

    const totalHours = totalHoursRaw ? parseHoursText(totalHoursRaw) : null;
    const totalCost = totalCostRaw ? parseMoneyUsd(totalCostRaw) : null;
    const averageRate =
      averageRateRaw ? parseMoneyUsd(averageRateRaw) : totalHours && totalCost ? totalCost / totalHours : null;

    const costPer1PercentRaw = extractFirstMatch(block, /Средняя стоимость 1%\s*за цикл\s*(?:\\-|[-–—])\s*([^\n]+)/i);
    const costPer1Percent = costPer1PercentRaw ? parseMoneyUsd(costPer1PercentRaw) : null;
    const hoursPer1PercentRaw = extractFirstMatch(
      block,
      /Средняя стоимость 1%\s*за цикл\s*(?:\\-|[-–—])\s*\$[^\n]*?\s+и\s+([^\n]+)/i
    );
    const hoursPer1Percent = hoursPer1PercentRaw ? parseHoursText(hoursPer1PercentRaw) : null;

    const roles: AnalysisRoleHoursRow[] = [];
    {
      const roleTableStart = block.indexOf("# **Затраченное время по ролям:**");
      if (roleTableStart >= 0) {
        const roleBlock = block.slice(roleTableStart);
        roleBlock.split(/\r?\n/).forEach(line => {
          if (!line.trim().startsWith("|")) return;
          const cells = line
            .split("|")
            .map(cell => cell.trim())
            .filter(Boolean);
          if (cells.length < 3) return;
          if (cells[0].startsWith(":") || cells[0].toLowerCase().includes("эксперты") === false && cells[0].includes("Эксперты") === false) {
            // allow all roles rows; skip header alignment rows
          }
          const roleLabel = cells[0];
          const hours = parseHoursText(cells[1]);
          const percent = parsePercent(cells[2]);
          // skip header row
          if (normalizeKey(roleLabel).includes("эксперты") || normalizeKey(roleLabel).includes("методист") || normalizeKey(roleLabel).includes("дизайнер") || normalizeKey(roleLabel).includes("монтаж") || normalizeKey(roleLabel).includes("проджект") || normalizeKey(roleLabel).includes("маркет")) {
            roles.push({ roleLabel, hours, percent });
          }
        });
      }
    }

    const works: AnalysisWorkRow[] = [];
    {
      const worksHeaderIndex = block.indexOf("| Что было в работе |");
      if (worksHeaderIndex >= 0) {
        const worksBlock = block.slice(worksHeaderIndex);
        const worksLines = worksBlock.split(/\r?\n/);
        // skip first 2 header lines
        worksLines.slice(2).forEach(line => {
          if (!line.trim().startsWith("|")) return;
          const cells = line
            .split("|")
            .map(cell => cell.trim())
            .filter(Boolean);
          if (cells.length < 4) return;
          const label = cells[0];
          const hours = parseHmsToHours(cells[1]);
          const cost = parseMoneyUsd(cells[2]);
          const costPercent = parsePercent(cells[3]);
          if (!label || label.startsWith(":")) return;
          works.push({ label, hours, cost, costPercent });
        });
      }
    }

    const hasPlaceholders = block.includes("__");

    cycles.push({
      cycleNumber,
      kind,
      dateRangeText: dateRangeText ? dateRangeText : null,
      calculatedAtText: calculatedAtText ? calculatedAtText : null,
      totals: {
        progressStartPercent,
        progressEndPercent,
        progressDeltaPercent,
        totalHours,
        totalCost,
        averageRate,
        costPer1Percent,
        hoursPer1Percent,
      },
      roles,
      works,
      notes: { hasPlaceholders },
    });
  });

  return cycles.sort((a, b) => a.cycleNumber - b.cycleNumber || a.kind.localeCompare(b.kind));
};

// For tests/debug only (not part of public API)
export const __internal = {
  parseAnalysisCycles,
};

const round4 = (v: number) => Math.round(v * 10000) / 10000;

const getReportingCycleNumber = (period: ReportingPeriod) => {
  const info = resolveReportingDateInfo(period.startDate);
  return info?.cycleOfYear ?? period.order;
};

const formatDateKey = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const buildAnalysisPlanDailyMap = (params: {
  analysisMarkdown: string;
  reportingPeriods: ReportingPeriod[];
}): AnalysisPlanDailyMap => {
  const cycles = parseAnalysisCycles(params.analysisMarkdown);
  const planByCycle = new Map<number, AnalysisCycle>();
  cycles.forEach(cycle => {
    if (cycle.kind !== "plan") return;
    planByCycle.set(cycle.cycleNumber, cycle);
  });

  const hoursByDateKey: Record<string, number> = {};
  const costByDateKey: Record<string, number> = {};
  let totalHours = 0;
  let totalCost = 0;
  let hasAnyPlan = false;

  const cyclePeriods = params.reportingPeriods.filter(p => p.kind === "cycle");
  cyclePeriods.forEach(period => {
    const cycleNumber = getReportingCycleNumber(period);
    const plan = planByCycle.get(cycleNumber);
    const hours = plan?.totals.totalHours ?? null;
    const cost = plan?.totals.totalCost ?? null;
    if (hours === null && cost === null) return;

    // Для “любой нарезки времени” нужна дневная карта плана.
    // В анализе план часто есть только на уровне цикла → распределяем равномерно по календарным дням цикла.
    // Это НЕ попытка угадать конкретные задачи/ответственных, а техническая раскладка итога цикла по датам.
    const start = new Date(period.startDate);
    const end = new Date(period.endDate);
    const days: Date[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endT = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
    while (cursor.getTime() <= endT) {
      days.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    if (days.length === 0) return;

    const perDayHours = hours !== null ? hours / days.length : 0;
    const perDayCost = cost !== null ? cost / days.length : 0;

    days.forEach((date, idx) => {
      const key = formatDateKey(date);
      // To keep totals consistent, put remainder into the last day.
      const isLast = idx === days.length - 1;
      const addH = hours === null ? 0 : isLast ? hours - perDayHours * (days.length - 1) : perDayHours;
      const addC = cost === null ? 0 : isLast ? cost - perDayCost * (days.length - 1) : perDayCost;
      if (addH !== 0) hoursByDateKey[key] = round4((hoursByDateKey[key] || 0) + addH);
      if (addC !== 0) costByDateKey[key] = round2((costByDateKey[key] || 0) + addC);
    });

    if (hours !== null) totalHours += hours;
    if (cost !== null) totalCost += cost;
    hasAnyPlan = true;
  });

  return {
    hoursByDateKey,
    costByDateKey,
    totals: { hours: round4(totalHours), cost: round2(totalCost) },
    hasAnyPlan,
    note: "План из анализа часто задан только на уровне цикла; распределен равномерно по календарным дням цикла для расчета в любом интервале.",
  };
};

const getHourlyRateForDate = (snapshot: ProjectSnapshot, resourceId: string, date: Date) => {
  const entries = (snapshot.resourceRates || []).filter(entry => entry.resourceId === resourceId);
  const matched = findEffectiveEntry(entries, date, entry => entry.effectiveDate);
  if (matched && typeof matched.hourlyRate === "number") return matched.hourlyRate;
  const resource = snapshot.resources.find(item => item.id === resourceId);
  return resource?.hourlyRate ?? 0;
};

const parseDateKey = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const normalizeDate = normalizeToLocalMidnight;

const isDateInRange = (date: Date, start: Date, end: Date) => {
  const t = normalizeDate(date).getTime();
  const a = normalizeDate(start).getTime();
  const b = normalizeDate(end).getTime();
  return t >= a && t <= b;
};

const normalizeRoleBucket = (roleName: string | null) => {
  const key = normalizeKey(roleName || "");
  if (!key) return "Без роли";
  if (key.includes("эксперт")) return "Эксперты";
  if (key.includes("методист")) return "Методисты";
  if (key.includes("дизайн")) return "Дизайнер";
  if (key.includes("видео") || key.includes("монтаж")) return "Монтажер";
  if (key.includes("проджект") || key.includes("project")) return "Проджект";
  if (key.includes("маркет")) return "Маркетолог";
  if (key.includes("продакт") || key.includes("product")) return "Продакт";
  return roleName ? normalizeText(roleName) : "Без роли";
};

const normalizeWorkLabel = (label: string) => {
  const text = normalizeText(label);
  const key = normalizeKey(text);
  if (key.includes("админка")) return "Админка";
  if (key === "ta") return "TA";
  return text;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

export const comparePastPeriod = (params: {
  snapshot: ProjectSnapshot;
  reportingPeriods: ReportingPeriod[];
  analysisMarkdown: string;
}): PastPeriodCompareReport => {
  try {
    const analysisCycles = parseAnalysisCycles(params.analysisMarkdown);
    const analysisFactByCycle = new Map<number, AnalysisCycle>();
    const analysisPlanByCycle = new Map<number, AnalysisCycle>();
    analysisCycles.forEach(cycle => {
      if (cycle.kind === "fact") analysisFactByCycle.set(cycle.cycleNumber, cycle);
      if (cycle.kind === "plan") analysisPlanByCycle.set(cycle.cycleNumber, cycle);
    });

    const reportingCyclePeriods = params.reportingPeriods.filter(p => p.kind === "cycle");
    const taskById = new Map(params.snapshot.tasksData.map(t => [t.id, t]));
    const groupById = new Map(params.snapshot.groups.map(g => [g.id, g]));
    const roleById = new Map(params.snapshot.roles.map(r => [r.id, r]));
    const resourceById = new Map(params.snapshot.resources.map(r => [r.id, r]));

    const rows: PastPeriodCompareRow[] = reportingCyclePeriods.map(period => {
      const cycleNumber = getReportingCycleNumber(period);
      const total = {
        hours: 0,
        cost: 0,
      };
      const hoursByRoleBucket: Record<string, number> = {};
      const costByRoleBucket: Record<string, number> = {};
      const hoursByGroup: Record<string, number> = {};
      const costByGroup: Record<string, number> = {};

      params.snapshot.assignments.forEach(a => {
        const task = taskById.get(a.taskId);
        if (!task || task.isParent) return;
        const resource = resourceById.get(a.resourceId);
        const roleName = resource?.roleId ? roleById.get(resource.roleId)?.name ?? null : null;
        const roleBucket = normalizeRoleBucket(roleName);
        const groupName = task.groupId ? groupById.get(task.groupId)?.name ?? "—" : "—";

        const daily = a.actualDaily && Object.keys(a.actualDaily).length > 0 ? a.actualDaily : null;
        if (!daily) return;
        Object.entries(daily).forEach(([dateKey, hours]) => {
          if (!hours || hours <= 0) return;
          const date = parseDateKey(dateKey);
          if (!isDateInRange(date, period.startDate, period.endDate)) return;
          const rate = getHourlyRateForDate(params.snapshot, a.resourceId, date);
          const cost = hours * rate;
          total.hours += hours;
          total.cost += cost;
          hoursByRoleBucket[roleBucket] = (hoursByRoleBucket[roleBucket] || 0) + hours;
          costByRoleBucket[roleBucket] = (costByRoleBucket[roleBucket] || 0) + cost;
          const groupKey = normalizeText(groupName);
          hoursByGroup[groupKey] = (hoursByGroup[groupKey] || 0) + hours;
          costByGroup[groupKey] = (costByGroup[groupKey] || 0) + cost;
        });
      });

      const averageRate = total.hours > 0 ? total.cost / total.hours : 0;
      const actual: PastPeriodCycleActuals = {
        cycleNumber,
        period,
        totalHours: round2(total.hours),
        totalCost: round2(total.cost),
        averageRate: round2(averageRate),
        hoursByRoleBucket: Object.fromEntries(Object.entries(hoursByRoleBucket).map(([k, v]) => [k, round2(v)])),
        costByRoleBucket: Object.fromEntries(Object.entries(costByRoleBucket).map(([k, v]) => [k, round2(v)])),
        hoursByGroup: Object.fromEntries(Object.entries(hoursByGroup).map(([k, v]) => [k, round2(v)])),
        costByGroup: Object.fromEntries(Object.entries(costByGroup).map(([k, v]) => [k, round2(v)])),
      };

      const analysisFact = analysisFactByCycle.get(cycleNumber);
      const analysisPlan = analysisPlanByCycle.get(cycleNumber);

      const cannotCompareReasons: string[] = [];
      const comparable = {
        totals: true,
        roles: true,
        works: true,
        efficiency: true,
      };

      // Totals comparison requires analysis fact totals.
      if (!analysisFact || analysisFact.totals.totalHours === null || analysisFact.totals.totalCost === null) {
        comparable.totals = false;
        cannotCompareReasons.push("Нет заполненных итогов факта в документе анализа (часы/бюджет).");
      }

      // Roles comparison requires analysis role table with hours.
      if (!analysisFact || analysisFact.roles.length === 0 || analysisFact.roles.every(r => r.hours === null)) {
        comparable.roles = false;
        cannotCompareReasons.push("Нет заполненной таблицы по ролям (факт) в документе анализа.");
      }

      // Works comparison requires analysis works table with numeric rows.
      if (!analysisFact || analysisFact.works.length === 0 || analysisFact.works.every(w => w.hours === null && w.cost === null)) {
        comparable.works = false;
        cannotCompareReasons.push("Нет заполненной таблицы “Выполненные работы” (факт) в документе анализа.");
      }

      // Efficiency requires progress delta from analysis and non-zero delta.
      const deltaProgress = analysisFact?.totals.progressDeltaPercent ?? null;
      if (!analysisFact || deltaProgress === null || deltaProgress <= 0) {
        comparable.efficiency = false;
        cannotCompareReasons.push("Нельзя посчитать эффективность: нет числового прироста прогресса (Δ%) в анализе.");
      }

      const deltas: PastPeriodCompareRow["deltas"] = {};
      if (comparable.totals && analysisFact) {
        deltas.factHours = round2(actual.totalHours - (analysisFact.totals.totalHours || 0));
        deltas.factCost = round2(actual.totalCost - (analysisFact.totals.totalCost || 0));
        deltas.factAverageRate = analysisFact.totals.averageRate !== null ? round2(actual.averageRate - analysisFact.totals.averageRate) : undefined;
      }
      if (comparable.efficiency && analysisFact && deltaProgress) {
        const costPer1 = actual.totalCost / deltaProgress;
        const hoursPer1 = actual.totalHours / deltaProgress;
        deltas.factCostPer1Percent =
          analysisFact.totals.costPer1Percent !== null ? round2(costPer1 - analysisFact.totals.costPer1Percent) : undefined;
        deltas.factHoursPer1Percent =
          analysisFact.totals.hoursPer1Percent !== null ? round2(hoursPer1 - analysisFact.totals.hoursPer1Percent) : undefined;
      }

      // For works, we compare only labels that can be normalized/mapped; otherwise mark as partially comparable.
      if (comparable.works && analysisFact) {
        const normalizedActualGroups = new Set(Object.keys(actual.hoursByGroup).map(normalizeWorkLabel));
        const normalizedAnalysis = analysisFact.works
          .map(w => normalizeWorkLabel(w.label))
          .filter(Boolean);
        const hasAnyMatch = normalizedAnalysis.some(label => normalizedActualGroups.has(label));
        if (!hasAnyMatch) {
          comparable.works = false;
          cannotCompareReasons.push("Нельзя сопоставить “Выполненные работы”: не совпадают категории между анализом и импортом (маппинг).");
        }
      }

      return {
        cycleNumber,
        periodLabel: period.label,
        analysisFact,
        analysisPlan,
        actual,
        comparable,
        deltas,
        cannotCompareReasons,
      };
    });

    // Keep only cycles that exist in analysis or have any imported actuals in range.
    const filteredRows = rows.filter(row => {
      const hasAnalysis = Boolean(row.analysisFact || row.analysisPlan);
      const hasActual = row.actual.totalHours > 0 || row.actual.totalCost > 0;
      return hasAnalysis || hasActual;
    });

    return { loaded: true, error: null, rows: filteredRows };
  } catch (error) {
    return {
      loaded: false,
      error: error instanceof Error ? error.message : "Не удалось построить отчет прошлых циклов.",
      rows: [],
    };
  }
};
