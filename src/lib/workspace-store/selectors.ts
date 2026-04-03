import type { WorkspaceSelector, WorkspaceStoreState } from "@/lib/workspace-store/model";

export const selectWorkspaceDomain = (state: WorkspaceStoreState) => state.domain;
export const selectWorkspaceView = (state: WorkspaceStoreState) => state.view;
export const selectWorkspaceScenario = (state: WorkspaceStoreState) => state.scenario;

export const selectTasks = (state: WorkspaceStoreState) => state.domain.tasksData;
export const selectTaskById =
  (taskId: string): WorkspaceSelector<WorkspaceStoreState["domain"]["tasksData"][number] | undefined> =>
  (state) =>
    state.domain.tasksData.find((task) => task.id === taskId);

export const selectAssignmentsByTask =
  (taskId: string): WorkspaceSelector<WorkspaceStoreState["domain"]["assignments"]> =>
  (state) =>
    state.domain.assignments.filter((assignment) => assignment.taskId === taskId);

export const selectCurrentViewState = (state: WorkspaceStoreState) => state.view;
export const selectScenarioDraft = (state: WorkspaceStoreState) => state.scenario;
