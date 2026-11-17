import {
  cloneWorkspaceScenarioState,
  createWorkspaceStoreState,
  type WorkspaceCommand,
  type WorkspaceStoreState,
} from "@/lib/workspace-store/model";
import actualStatus from "../../../backend/src/lib/taskActualStatus";

// React can replay an action during a transition. Keep its domain identity stable
// so layout effects do not repeatedly invalidate calculations for the same update.
const domainUpdateResults = new WeakMap<WorkspaceCommand,
  WeakMap<WorkspaceStoreState["domain"], WorkspaceStoreState["domain"]>>();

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
    case "update-domain": {
      let results = domainUpdateResults.get(command);
      if (!results) {
        results = new WeakMap();
        domainUpdateResults.set(command, results);
      }
      let domain = results.get(state.domain);
      if (!domain) {
        const nextDomain: WorkspaceStoreState["domain"] = actualStatus.reconcileWrittenActualStatus(
          state.domain, command.updater(state.domain),
        );
        results.set(state.domain, nextDomain);
        domain = nextDomain;
      }
      if (domain === state.domain) return state;
      return {
        ...state,
        domain,
      };
    }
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
