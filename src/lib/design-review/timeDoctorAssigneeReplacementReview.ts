import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type TimeDoctorAssigneeReplacementReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};
export type TimeDoctorAssigneeReplacementReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: TimeDoctorAssigneeReplacementReviewOption[];
};

export type TimeDoctorAssigneeReplacementReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:time-doctor-assignee-replacement:v1";

export const TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_ROUTE =
  "/gant/design-review/time-doctor-assignee-replacement/";

export const TIME_DOCTOR_ASSIGNEE_REPLACEMENT_PLAN_PATH =
  "plans/2026-08-25-1629-time-doctor-assignee-replacement.md";

export const TIME_DOCTOR_ASSIGNEE_REPLACEMENT_WORKTREE =
  "/Users/constantine.ivshin/.codex/worktrees/20260825-160633-3d36/gantt-bb-bag-import-imya";

export const timeDoctorAssigneeReplacementReviewItems: TimeDoctorAssigneeReplacementReviewItem[] = [
  {
    id: "current-assignee-policy",
    title: "Кого считать текущим исполнителем после склейки",
    current:
      "При ручном выборе задачи другого исполнителя импорт показывает ложное сообщение «Задача была изменена или удалена». Если обойти блокировку сменой исполнителя в Ганте, склейка проходит. В текущем apply-пути новый сотрудник добавляется к назначениям, а не становится однозначным текущим исполнителем.",
    why:
      "PM уже подтвердил и target-задачу, и сотрудника из Time Doctor. Результат должен сразу отражать актуальный план, но не стирать факт, который раньше записали другие сотрудники.",
    scope:
      "Только ручная склейка Time Doctor с существующей задачей другого исполнителя. Поиск, ranking, даты, часы, collision policy, API, БД и прошлые импорты не меняются.",
    source:
      "Скриншоты пользователя; src/app/page.tsx: updateTimeDoctorDecision, selectTimeDoctorCandidate, finalizeTimeDoctorImport; src/lib/import/timeDoctorImportPlanner.ts: passport/drift helpers",
    evidence:
      "Задача `7.3.1 Актуализация слайдов` существует в Ганте, но manual selection не добавляет её паспорт в snapshot и получает `invalid-snapshot`. CODEX_MEMORY.md отдельно требует сохранять same-task/different-resource фактические записи.",
    options: [
      {
        id: "replace-current-keep-facts",
        title: "Заменить текущий план, сохранить факты",
        summary:
          "После подтверждения сотрудник Time Doctor становится единственным текущим плановым исполнителем задачи. Прежние назначения без факта удаляются, а записи с actual hours или provenance сохраняются как история и продолжают участвовать в бюджете.",
        tradeoff:
          "Текущий план становится однозначным и не требует ручной правки в Ганте. Внутри данных могут остаться исторические resource-assignment записи, но они не создают будущую плановую загрузку.",
        recommended: true,
      },
    ],
  },
];

export const createDefaultTimeDoctorAssigneeReplacementReviewSelection =
  (): TimeDoctorAssigneeReplacementReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      timeDoctorAssigneeReplacementReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      timeDoctorAssigneeReplacementReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeTimeDoctorAssigneeReplacementReviewSelection = (
  value: unknown,
): TimeDoctorAssigneeReplacementReviewSelection => {
  const defaults = createDefaultTimeDoctorAssigneeReplacementReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<TimeDoctorAssigneeReplacementReviewSelection>;
  const validItemIds = new Set(
    timeDoctorAssigneeReplacementReviewItems.map((item) => item.id),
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

  for (const item of timeDoctorAssigneeReplacementReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }
    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment.slice(0, 2000);
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildTimeDoctorAssigneeReplacementReviewPrompt = (
  selection: TimeDoctorAssigneeReplacementReviewSelection,
): string => {
  const normalized = normalizeTimeDoctorAssigneeReplacementReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = timeDoctorAssigneeReplacementReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "Решение по замене исполнителя Time Doctor пока не взято в работу.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      `Реализовать выбранное решение из согласованного продуктового плана \`${TIME_DOCTOR_ASSIGNEE_REPLACEMENT_PLAN_PATH}\`: ручная склейка с задачей другого исполнителя не должна давать ложный drift, а сотрудник Time Doctor должен стать текущим исполнителем без потери исторического факта.`,
    reviewRoute: TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_ROUTE,
    worktreeContext: TIME_DOCTOR_ASSIGNEE_REPLACEMENT_WORKTREE,
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      const ownerComment = normalized.commentByItemId[item.id]?.trim() || "нет";
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: `${item.source}. Evidence: ${item.evidence}`,
        ownerComment: `Цитата, не расширяет scope: ${JSON.stringify(ownerComment)}`,
      };
    }),
    additionalBoundary:
      "Исправь manual target selection атомарно: canonical target ID и его snapshot-паспорт должны обновляться вместе. Сохрани настоящий stale-target guard, assignment identity `taskId + resourceId`, actual hours, actualDaily, provenance, import totals и reload parity. Не исправляй прошлые импорты и не меняй backend/API/SQLite.",
  });
};
