import type { Task } from "@/lib/types";
import { getTaskWorkingDates, shiftWorkingDays } from "@/lib/schedule/dates";
import { DEFAULT_PROJECT_REPORTING_TIMEZONE, formatProjectDateKey, formatProjectLongDate, getProjectCalendarDayDiff,
  getProjectDateParts, isProjectDateKey, normalizeProjectDate,
  parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import sharedPolicy from "../../../backend/src/lib/taskConstraintPolicy";
import sharedWorkEstimate from "../../../backend/src/lib/taskWorkEstimate";
import type { PeriodExplanationTaskChange } from "./explanationEvidence";
import type { PeriodPlanningRequest } from "./types";
import type { PeriodPlanValidation } from "./validatePeriodPlan";

const policy = sharedPolicy as unknown as { periodConstraintType: (task: Task) => string };
const workEstimate = sharedWorkEstimate as unknown as { sameHours: (left: number, right: number) => boolean;
  sumWorkHours: (values: number[]) => number };
const number = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 }).format(value);
export const narrativeWorkingDays = (count: number) => {
  const absolute = Math.abs(count), last = absolute % 10, tail = absolute % 100;
  const noun = Number.isInteger(absolute) && (tail < 11 || tail > 14)
    ? last === 1 ? "рабочий день" : last >= 2 && last <= 4 ? "рабочих дня" : "рабочих дней" : "рабочих дней";
  return `${count} ${noun}`;
};
const date = (key: string) => formatProjectLongDate(parseProjectDateKey(key));
const dateKey = (value: Date | string | null | undefined) => {
  const normalized = value && normalizeProjectDate(value);
  return normalized ? formatProjectDateKey(normalized) : null;
};
const profileDates = (profile: Record<string, number>) => Object.keys(profile)
  .filter(key => isProjectDateKey(key) && Number.isFinite(profile[key]) && profile[key] > 0).sort();
const joinList = (values: string[]) => values.length > 1 ? `${values.slice(0, -1).join(", ")} и ${values.at(-1)}` : values[0] || "";
const monthFormatter = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: DEFAULT_PROJECT_REPORTING_TIMEZONE });
export const narrativeDateList = (dates: readonly string[]) => {
  const groups = new Map<string, string[]>();
  for (const key of [...new Set(dates.filter(isProjectDateKey))].sort()) {
    const month = key.slice(0, 7);
    const group = groups.get(month) ?? [];
    group.push(key);
    groups.set(month, group);
  }
  const labels = [...groups.values()].map(keys => {
    const ranges: string[] = [];
    let first = keys[0], last = first;
    const append = () => ranges.push(first === last ? String(getProjectDateParts(parseProjectDateKey(first)).day)
      : `${getProjectDateParts(parseProjectDateKey(first)).day}–${getProjectDateParts(parseProjectDateKey(last)).day}`);
    for (const key of keys.slice(1)) {
      if (getProjectCalendarDayDiff(parseProjectDateKey(last), parseProjectDateKey(key)) !== 1) {
        append();
        first = key;
      }
      last = key;
    }
    append();
    const month = monthFormatter.formatToParts(parseProjectDateKey(first)).find(part => part.type === "month")!.value;
    return `${joinList(ranges)} ${month} ${first.slice(0, 4)}`;
  });
  return joinList(labels) || "даты отсутствуют";
};
export const formatNarrativeProfile = (profile: Record<string, number>) => profileDates(profile)
  .map(key => `${date(key)}: ${number(profile[key])} ч`).join("; ") || "плановые часы отсутствуют";
const hours = (profile: Record<string, number>) => workEstimate.sumWorkHours(Object.values(profile));

export interface TaskChangeNarrativeContext {
  tasks: ReadonlyMap<string, Task>;
  resources: ReadonlyMap<string, string>;
  request: PeriodPlanningRequest;
  validation: PeriodPlanValidation;
  sourceAvailable: boolean;
}

