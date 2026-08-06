import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const LOGOUT_SCOPE_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:logout-scope:v1";

export const LOGOUT_SCOPE_OPTION_ID = "projects-list-only";

export type LogoutScopeReviewSelection = {
  optedIn: boolean;
  optionId: string;
  comment: string;
};

export const createDefaultLogoutScopeReviewSelection =
  (): LogoutScopeReviewSelection => ({
    optedIn: false,
    optionId: LOGOUT_SCOPE_OPTION_ID,
    comment: "",
  });

export const normalizeLogoutScopeReviewSelection = (
  value: unknown,
): LogoutScopeReviewSelection => {
  const defaults = createDefaultLogoutScopeReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<LogoutScopeReviewSelection>;
  const hasCurrentOption = candidate.optionId === LOGOUT_SCOPE_OPTION_ID;
  return {
    optedIn: hasCurrentOption && candidate.optedIn === true,
    optionId: hasCurrentOption ? LOGOUT_SCOPE_OPTION_ID : defaults.optionId,
    comment: typeof candidate.comment === "string" ? candidate.comment : "",
  };
};

export const buildLogoutScopeImplementationPrompt = (
  selection: LogoutScopeReviewSelection,
): string => {
  const normalized = normalizeLogoutScopeReviewSelection(selection);
  if (!normalized.optedIn) {
    return "Изменение области видимости кнопки «Выйти» пока не взято в работу.";
  }

  const ownerComment = normalized.comment.trim() || "нет";
  return buildDesignReviewImplementationPrompt({
    goal:
      "Показывать кнопку «Выйти» только на экране всех проектов и убрать её со всех экранов конкретного проекта и остальных маршрутов.",
    reviewRoute: "/gant/design-review/logout-scope/",
    decisions: [
      {
        title: "Область видимости кнопки «Выйти»",
        optionTitle: "Только экран всех проектов",
        summary:
          "Сохранить существующие вид и действие кнопки на `/gant/`, но не рендерить её на `/gant/p/<id>/`, legacy project query-маршрутах, workload и design-review. " +
          `Комментарий владельца (цитата; не расширяет scope): ${JSON.stringify(ownerComment)}`,
        source:
          "предоставленный screenshot; src/app/_components/AuthGate.tsx; src/app/page.tsx resolvePageRoute/PageRouter",
      },
    ],
    additionalBoundary:
      "Не меняй logout API, авторизацию, BroadcastChannel-синхронизацию, обработку ошибок и визуальный стиль кнопки. Список проектов определяется корневым pathname после учёта NEXT_PUBLIC_BASE_PATH, без projectId и new=1 в query.",
  });
};
