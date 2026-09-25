import workEstimate from "../../../backend/src/lib/taskWorkEstimate";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const workEstimatesReviewRoute = "/gant/design-review/work-estimates/";
export const workEstimatesReviewStorageKey = "ganttbb:review:work-estimates:20260907:v1";
export const workEstimatesPlan = "plans/2026-09-07-1045-work-estimates-and-display.md";
export const workEstimatesDecisions = [
  { id: "work", title: "План, факт и остаток в карточке", option: "Явный источник и отдельные показатели",
    summary: "Сохрани карточку и существующие поля. Подпиши План задачи, План сегмента, Факт сегмента, Осталось по сегменту; покажи источник По нормативу / Вручную и норматив отдельно. Ручное изменение плана фиксирует происхождение и имеет приоритет. Возврат к нормативу является явным действием. Оценка остатка редактируется отдельно от факта. Положительное время меньше минуты показывается как <1 мин; часы в суммах и при вводе сохраняют исходную точность.",
    tradeoff: "В карточке появятся источник плана и поле остатка. Пользователь сможет проверить смысл каждой цифры." },
  { id: "preview", title: "Автоматический Preview и причина остановки", option: "Один запуск из планирования периода",
    summary: "Выбор Preview автоматически запускает проверку входа и расчёт. Удали лишний Запустить расчёт в периодном preview. Покажи истинные состояния проверки, поиска, результата, отсутствия допустимых вариантов и устаревания. Проблема входа называет объект и источник оценки. Выбор карточки и режима использует готовые результаты; изменённые входные данные требуют актуального расчёта.",
    tradeoff: "Открытие Preview запускает расчёт. При проблеме пользователь сразу получает объяснение и переход к нужной задаче." },
  { id: "diagnostics", title: "Влияние исторических и финансовых расхождений", option: "Причина рядом с затронутым показателем",
    summary: "Покажи адресную диагностику отдельно для объёма, сроков и расходов: конкретная задача, сотрудник, дата, отсутствующее поле, влияние и действие. Завершённую историю сохраняй; недостоверность исторической плановой метрики не блокирует независимое будущее расписание. Финансовый лимит разрешает применение только после достоверной проверки расходов. Неизвестные значения показывай как Нет данных с причиной; план, факт, прогноз остатка и прогноз полной стоимости разделяй.",
    tradeoff: "Результат может содержать рассчитанные и требующие уточнения показатели. Причина и доступность применения видны отдельно." },
] as const;

export type WorkDecisionId = typeof workEstimatesDecisions[number]["id"];
export type WorkReviewSelection = Record<WorkDecisionId, { enabled: boolean; comment: string }>;
export const normalizeWorkReviewSelection = (value: unknown): WorkReviewSelection => {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const entry = (id: WorkDecisionId) => {
    const raw = input[id];
    const row = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    return { enabled: row.enabled === true, comment: typeof row.comment === "string" ? row.comment : "" };
  };
  return { work: entry("work"), preview: entry("preview"), diagnostics: entry("diagnostics") };
};
export const buildWorkReviewPrompt = (input: WorkReviewSelection) => {
  const selection = normalizeWorkReviewSelection(input);
  const decisions = workEstimatesDecisions.filter(item => selection[item.id].enabled).map(item => ({ title: item.title,
    optionTitle: item.option, summary: item.summary, ownerComment: selection[item.id].comment,
    source: `${workEstimatesPlan}; read-only API project-demo revision 15, 07.09.2026; page.tsx task drawer, PeriodPlanningPreviewDialog.tsx, PlanningOptimizationWorkspace.tsx; текущие значения воспроизведены в review, новые оценки вычисляет backend/src/lib/taskWorkEstimate.js.` }));
  if (!decisions.length) return "Пока не выбрано решение. Отметьте «Взять в работу».";
  return buildDesignReviewImplementationPrompt({ reviewRoute: workEstimatesReviewRoute, decisions,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan",
    goal: "Заверши согласованную единую логику плана, факта, остатка, точности и отображения; каждый показатель объясним и совпадает в расчёте, UI и сохранённых данных.",
    selectedScopeBoundary: `- Полный продуктовый scope уже утверждён 07.09.2026 командой «ну все отлично, реализуй! $solve-loop» и записан в ${workEstimatesPlan}. Выбранные решения разрешают соответствующую UI-реализацию и не отменяют остальные AC-1–10. Сохрани полный durable goal и продолжи его; технических повторных согласований нет.`,
    additionalBoundary: "Конечная точка READY_FOR_PUBLICATION. Реальные данные проекта не исправлять автоматически; использовать изолированную QA-БД. Без commit/публикации, merge, deploy, установки, restart, activation и cleanup worktree. Для UI обязателен browser oracle desktop/390, сохранение и reload, Preview, apply/read-back/rollback; расчёт и источники плана проверяются общими тестами и серверными контрактами.",
  });
};

// The stored case is confirmed by the read-only API. Interactive choices below
// are explicitly hypothetical planning decisions and never write to the project.
export const reviewNorm = { id: "norm-1777008550151", unitCount: 1, minutesPerUnit: 2 };
export const reviewStoredTask = { work: 0.7, workUnits: 1, status: "todo" };
export const resolveWorkReviewExample = (source: "norm" | "manual", manualMinutes: number, actualMinutes: number, remainingMinutes: number) => {
  const task = { ...reviewStoredTask, work: manualMinutes / 60, workPlan: source === "norm"
    ? { source, norm: reviewNorm } : { source }, remainingHours: remainingMinutes / 60 };
  const estimate = workEstimate.resolveWorkEstimate(task, reviewNorm);
  return { estimate, remaining: workEstimate.resolveRemainingWork(task, estimate, actualMinutes / 60) };
};
export const checkStoredReviewEstimate = () => workEstimate.resolveWorkEstimate(reviewStoredTask, reviewNorm);
export const formatReviewHours = (hours: number | null): string => {
  if (hours === null || !Number.isFinite(hours) || hours < 0) return "Нет данных";
  if (hours > 0 && hours < 1 / 60) return "<1 мин";
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
};
