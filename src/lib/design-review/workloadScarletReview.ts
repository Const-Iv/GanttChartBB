import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const WORKLOAD_SCARLET_STORAGE_KEY = "ganttbb:20261102-131441-f530:workload-scarlet:v1";
export const WORKLOAD_SCARLET_ROUTE = "/gant/design-review/workload-scarlet/";
export type WorkloadScarletSelection = { enabled: boolean; option: "scarlet"; comment: string };
export const defaultWorkloadScarletSelection: WorkloadScarletSelection = { enabled: false, option: "scarlet", comment: "" };

export function normalizeWorkloadScarletSelection(value: unknown): WorkloadScarletSelection {
  if (!value || typeof value !== "object") return { ...defaultWorkloadScarletSelection };
  const data = value as Record<string, unknown>;
  return { enabled: data.enabled === true, option: "scarlet", comment: typeof data.comment === "string" ? data.comment : "" };
}

export function buildWorkloadScarletPrompt(selection: WorkloadScarletSelection): string {
  if (!selection.enabled) return "";
  return buildDesignReviewImplementationPrompt({
    goal: "Сделать перегрузку сотрудников свыше 100% заметнее: одинаковый яркий алый цвет в легенде и карте загрузки Ганта.",
    reviewRoute: WORKLOAD_SCARLET_ROUTE,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20261102-131441-f530/gantt-bb-tsvet-knopok; codex/20261102-131441-f530-tsvet-knopok",
    decisions: [{
      title: "Цвет перегрузки >100%",
      optionTitle: "Яркий алый #FF3B30",
      summary: "Заменить бледно-розовую заливку #FEE2E2 на #FF3B30 только в маркере >100% легенды и перегруженных ячейках карты сотрудников Ганта. Часы в этих ячейках — сплошным чёрным #000000 для контраста не ниже 4.5:1. Использовать общий отдельный цвет перегрузки для обоих мест; общий danger-soft не менять. Сохранить порог строго >100%, остальные диапазоны, сетку, особые календарные маркеры и расчёты.",
      source: "plans/2026-11-02-1730-workload-scarlet.md; src/app/page.tsx renderHeatmapResourceRow и resource-load-map-legend; src/app/globals.css; runtime localhost:3000/gant/p/codex-demo-budget-playground-20260423/",
      ownerComment: selection.comment,
    }],
    additionalBoundary: "Продуктовый scope утверждён этим точным prompt: только цвет перегрузки и читаемость часов. Не менять общие красные состояния ошибок, дедлайнов и удаления. Не публиковать и не деплоить без отдельной команды.",
  });
}
