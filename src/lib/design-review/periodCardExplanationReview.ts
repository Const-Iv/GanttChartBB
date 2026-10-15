import evidence from "./periodCardExplanationEvidence.json";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export { evidence };
export const reviewRoute = "/gant/design-review/period-card-explanations/";
export const reviewStorageKey = "ganttbb:review:period-card-explanations:20261014:v1";
export const planPath = "plans/2026-10-14-1520-period-card-explanations.md";
export const worktreePath = "/Users/constantine.ivshin/.codex/worktrees/20261014-145241-b8a0/gantt-bb-avtoplan3";
export const decisions = [
  {
    id: "summary",
    title: "TL;DR до раскрытия подробностей",
    option: "Короткий вывод в каждой карточке",
    summary: "Добавить видимый до раскрытия TL;DR: за счёт каких подтверждённых изменений поменялись срок и полная стоимость, изменились ли состав и часы работ. Для Cedar: те же работы размещены плотнее; 27 января вместо 4 февраля; $518,40 экономии за шесть рабочих дней административных расходов; 537 часов сохранены. Текст строится по конкретному варианту, включая рост, отсутствие изменений и недостающие доказательства; числа Cedar не зашивать в продукт.",
    tradeoff: "Карточка станет выше на два коротких абзаца. Причины и объём читаются без раскрытия.",
  },
  {
    id: "details",
    title: "Подробности для решения руководителя проекта",
    option: "Все изменения обычным языком",
    summary: "В подробностях сначала объяснить статьи стоимости и эффект WIP, затем показать все изменённые работы без исключений. Для каждой: название, исполнитель, прежние и новые даты/часы, характер изменения, все предшественники с видом связи, лагом и датами в выбранном варианте, правило начала и применимые ограничения. Начатая работа сравнивается по остатку с сохранением факта. Проверка допустимости не подменяется утверждением о причинном вкладе. Точные дневные профили и технические контрольные сравнения доступны вторым уровнем; важные пробелы, нарушение объёма и блокеры остаются заметными. Cedar: все 48 изменений, 4 неизменённые работы, проверяемые $518,40 и честное сравнение WIP 1 с WIP 3.",
    tradeoff: "Полный список остаётся длинным: 48 объяснений. Каждый пункт читается отдельно; дневные часы раскрываются только при проверке.",
  },
] as const;
export type DecisionId = typeof decisions[number]["id"];
export type Selection = Record<DecisionId, { enabled: boolean; option: "narrative"; comment: string }>;

export function normalizeSelection(value: unknown): Selection {
  const input = value && typeof value === "object" ? value as Partial<Selection> : {};
  return Object.fromEntries(decisions.map(({ id }) => [id, {
    enabled: input[id]?.enabled === true,
    option: "narrative",
    comment: typeof input[id]?.comment === "string" ? input[id].comment : "",
  }])) as Selection;
}

export function buildPrompt(value: Selection) {
  const selected = normalizeSelection(value);
  const included = decisions.filter(item => selected[item.id].enabled);
  if (!included.length) return "Отметьте «Взять в работу» у нужных решений. Выбор и копирование не изменяют рабочую карточку.";
  return buildDesignReviewImplementationPrompt({
    goal: "Руководитель проекта понимает причины изменения срока, полной стоимости и объёма до применения варианта; при раскрытии может проверить каждую изменённую работу.",
    reviewRoute,
    worktreeContext: `codex/20261014-145241-b8a0-avtoplan3 — ${worktreePath}`,
    decisions: included.map(item => ({
      title: item.title,
      optionTitle: item.option,
      summary: item.summary,
      source: `${planPath}; src/lib/design-review/periodCardExplanationEvidence.json; run ${evidence.runId}, candidate ${evidence.candidateId}, checkpoint SHA-256 ${evidence.checkpointSha256}; чат codex://threads/01a13a28-5f8d-7ca1-a9ab-a74547849462; снимки current-card.png и current-details.png на странице review.`,
      ownerComment: selected[item.id].comment,
    })),
    selectedScopeBoundary: "- Согласованы продуктовый результат и только отмеченные решения из указанного плана. Не включай неотмеченное решение и относящиеся только к нему критерии. Область: карточки планирования периода, все WIP и нерекомендованные варианты; текущий план — база сравнения. Правила расчёта, ранжирования, готовности, применения и отката сохраняются.",
    additionalBoundary: `Продуктовый план: ${planPath}. Примеры макета — проверенный учебный снимок, не шаблон причин для любого проекта. Переиспользуй сохранённые доказательства на общей границе объяснений; не запускай дополнительные полные расчёты для каждой фразы. Не приписывай всю разницу одной настройке, не складывай перекрывающиеся эффекты, не выдавай ASAP за разрешение обойти связи/календарь/нагрузку/фиксацию. Пробелы доказательств показывай явно. Не меняй пользовательские или production-данные, не применяй и не откатывай планы, не выполняй commit/publish/deploy. Перед выбором реализации проверь существующие тесты, прошлые решения, performance-риски и применимые правила complexity-optimizer. Проверки: focused explanation/prompt tests, qa:agent, task:qa:agent, реальные браузерные проверки desktop и 390px; кейсы всех изменений, начатой работы, разных связей, бюджета/ставок/отсутствий, старого расчёта, нулевого/отрицательного эффекта и изменённого объёма. После каждой партии — релевантная детерминированная проверка. Сверь каждый выбранный AC и метрики с продуктовым планом.`,
  });
}

