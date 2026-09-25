import {
  cloneWorkspaceScenarioState,
  createWorkspaceStoreState,
  type WorkspaceCommand,
  type WorkspaceStoreState,
} from "@/lib/workspace-store/model";
import actualStatus from "../../../backend/src/lib/taskActualStatus";

export const applyWorkspaceCommand = (
  state: WorkspaceStoreState,
  command: WorkspaceCommand
): WorkspaceStoreState => {
  switch (command.type) {
    case "hydrate":
      return createWorkspaceStoreState({
        domain: command.state.domain,
        view: command.state.view,
        scenario: cloneWorkspaceScenarioState(command.state.scenario),
      });
    case "update-domain":
      return {
        ...state,
        domain: actualStatus.reconcileWrittenActualStatus(state.domain, command.updater(state.domain)),
      };
    case "update-view":
      return {
        ...state,
        view: command.updater(state.view),
      };
    case "update-scenario":
      return {
        ...state,
        scenario: command.updater(state.scenario),
      };
    default:
      return state;
  }
};

export const workspaceStoreReducer = (
  state: WorkspaceStoreState,
  command: WorkspaceCommand
) => applyWorkspaceCommand(state, command);
