import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const WORKLOAD_WHITE_STORAGE_KEY = "ganttbb:20261102-150907-2dd6:workload-white:v1";
export const WORKLOAD_WHITE_ROUTE = "/gant/design-review/workload-white/";
export type WorkloadWhiteSelection = { enabled: boolean; option: "white"; comment: string };
export const defaultWorkloadWhiteSelection: WorkloadWhiteSelection = { enabled: false, option: "white", comment: "" };

export function normalizeWorkloadWhiteSelection(value: unknown): WorkloadWhiteSelection {
  if (!value || typeof value !== "object") return { ...defaultWorkloadWhiteSelection };
  const data = value as Record<string, unknown>;
  return { enabled: data.enabled === true, option: "white", comment: typeof data.comment === "string" ? data.comment : "" };
}

export function buildWorkloadWhitePrompt(selection: WorkloadWhiteSelection): string {
  if (!selection.enabled) return "";
  return buildDesignReviewImplementationPrompt({
    goal: "Убрать серую заливку диапазона 80–100%: белый фон в карте загрузки сотрудников Ганта и её легенде.",
    reviewRoute: WORKLOAD_WHITE_ROUTE,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20261102-150907-2dd6/gantt-bb-tsvet; codex/20261102-150907-2dd6-tsvet",
    decisions: [{
      title: "Фон загрузки 80–100%",
      optionTitle: "Белый #FFFFFF",
      summary: "Заменить bg-brand-gray/60 на белый фон #FFFFFF только в ветке 80–100% renderHeatmapResourceRow и маркере 80–100% resource-load-map-legend. Сохранить часы, подсказки, границы сетки, пороги, прочие диапазоны и приоритет особых календарных маркеров. Аналитику, CrossProjectWorkload и общие серые цвета не менять.",
      source: "plans/2026-11-02-1900-workload-white.md; src/app/page.tsx renderHeatmapResourceRow и resource-load-map-legend; runtime localhost:3002/gant/p/project-1793618093862-ik2cm/",
      ownerComment: selection.comment,
    }],
    additionalBoundary: "Продуктовый scope: только белый фон диапазона 80–100% в карте сотрудников Ганта и её легенде. Не менять данные, расчёты, остальные виды карт. Не публиковать и не деплоить без отдельной команды.",
  });
}
