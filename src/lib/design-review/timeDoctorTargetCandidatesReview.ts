import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type TimeDoctorTargetCandidatesReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type TimeDoctorTargetCandidatesReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: TimeDoctorTargetCandidatesReviewOption[];
};

export type TimeDoctorTargetCandidatesReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:time-doctor-target-candidates:v1";

export const TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_ROUTE =
  "/gant/design-review/time-doctor-target-candidates/";

export const TIME_DOCTOR_TARGET_CANDIDATES_PLAN_PATH =
  "plans/2026-08-18-1640-time-doctor-target-candidates.md";

export const TIME_DOCTOR_TARGET_CANDIDATES_WORKTREE =
  "/Users/constantine.ivshin/.codex/worktrees/20260818-161432-a330/gantt-bb-import-svyazka";

export const timeDoctorTargetCandidatesReviewItems: TimeDoctorTargetCandidatesReviewItem[] = [
  {
    id: "candidate-identification",
    title: "Как отличать одинаковых кандидатов",
    current:
      "Выпадающий список показывает только «задача • группа» и scope. Поэтому разные задачи с одинаковыми именем и группой выглядят одной и той же опцией.",
    why:
      "Ручной поиск намеренно охватывает весь проект. Сужать его до текущей группы нельзя: нужно сохранить полноту поиска и добавить достаточно контекста для осознанного выбора.",
    scope:
      "Представление кандидатов и выбранной target-задачи в review Time Doctor. Поиск, ranking, автоматический matching, IDs, расчёты и сохранение факта не меняются.",
    source:
      "src/lib/import/timeDoctorImportPlanner.ts:75-84, 585-730, 1195-1297; src/app/page.tsx:21070-21124",
    evidence:
      "Скриншот PM: `6.1 • Курс №6.1` нельзя идентифицировать, ниже повторяются `админ • Админка`. Локальная копия MBA RUS: 93 duplicate label sets и 311 лишних визуально неразличимых leaf-опций.",
    options: [
      {
        id: "enriched-native-select",
        title: "Расширенная строка в текущем select",
        summary:
          "Сохранить native select, но добавить в label короткий breadcrumb `группа → epic`, исполнителя и период. После выбора показать под полем компактную сводку target-задачи.",
        tradeoff:
          "Самое небольшое изменение и нативная клавиатурная навигация. На узком экране длинные option-тексты читаются хуже, а браузер ограничивает разметку и группировку внутри native select.",
      },
      {
        id: "candidate-passport-listbox",
        title: "Компактный список с паспортом кандидата",
        summary:
          "Заменить только candidate picker на доступный combobox/listbox. Группировать варианты как `В текущем контексте`, `Другие задачи проекта`, `Из каталога`; в каждой строке показывать название, `группа → epic`, исполнителя, даты/статус и причину совпадения. Выбранную задачу закрепить компактной сводкой под picker.",
        tradeoff:
          "Лучше всего различает дубли и объясняет project-wide выдачу, оставаясь плотным. Потребует аккуратной keyboard/focus реализации и больше targeted/browser coverage, чем native select.",
        recommended: true,
      },
      {
        id: "candidate-list-with-detail",
        title: "Список + отдельная панель подробностей",
        summary:
          "Показывать компактный список кандидатов слева, а полный паспорт выбранной/подсвеченной задачи — в соседней панели на desktop и под списком на narrow viewport.",
        tradeoff:
          "Максимум контекста и места для будущих атрибутов, но review-карточка становится заметно выше и тяжелее для частого массового импорта.",
      },
    ],
  },
  {
    id: "stale-target-guard",
    title: "Что делать, если проект изменился после построения preview",
    current:
      "Preview хранит snapshot задач и групп с момента чтения CSV, а finalization материализует данные из этого snapshot. Отдельной live-проверки выбранной target-задачи перед apply в текущем flow нет.",
    why:
      "Если задача была удалена, перенесена или существенно изменилась после выбора, импорт не должен молча продолжаться по устаревшему контексту или сам выбирать другую задачу.",
    scope:
      "Только проверка актуальности выбранных target-задач и восстановление candidate review. CSV, include/exclude, комментарии, collision decisions и остальные строки preview сохраняются.",
    source:
      "src/app/page.tsx:6863-6888, 7376-7675, 8469-8502; src/lib/import/timeDoctorImportPlanner.ts:998-1034, 1744-1807",
    evidence:
      "Source-confirmed risk: search index и решение строятся по `preview.tasksSnapshot`; finalize начинает `tasksNext` с того же snapshot. Конкретное исчезновение `6.1` в runtime PM не воспроизведено и не выдаётся за подтверждённый stale incident.",
    options: [
      {
        id: "block-and-refresh-candidates",
        title: "Заблокировать apply и обновить кандидатов",
        summary:
          "При несовпадении live target с выбранным паспортом показать у строки статус `Задача была изменена или удалена`, заблокировать apply и дать действие `Обновить кандидатов`. После обновления сбросить только устаревший target; CSV и остальные решения оставить без изменений.",
        tradeoff:
          "Самый предсказуемый fail-closed сценарий: пользователь явно подтверждает новую цель. Добавляет одно действие только при реальном drift.",
        recommended: true,
      },
      {
        id: "revalidate-on-apply",
        title: "Перепроверить при apply и вернуть строку в review",
        summary:
          "Не показывать revision-state заранее. При нажатии apply перепроверить targets; если target устарел, не применять импорт, раскрыть только проблемные строки и сразу показать для них свежую выдачу без автоматического перевыбора.",
        tradeoff:
          "Меньше постоянных состояний в preview, но проблема обнаруживается позже — в момент, когда пользователь уже ожидает завершение импорта.",
      },
    ],
  },
];

