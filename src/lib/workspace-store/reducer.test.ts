import { describe, expect, it } from "vitest";
import { buildProjectOpenPerformanceFixture } from "../../../tests/fixtures/project-open-performance";
import {
  createDefaultWorkspaceScenarioState, createDefaultWorkspaceViewState, createWorkspaceStoreState,
  type WorkspaceCommand,
} from "@/lib/workspace-store/model";
import { applyWorkspaceCommand } from "@/lib/workspace-store/reducer";

const makeState = () => {
  const domain = buildProjectOpenPerformanceFixture();
  return createWorkspaceStoreState({ domain, view: createDefaultWorkspaceViewState(domain.projectStartDate),
    scenario: createDefaultWorkspaceScenarioState(domain.projectStartDate) });
};

describe("workspace reducer replay", () => {
  it("keeps a domain update stable when React rebases the same action on the same input", () => {
    const state = makeState();
    const before = structuredClone(state);
    const command: WorkspaceCommand = { type: "update-domain", updater: previous => ({
      ...previous, resources: previous.resources.map(resource => ({ ...resource, maxUnits: 35 })),
    }) };
    const first = applyWorkspaceCommand(state, command);
    const replay = applyWorkspaceCommand(state, command);
    expect(replay.domain).toBe(first.domain);
    const viewChanged = { ...state, view: { ...state.view, activeTab: "budget" as const } };
    const rebased = applyWorkspaceCommand(viewChanged, command);
    expect(rebased.domain).toBe(first.domain);
    expect(rebased.view).toBe(viewChanged.view);
    expect(state).toEqual(before);
    const renamed = { ...state, domain: { ...state.domain, projectName: "Updated name" } };
    expect(applyWorkspaceCommand(renamed, command).domain.projectName).toBe("Updated name");
  });

  it("keeps actual-status reconciliation stable as part of the replayed domain result", () => {
    const state = makeState();
    const command: WorkspaceCommand = { type: "update-domain", updater: previous => ({ ...previous,
      assignments: previous.assignments.map((row, index) => index === 0 ? { ...row, actualHours: 1 } : row),
    }) };
    const first = applyWorkspaceCommand(state, command);
    const replay = applyWorkspaceCommand(state, command);
    expect(first.domain.tasksData[0].status).toBe("in-progress");
    expect(replay.domain).toBe(first.domain);
  });

  it("retains the state when a domain action makes no change", () => {
    const state = makeState();
    expect(applyWorkspaceCommand(state, { type: "update-domain", updater: previous => previous })).toBe(state);
  });
});
