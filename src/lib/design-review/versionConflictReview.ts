import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type VersionConflictReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type VersionConflictReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: VersionConflictReviewOption[];
};

export type VersionConflictReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const VERSION_CONFLICT_REVIEW_STORAGE_KEY = "ganttbb:design-review:version-conflicts:v1";

export const versionConflictReviewItems: VersionConflictReviewItem[] = [
  {
    id: "view-preference-ownership",
    title: "Где хранить интерфейсное состояние сотрудников",
    current:
      "Один общий viewState хранится у проекта. Даже безобидное переключение вкладки отправляет полную UI-картину со старой viewRevision и может получить красный «Конфликт версии».",
    source:
      "Production 05.08.2026: View revision conflict. Expected 743, current 754; src/app/page.tsx autosave; backend/src/db.js revision guard.",
    scope:
      "Только вкладки, фильтры, сортировки, ширины, диапазоны, раскрытие групп/эпиков и другие view preferences. Задачи, сроки, зависимости, назначения, ставки, часы, выплаты, импорты и project metadata сохраняют строгий business conflict gate.",
    options: [
      {
        id: "shared-last-write-wins",
        title: "Общее состояние без блокировки",
        summary:
          "Оставить один общий viewState, но принимать устаревшие view-only записи без красного конфликта. Последнее сохранённое состояние интерфейса становится общим.",
        tradeoff:
          "Самая маленькая реализация без миграции, но после перезагрузки один сотрудник может увидеть вкладки, фильтры или раскрытие, которые последним сохранил коллега.",
      },
      {
        id: "browser-local",
        title: "Отдельно в каждом браузере",
        summary:
          "Перенести view preferences в локальное хранилище браузера. UI-действия вообще не участвуют в серверных ревизиях и не влияют на коллег.",
        tradeoff:
          "Полная независимость без DB-миграции, но настройки не синхронизируются между устройствами и могут сброситься при очистке данных браузера.",
      },
      {
        id: "user-scoped-server",
        title: "Отдельно для каждого сотрудника",
        summary:
          "Хранить view preferences на сервере по project + authenticated user. Каждый сотрудник получает свои вкладки, фильтры и раскрытие на любом устройстве; view-only записи не конфликтуют между людьми.",
        tradeoff:
          "Лучше всего соответствует совместной работе, но требует отдельного persistence-контракта, безопасной миграции существующего общего viewState и проверки auth/guest поведения.",
        recommended: true,
      },
    ],
  },
];

export const createDefaultVersionConflictReviewSelection = (): VersionConflictReviewSelection => ({
  enabledItemIds: [],
  optionByItemId: Object.fromEntries(
    versionConflictReviewItems.map((item) => [
      item.id,
      item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
    ]),
  ),
  commentByItemId: {},
});

export const normalizeVersionConflictReviewSelection = (
  candidate: unknown,
): VersionConflictReviewSelection => {
  const fallback = createDefaultVersionConflictReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<VersionConflictReviewSelection>;
  const validIds = new Set(versionConflictReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of versionConflictReviewItems) {
    const optionId = value.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }
    const comment = value.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment;
  }

  return {
    enabledItemIds: [...new Set(enabledItemIds)],
    optionByItemId,
    commentByItemId,
  };
};

export const buildVersionConflictReviewPrompt = (
  selection: VersionConflictReviewSelection,
): string => {
  const normalized = normalizeVersionConflictReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = versionConflictReviewItems.filter((item) => enabled.has(item.id));
  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Реализовать behavior change из `plans/2026-08-05-1517-business-only-version-conflicts.md`: view-only действия сотрудников не вызывают предупреждение о конфликте, а устаревшие изменения задач, сроков, назначений, ставок, часов, выплат и других business-данных по-прежнему отклоняются до записи.",
    reviewRoute: "/gant/design-review/version-conflicts/",
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "Сохрани fail-safe классификацию: mixed или неоднозначный patch считается business change; collapse/view-only конкурентность не должна показывать красный conflict. Если выбранный вариант требует DB migration, только подготовь миграцию и проверки — production migration и deploy остаются отдельными явными действиями владельца.",
  });
};