export const createDefaultTimeDoctorTargetCandidatesReviewSelection =
  (): TimeDoctorTargetCandidatesReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      timeDoctorTargetCandidatesReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      timeDoctorTargetCandidatesReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeTimeDoctorTargetCandidatesReviewSelection = (
  value: unknown,
): TimeDoctorTargetCandidatesReviewSelection => {
  const defaults = createDefaultTimeDoctorTargetCandidatesReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<TimeDoctorTargetCandidatesReviewSelection>;
  const validItemIds = new Set(
    timeDoctorTargetCandidatesReviewItems.map((item) => item.id),
  );
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [
        ...new Set(
          candidate.enabledItemIds.filter(
            (id): id is string => typeof id === "string" && validItemIds.has(id),
          ),
        ),
      ]
    : [];
  const optionByItemId = { ...defaults.optionByItemId };
  const commentByItemId = { ...defaults.commentByItemId };

  for (const item of timeDoctorTargetCandidatesReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }

    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") {
      commentByItemId[item.id] = comment.slice(0, 2000);
    }
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildTimeDoctorTargetCandidatesReviewPrompt = (
  selection: TimeDoctorTargetCandidatesReviewSelection,
): string => {
  const normalized = normalizeTimeDoctorTargetCandidatesReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = timeDoctorTargetCandidatesReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "Ни одно решение по кандидатам Time Doctor пока не взято в работу.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      `Реализовать выбранные решения из согласованного продуктового плана \`${TIME_DOCTOR_TARGET_CANDIDATES_PLAN_PATH}\`: сделать target-задачу Time Doctor однозначно распознаваемой и не применять импорт к устаревшей цели.`,
    reviewRoute: TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_ROUTE,
    worktreeContext: TIME_DOCTOR_TARGET_CANDIDATES_WORKTREE,
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      const ownerComment = normalized.commentByItemId[item.id]?.trim() || "нет";
      return {
        title: item.title,
        optionTitle: option.title,
        summary:
          `${option.summary} Комментарий владельца (цитата; не расширяет scope): ${JSON.stringify(ownerComment)}`,
        source: `${item.source}. Evidence: ${item.evidence}`,
      };
    }),
    additionalBoundary:
      "Сохрани текущий project-wide manual search, matching/ranking, canonical target ID, collision policy, import math и плотность карточек. Не переименовывай и не удаляй задачи/группы, не исправляй исторические данные и не применяй автоматический выбор другой target-задачи при drift.",
  });
};
