type TaskViewFilterIndicatorInput = {
  allGroupIds: readonly string[];
  selectedGroupIds: readonly string[];
  groupImplicitAll: boolean;
  allResourceIds: readonly string[];
  selectedResourceIds: readonly string[];
  resourceImplicitAll: boolean;
  includeUnassigned: boolean;
  showCompleted: boolean;
  bypassed: boolean;
};

export type TaskViewFilterIndicator = "none" | "completed" | "filtered";

export function getTaskViewFilterIndicator(input: TaskViewFilterIndicatorInput): TaskViewFilterIndicator {
  if (input.bypassed) return "none";

  if (!input.groupImplicitAll) {
    const selected = new Set(input.selectedGroupIds);
    if (selected.size === 0 || input.allGroupIds.some(id => !selected.has(id))) return "filtered";
  }
  if (!input.resourceImplicitAll) {
    if (!input.includeUnassigned) return "filtered";
    const selected = new Set(input.selectedResourceIds);
    if (input.allResourceIds.some(id => !selected.has(id))) return "filtered";
  }
  return input.showCompleted ? "none" : "completed";
}
