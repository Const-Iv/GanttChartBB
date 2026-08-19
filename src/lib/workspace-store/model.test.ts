import { describe, expect, it } from "vitest";

import {
  createDefaultWorkspaceViewState,
  serializeWorkspaceAutosaveViewState,
  serializeWorkspaceViewState,
} from "@/lib/workspace-store/model";

describe("workspace store model", () => {
  it("freezes autosave activeTab to the loaded baseline while preserving other view state", () => {
    const projectStartDate = new Date("2026-08-18T00:00:00.000Z");
    const viewState = createDefaultWorkspaceViewState(projectStartDate);
    viewState.activeTab = "budget";
    viewState.dictTab = "services";
    viewState.ganttTaskNameWidth = 420;
    viewState.ganttGroupFilterIds = ["group-1", "group-2"];
    viewState.selectedScenarioIds = ["scenario-1"];
    viewState.comparisonExpandedRoleRows = { "role-1": true };

    const fullPersisted = serializeWorkspaceViewState(viewState, projectStartDate);
    const autosavePersisted = serializeWorkspaceAutosaveViewState(viewState, "gantt", projectStartDate);

    expect(fullPersisted.activeTab).toBe("budget");
    expect(autosavePersisted.activeTab).toBe("gantt");
    expect(autosavePersisted.dictTab).toBe("services");
    expect(autosavePersisted.ganttTaskNameWidth).toBe(420);
    expect(autosavePersisted.ganttGroupFilterIds).toEqual(["group-1", "group-2"]);
    expect(autosavePersisted.selectedScenarioIds).toEqual(["scenario-1"]);
    expect(autosavePersisted.comparisonExpandedRoleRows).toEqual({ "role-1": true });
    expect(autosavePersisted).not.toBe(fullPersisted);
  });

  it("falls back to the runtime activeTab when no loaded baseline is available", () => {
    const viewState = createDefaultWorkspaceViewState(new Date("2026-08-18T00:00:00.000Z"));
    viewState.activeTab = "analytics";

    expect(serializeWorkspaceAutosaveViewState(viewState, null).activeTab).toBe("analytics");
    expect(serializeWorkspaceAutosaveViewState(viewState, undefined).activeTab).toBe("analytics");
  });
});
