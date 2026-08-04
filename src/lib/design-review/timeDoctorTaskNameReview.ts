import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const TIME_DOCTOR_TASK_NAME_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:time-doctor-task-name:v1";

export const TIME_DOCTOR_TASK_NAME_OPTION_ID = "number-and-task-name";

export type TimeDoctorTaskNameReviewSelection = {
  optedIn: boolean;
  optionId: string;
  comment: string;
};

export const createDefaultTimeDoctorTaskNameReviewSelection =
  (): TimeDoctorTaskNameReviewSelection => ({
    optedIn: false,
    optionId: TIME_DOCTOR_TASK_NAME_OPTION_ID,
    comment: "",
  });

export const normalizeTimeDoctorTaskNameReviewSelection = (
  value: unknown,
): TimeDoctorTaskNameReviewSelection => {
  const defaults = createDefaultTimeDoctorTaskNameReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<TimeDoctorTaskNameReviewSelection>;
  const hasCurrentOption = candidate.optionId === TIME_DOCTOR_TASK_NAME_OPTION_ID;
  return {
    optedIn: hasCurrentOption && candidate.optedIn === true,
    optionId: hasCurrentOption ? TIME_DOCTOR_TASK_NAME_OPTION_ID : defaults.optionId,
    comment: typeof candidate.comment === "string" ? candidate.comment : "",
  };
};

export const buildTimeDoctorTaskNameImplementationPrompt = (
  selection: TimeDoctorTaskNameReviewSelection,
): string => {
  const normalized = normalizeTimeDoctorTaskNameReviewSelection(selection);
  if (!normalized.optedIn) {
    return "Изменение имени Time Doctor-задачи пока не взято в работу.";
  }

  const ownerComment = normalized.comment.trim() || "нет";
  return buildDesignReviewImplementationPrompt({
    goal:
      "Убрать синтетический префикс `Курс` из preview и имени создаваемой Time Doctor-задачи, сохранив группировку и legacy matching.",
    reviewRoute: "/gant/design-review/import-task-name/",
    decisions: [
      {
        title: "Имя импортируемой Time Doctor-задачи",
        optionTitle: "Только номер и название задачи",
        summary:
          "Показывать и создавать `3.3.4 Проверка видео` вместо `Курс 3.3.4 Проверка видео`. " +
          `Комментарий владельца (цитата; не расширяет scope): ${JSON.stringify(ownerComment)}`,
        source:
          "src/lib/import/timeDoctorTitleRules.ts; src/lib/import/timeDoctorImportPlanner.ts; подтверждённый import preview",
      },
    ],
    additionalBoundary:
      "Не переименовывай группы `Курс …` и существующие задачи; сохрани matching для prefix-free, `Курс …` и raw `Ст. 1 К…` форм. Не применяй incident stash целиком без сверки со свежим source.",
  });
};
