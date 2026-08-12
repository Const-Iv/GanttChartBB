import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const TIME_DOCTOR_FACTS_REVIEW_STORAGE_KEY = "gantt-bb:design-review:time-doctor-facts:v1";
export const TIME_DOCTOR_FACTS_REVIEW_ROUTE = "/gant/design-review/time-doctor-facts/";

export const TIME_DOCTOR_FACTS_OPTIONS = [
  {
    id: "dated-aggregate",
    title: "Датированный факт рядом с агрегатом",
    summary:
      "Показывать read-only агрегат actualHours и отдельную дату/часы для ручного ввода. Если задача однодневная или в ней ровно одна дата факта, дату выбрать автоматически; для нескольких дат требовать явный выбор.",
    tradeoff: "Минимальная перестройка плотного поля и прямое соответствие каноническому actualDaily.",
    recommended: true,
  },
  {
    id: "daily-breakdown",
    title: "Раскрываемая разбивка по датам",
    summary:
      "Скрыть ручное редактирование агрегата и открывать список дат с отдельными полями часов по каждой дате.",
    tradeoff: "Самая прозрачная модель, но заметно увеличивает высоту карточки и сложность текущего сценария.",
  },
  {
    id: "legacy-aggregate",
    title: "Оставить агрегат без даты",
    summary: "Продолжить писать положительный actualHours без actualDaily.",
    tradeoff: "Нулевая визуальная цена, но сохраняет потерю бюджетной даты и не принимается системным контрактом.",
  },
] as const;

export type TimeDoctorFactsReviewSelection = {
  optedIn: boolean;
  optionId: (typeof TIME_DOCTOR_FACTS_OPTIONS)[number]["id"];
  comment: string;
};

export const createDefaultTimeDoctorFactsReviewSelection = (): TimeDoctorFactsReviewSelection => ({
  optedIn: false,
  optionId: "dated-aggregate",
  comment: "",
});

export const normalizeTimeDoctorFactsReviewSelection = (value: unknown): TimeDoctorFactsReviewSelection => {
  const defaults = createDefaultTimeDoctorFactsReviewSelection();
  if (!value || typeof value !== "object") return defaults;
  const candidate = value as Partial<TimeDoctorFactsReviewSelection>;
  const optionId = TIME_DOCTOR_FACTS_OPTIONS.some((option) => option.id === candidate.optionId)
    ? candidate.optionId!
    : defaults.optionId;
  return {
    optedIn: candidate.optedIn === true,
    optionId,
    comment: typeof candidate.comment === "string" ? candidate.comment : "",
  };
};

export const buildTimeDoctorFactsImplementationPrompt = (selection: TimeDoctorFactsReviewSelection) => {
  const normalized = normalizeTimeDoctorFactsReviewSelection(selection);
  if (!normalized.optedIn) return "Изменение ручного факта пока не взято в работу.";
  const option = TIME_DOCTOR_FACTS_OPTIONS.find((item) => item.id === normalized.optionId) ?? TIME_DOCTOR_FACTS_OPTIONS[0];
  return buildDesignReviewImplementationPrompt({
    goal: "Сделать ручной фактический ввод совместимым с каноническим датированным actualDaily и не допускать положительный actualHours без даты.",
    reviewRoute: TIME_DOCTOR_FACTS_REVIEW_ROUTE,
    decisions: [{
      title: "Ручной факт часов",
      optionTitle: option.title,
      summary: `${option.summary} Комментарий владельца: ${JSON.stringify(normalized.comment.trim() || "нет")}`,
      source: "src/app/page.tsx: План / Факт; src/lib/budget/actualHours.ts; backend/src/db.js: assignment fact contract",
    }],
    additionalBoundary: "Не менять существующие legacy факты без даты автоматически; они остаются видимыми как диагностируемый legacy и исправляются только явным датированным действием.",
  });
};
