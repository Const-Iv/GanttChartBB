import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type AdminWorkloadMinuteInputsSelection = {
  enabled: boolean;
  optionId: "minutes-at-ui-boundary";
  comment: string;
};

export const ADMIN_WORKLOAD_MINUTE_INPUTS_REVIEW_ROUTE =
  "/gant/design-review/admin-workload-minute-inputs/";

export const ADMIN_WORKLOAD_MINUTE_INPUTS_STORAGE_KEY =
  "ganttbb:design-review:admin-workload-minute-inputs:20260819:v1";

export const createDefaultAdminWorkloadMinuteInputsSelection =
  (): AdminWorkloadMinuteInputsSelection => ({
    enabled: false,
    optionId: "minutes-at-ui-boundary",
    comment: "",
  });

export const normalizeAdminWorkloadMinuteInputsSelection = (
  candidate: unknown,
): AdminWorkloadMinuteInputsSelection => {
  const fallback = createDefaultAdminWorkloadMinuteInputsSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<AdminWorkloadMinuteInputsSelection>;
  return {
    enabled: value.enabled === true,
    optionId: "minutes-at-ui-boundary",
    comment: typeof value.comment === "string" ? value.comment.slice(0, 2000) : "",
  };
};

export const buildAdminWorkloadMinuteInputsPrompt = (
  selection: AdminWorkloadMinuteInputsSelection,
): string => {
  const normalized = normalizeAdminWorkloadMinuteInputsSelection(selection);
  if (!normalized.enabled) return "По design-review пока не выбрано ни одного решения.";

  return buildDesignReviewImplementationPrompt({
    goal:
      "Перевести пользовательский ввод Daily и Weekly в подробном режиме административной нагрузки на минуты, сохранив существующий часовой контракт данных и расчётов.",
    reviewRoute: ADMIN_WORKLOAD_MINUTE_INPUTS_REVIEW_ROUTE,
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260819-140219-2409/gantt-bb-bagi",
    decisions: [{
      title: "Как вводить короткие нормы Daily и Weekly",
      optionTitle: "Минуты на UI-границе, часы внутри системы",
      summary:
        "Показать `Daily, мин/раб. день` и `Weekly, мин/нед.`. При загрузке умножать существующие часы на 60, при сохранении делить введённые минуты на 60. `Прочая, ч/нед.` и остальные режимы не менять.",
      source:
        "Owner browser comments 19.08.2026; current source `page.tsx`: draft directly reads and writes `dailyHoursPerWorkingDay` and `weeklyCategoryHours` as hours, so label-only replacement is unsafe.",
      ownerComment: normalized.comment,
    }],
    additionalBoundary:
      "Источник продуктового scope: `plans/2026-08-19-1531-admin-workload-minute-inputs.md`. Не изменяй backend/API/SQLite, типы хранения, административные формулы, Time Doctor, аналитику и исторические нормы. Добавь чистый тестируемый hours/minutes boundary и round-trip guards; сохрани `Прочая, ч/нед.` без изменений и не затрагивай посторонний dirty diff.",
  });
};