export const number = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(value);
export const money = (value: number) => `$${new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
export const date = (value: string) => new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
}).format(new Date(`${value}T12:00:00Z`));
export type Change = typeof evidence.changes[number];

export function dateList(profile: Record<string, number | undefined>) {
  const dates = Object.keys(profile).filter(day => (profile[day] ?? 0) > 1e-8).sort();
  const runs: string[][] = [];
  for (const day of dates) {
    const last = runs.at(-1);
    if (last && Date.parse(day) - Date.parse(last.at(-1)!) === 86400000 && day.slice(0, 7) === last[0].slice(0, 7)) last.push(day);
    else runs.push([day]);
  }
  return runs.map(run => run.length === 1 ? date(run[0]) : `${Number(run[0].slice(8))}–${date(run.at(-1)!)}`).join(", ");
}

export function describeChange(row: Change) {
  const before = Object.keys(row.before).sort(), after = Object.keys(row.after).sort();
  const startDelta = after[0].localeCompare(before[0]);
  const endDelta = after.at(-1)!.localeCompare(before.at(-1)!);
  const direction = row.change === "resplit" ? "Даты начала и окончания сохранились; изменилось распределение часов внутри них."
    : startDelta > 0 && endDelta < 0 ? "Работа начинается позже, но заканчивается раньше."
    : startDelta < 0 && endDelta < 0 ? "Работа начинается и заканчивается раньше."
    : startDelta > 0 && endDelta > 0 ? "Работа начинается и заканчивается позже."
    : startDelta === 0 && endDelta < 0 ? "Начало прежнее, работа заканчивается раньше."
    : startDelta === 0 && endDelta > 0 ? "Начало прежнее, работа заканчивается позже."
    : endDelta === 0 && startDelta > 0 ? "Работа начинается позже, окончание прежнее."
    : endDelta === 0 && startDelta < 0 ? "Работа начинается раньше, окончание прежнее."
    : "Изменены даты распределения работы.";
  const scope = row.actualHours > 0 ? `Оставшиеся ${number(row.hours)} ч` : `${number(row.hours)} ч`;
  const fact = row.actualHours > 0 ? ` Выполненные ${number(row.actualHours)} ч сохранены; полный объём ${number(row.estimateHours)} ч.` : "";
  return `«${row.name}»: ${scope} раньше распределялись по датам ${dateList(row.before)}. Теперь те же ${number(row.hours)} ч размещены ${dateList(row.after)}. ${direction}${fact}`;
}

export function describePermission(row: Change) {
  const dependencies = row.dependencies.length ? row.dependencies.map(dep =>
    `«${dep.name}» заканчивается ${date(dep.finish)}; связь «начать после окончания» с отступом ${dep.lag} рабочий день разрешает начало с ${date(dep.earliest)}`,
  ).join(". ") : "Предшественников нет; пересчёт разрешён с 14 октября 2026 г.";
  return `Почему размещение допустимо. ${dependencies}. Новое начало — ${date(Object.keys(row.after).sort()[0])}, разрешённая граница соблюдена.`;
}