export function buildTaskChangeNarrative(row: PeriodExplanationTaskChange, context: TaskChangeNarrativeContext): {
  taskId: string; name: string; resourceNames: string[]; text: string; permission: string;
  before: Record<string, number>; after: Record<string, number>; issues: string[]; verified: boolean; calendarEvidence: string[];
} {
  const issues: string[] = [];
  const calendarEvidence: string[] = [];
  const boundary = context.request.freezeBoundary || context.request.range.startDate;
  const futureBefore = Object.fromEntries(Object.entries(row.before).filter(([key]) => key >= boundary));
  // The ledger preserves saved remainder profiles. A frozen date alone cannot allocate cumulative actuals to days.
  const wholeBeforeIsRemainder = row.actualHours > 0 && workEstimate.sameHours(hours(row.before), row.remainingHours);
  const futureBeforeIsRemainder = row.actualHours > 0 && workEstimate.sameHours(hours(futureBefore), row.remainingHours)
    && workEstimate.sameHours(hours(row.before) - hours(futureBefore), row.actualHours);
  const oldRemainderKnown = row.actualHours <= 0 || wholeBeforeIsRemainder || futureBeforeIsRemainder;
  const before = { ...(futureBeforeIsRemainder && !wholeBeforeIsRemainder ? futureBefore : row.before) };
  const after = context.request.freezeMode === "boundary" && futureBeforeIsRemainder && !wholeBeforeIsRemainder
    ? Object.fromEntries(Object.entries(row.after).filter(([key]) => key >= boundary)) : { ...row.after };
  const beforeDates = profileDates(before), afterDates = profileDates(after);
  for (const profile of [before, after]) {
    if (Object.entries(profile).some(([key, value]) => !isProjectDateKey(key) || !Number.isFinite(value) || value < 0)) {
      issues.push("В дневном профиле есть неподтверждённые даты или часы.");
    }
  }
  if (!afterDates.length || !beforeDates.length) issues.push("Для сравнения не хватает прежних или новых плановых дат.");
  if (!oldRemainderKnown) issues.push("Прежнее распределение остатка по датам не подтверждено; дневной план нельзя считать выполненным фактом.");
  const oldHours = hours(before), newHours = hours(after);
  if (Math.abs(newHours - (row.actualHours > 0 ? row.remainingHours : row.estimateHours)) > 0.0001) {
    issues.push("Новые плановые часы не совпадают с подтверждённым остатком работы.");
  }
  const sameHours = Math.abs(oldHours - newHours) < 0.0001;
  const startDirection = beforeDates[0] && afterDates[0] ? afterDates[0].localeCompare(beforeDates[0]) : 0;
  const finishDirection = beforeDates.at(-1) && afterDates.at(-1) ? afterDates.at(-1)!.localeCompare(beforeDates.at(-1)!) : 0;
  const movement = !beforeDates.length || !afterDates.length ? "направление переноса неизвестно"
    : !startDirection && !finishDirection ? row.change === "unchanged" ? "размещение сохранено"
      : "часы перераспределены внутри прежних границ"
      : `работа ${startDirection ? `начинается ${startDirection < 0 ? "раньше" : "позже"}` : "начинается в прежнюю дату"}${startDirection * finishDirection < 0 ? ", но" : " и"} ${finishDirection ? `заканчивается ${finishDirection < 0 ? "раньше" : "позже"}` : "заканчивается в прежнюю дату"}`;
  const amount = sameHours ? `те же ${number(newHours)} ч` : `${number(newHours)} ч вместо ${number(oldHours)} ч; объём изменился`;
  const actual = row.actualHours > 0 ? ` Выполненный факт ${number(row.actualHours)} ч сохранён; сравнивается остаток ${number(row.remainingHours)} ч.` : "";
  const text = oldRemainderKnown
    ? `${row.actualHours > 0 ? `Остаток работы «${row.name}» раньше занимал` : `Работа «${row.name}» раньше занимала`} ${number(oldHours)} ч, распределённых по датам: ${narrativeDateList(beforeDates)}. Теперь ${amount} размещены ${narrativeDateList(afterDates)}: ${movement}.${sameHours ? " Объём сохранён." : ""}${actual}`
    : `Прежний дневной план работы «${row.name}» содержал ${number(oldHours)} ч на даты ${narrativeDateList(beforeDates)}; полная оценка — ${number(row.estimateHours)} ч. Прежнее распределение остатка по датам не подтверждено. Теперь остаток ${number(newHours)} ч размещён ${narrativeDateList(afterDates)}.${workEstimate.sameHours(newHours, row.remainingHours) ? " Объём остатка сохранён." : " Новые часы отличаются от подтверждённого остатка."}${actual}`;
  const resourceNames = row.resourceIds.map(id => context.resources.get(id) || `Исполнитель ${id}: имя отсутствует`);
  const task = context.sourceAvailable ? context.tasks.get(row.taskId) : undefined;
  const rules: string[] = [];
  if (!context.sourceAvailable) issues.push("Исходный снимок расчёта отсутствует: связи и правила дат не подтверждены.");
  else if (!task) issues.push("Работа отсутствует в сохранённом варианте: связи и правила дат неизвестны.");
  if (task) {
    const bounds = (item: Task) => {
      const startDate = normalizeProjectDate(item.startDate);
      if (!startDate || !Number.isInteger(item.duration) || item.duration < 0 || item.duration > 10000) return null;
      const segments = item.segments?.map(segment => ({ ...segment, startDate: normalizeProjectDate(segment.startDate) }));
      if (segments?.some(segment => !segment.startDate)) return null;
      // Checkpoint patches retain serialized dates; normalize a copy before schedule helpers read them.
      const normalizedTask: Task = { ...item, startDate,
        segments: segments?.map(segment => ({ ...segment, startDate: segment.startDate! })) };
      const dates = getTaskWorkingDates(normalizedTask).map(value => formatProjectDateKey(value));
      return { dates, start: dates[0] || formatProjectDateKey(startDate), end: dates.at(-1) || formatProjectDateKey(startDate) };
    };
    const taskBounds = bounds(task);
    if (!taskBounds) issues.push("Не подтверждены рабочие даты задачи в выбранном плане.");
    else if (afterDates.some(key => !taskBounds.dates.includes(key))) {
      issues.push("Дневные часы не совпадают с рабочими границами задачи в выбранном плане.");
    }
    const effectiveStart = dateKey(task.actualStart) || taskBounds?.start;
    const constraint = policy.periodConstraintType(task);
    if (constraint === "ASAP") {
      rules.push(task.constraintMetadata?.kind === "planning"
        ? "Прежняя дата — плановая привязка; остаток размещается как можно раньше (ASAP) с соблюдением связей, календаря и загрузки."
        : "ASAP: как можно раньше с соблюдением связей, календаря и загрузки; прежняя плановая дата не является обязательной.");
      if (task.actualStart && ["MSO", "SNET", "SNLT"].includes(task.constraintType || "")) {
        rules.push(`Начало уже состоялось ${effectiveStart ? date(effectiveStart) : "в неизвестную дату"}; правило ${task.constraintType} относится к факту начала, а остаток можно перепланировать.`);
      }
    } else if (constraint === "ALAP") rules.push("ALAP: как можно позже с соблюдением связей, календаря, загрузки и конечных ограничений.");
    else {
      const bound = dateKey(task.constraintDate);
      const descriptions: Record<string, string> = { SNET: "начало не раньше", SNLT: "начало не позже", FNET: "окончание не раньше",
        FNLT: "окончание не позже", MSO: "начало строго", MFO: "окончание строго" };
      const description = descriptions[constraint];
      rules.push(`${constraint}: ${description || "неизвестное правило"} ${bound ? date(bound) : "дата отсутствует"}.`);
      const actualDate = ["FNET", "FNLT", "MFO"].includes(constraint) ? taskBounds?.end : taskBounds?.start;
      if (!bound || !description || !actualDate) issues.push(`Правило ${constraint} не подтверждено: отсутствует дата или известное правило.`);
      else if (["MSO", "MFO"].includes(constraint) ? actualDate !== bound
        : ["SNET", "FNET"].includes(constraint) ? actualDate < bound : actualDate > bound) issues.push(`Новое размещение нарушает правило ${constraint} (${date(bound)}).`);
    }
    if (!task.dependencies.length) rules.push("Предшественников нет.");
    for (const dependency of task.dependencies) {
      const predecessor = context.tasks.get(dependency.predecessorId);
      const lag = dependency.lag ?? 0;
      const label = `«${predecessor?.name || dependency.predecessorId}» (${dependency.type}, лаг ${lag >= 0 ? "+" : ""}${narrativeWorkingDays(lag)})`;
      const predecessorBounds = predecessor && bounds(predecessor);
      if (!predecessor || !predecessorBounds || !["FS", "SS", "FF", "SF"].includes(dependency.type)
        || !Number.isInteger(lag) || Math.abs(lag) > 10000) {
        rules.push(`${label}: граница неизвестна.`);
        issues.push(`${label}: нет предшественника, его рабочих дат или поддерживаемого правила связи.`);
        continue;
      }
      const start = dateKey(predecessor.actualStart) || predecessorBounds.start;
      const finish = predecessor.status === "done" ? dateKey(predecessor.actualFinish) || predecessorBounds.end : predecessorBounds.end;
      const reference = dependency.type[0] === "F" ? finish : start;
      const required = formatProjectDateKey(shiftWorkingDays(parseProjectDateKey(reference), lag));
      const successorDate = dependency.type[1] === "S" ? effectiveStart : taskBounds?.end;
      rules.push(`${label}: ${dependency.type[1] === "S" ? "начало этой работы" : "окончание этой работы"} зависит от ${dependency.type[0] === "F" ? "окончания" : "начала"} предшественника ${narrativeDateList([reference])} в выбранном плане; с учётом сдвига ${dependency.type[1] === "S" ? "начать" : "закончить"} можно не раньше ${narrativeDateList([required])}.`);
      if (!successorDate) issues.push(`${label}: дата задачи для проверки связи отсутствует.`);
      else if (successorDate < required) issues.push(`${label}: ${date(successorDate)} раньше разрешённой границы ${date(required)}${task.actualStart && dependency.type[1] === "S" ? "; это уже состоявшееся начало" : ""}.`);
    }
    if ([...task.manualWorkingDates ?? [], ...task.breakDates ?? []].some(key => !isProjectDateKey(key))) {
      issues.push("Ручной календарь задачи содержит неподтверждённую дату.");
    }
    if (task.manualWorkingDates?.length) rules.push(`Дополнительные рабочие даты вручную: ${narrativeDateList(task.manualWorkingDates.filter(isProjectDateKey))}.`);
    if (task.breakDates?.length) calendarEvidence.push(`Исключённые рабочие даты: ${narrativeDateList(task.breakDates.filter(isProjectDateKey))}.`);
    if (afterDates.some(key => task.breakDates?.includes(key))) issues.push("Новые часы попали на исключённую рабочую дату.");
  }
  const warnings = context.validation.warnings?.filter(issue => issue.taskId === row.taskId) ?? [];
  if (warnings.length) issues.push("Сохранённая проверка содержит предупреждение об этой работе; допустимость требует проверки.");
  const legal = context.validation.valid && !context.validation.violations.length && !issues.length;
  const verification = legal ? ""
    : !context.validation.valid || context.validation.violations.length ? "Сохранённая проверка варианта выявила нарушения; допустимость переноса не подтверждена."
      : "Допустимость переноса не подтверждена из-за пробелов или нарушений в данных.";
  return { taskId: row.taskId, name: row.name, resourceNames, before, after, text,
    permission: [...rules, verification, ...issues].filter(Boolean).join(" "), issues, verified: legal, calendarEvidence };
}
