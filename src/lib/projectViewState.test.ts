import { describe, expect, it } from "vitest";

import {
  applyPersistedProjectCollapseState,
  createDefaultPersistedProjectViewState,
  normalizePersistedProjectViewState,
  reconcilePersistedProjectViewReferences,
  serializeProjectGroupBusinessState,
  serializeProjectTaskBusinessState,
  shouldTabComputePlannedResourceLoad,
} from "@/lib/projectViewState";

describe("projectViewState", () => {
  it("excludes only personal group and top-level epic collapse from business comparisons", () => {
    const expanded = {
      id: "epic-1",
      name: "Epic",
      isParent: true,
      parentId: null,
      isCollapsed: false,
      segments: [{ id: "segment-1", duration: 3 }],
    };
    const collapsed = { ...expanded, isCollapsed: true };

    expect(serializeProjectTaskBusinessState(expanded)).toBe(
      serializeProjectTaskBusinessState(collapsed)
    );
    expect(
      serializeProjectTaskBusinessState({ ...collapsed, name: "Renamed epic" })
    ).not.toBe(serializeProjectTaskBusinessState(collapsed));
    expect(
      serializeProjectTaskBusinessState({ ...expanded, id: "nested", parentId: "epic-1" })
    ).not.toBe(
      serializeProjectTaskBusinessState({ ...collapsed, id: "nested", parentId: "epic-1" })
    );
    expect(serializeProjectGroupBusinessState({ id: "group-1", isCollapsed: false })).toBe(
      serializeProjectGroupBusinessState({ id: "group-1", isCollapsed: true })
    );
    expect(expanded.isCollapsed).toBe(false);
  });

  it("creates defaults tied to project start date", () => {
    const projectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const now = new Date("2026-03-15T12:30:00.000Z");

    const state = createDefaultPersistedProjectViewState(projectStartDate, now);

    expect(state.activeTab).toBe("gantt");
    expect(state.ganttPresentationMode).toBe("grouped");
    expect(state.ganttTimelineScale).toBe("day");
    expect(state.showCriticalPathVisuals).toBe(true);
    expect(state.timelineSortMode).toBe("gantt");
    expect(state.ganttTaskNameWidth).toBe(304);
    expect(state.showDependencyArrows).toBe(false);
    expect(state.teamIntervalStart).toBe(projectStartDate.toISOString());
    expect(state.analyticsIntervalStart).toBe(projectStartDate.toISOString());
    expect(state.teamIntervalEnd).toBe(now.toISOString());
    expect(state.periodReportDay).toBe("2026-03-15");
    expect(state.collapsedGroupIds).toEqual([]);
    expect(state.collapsedTopLevelEpicIds).toEqual([]);
  });

  it("normalizes invalid persisted payload and keeps valid workspace toggles", () => {
    const projectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const now = new Date("2026-03-15T12:30:00.000Z");

    const normalized = normalizePersistedProjectViewState(
      {
        activeTab: "analytics",
        dictTab: "services",
        ganttGroupFilterIds: ["group-1", "", 42],
        collapsedGroupIds: ["group-2", "", 42, "group-2"],
        collapsedTopLevelEpicIds: ["epic-1", null, "epic-1"],
        ganttGroupFilterImplicitAll: false,
        timelineSortMode: "date_desc",
        ganttPresentationMode: "flat",
        ganttTimelineScale: "cycle",
        ganttTaskNameWidth: 520,
        showCriticalPathVisuals: false,
        showDependencyArrows: true,
        showHeatmap: false,
        teamIntervalStart: "broken-date",
        teamIntervalEnd: "2026-03-20T00:00:00.000Z",
        analyticsIntervalEnd: "2026-03-12T00:00:00.000Z",
        comparisonExpandedRoleRows: {
          "scenario-1": true,
          "scenario-2": "invalid",
        },
        tableSorts: {
          budgetAssignments: { key: "date", direction: "desc" },
          customTable: { key: "name", direction: "asc" },
        },
        periodReportKind: "quarter",
        periodReportDay: "2026-03-22",
      },
      projectStartDate,
      now,
    );

    expect(normalized.activeTab).toBe("analytics");
    expect(normalized.dictTab).toBe("services");
    expect(normalized.ganttGroupFilterIds).toEqual(["group-1"]);
    expect(normalized.collapsedGroupIds).toEqual(["group-2"]);
    expect(normalized.collapsedTopLevelEpicIds).toEqual(["epic-1"]);
    expect(normalized.ganttGroupFilterImplicitAll).toBe(false);
    expect(normalized.timelineSortMode).toBe("gantt");
    expect(normalized.ganttPresentationMode).toBe("flat");
    expect(normalized.ganttTimelineScale).toBe("cycle");
    expect(normalized.ganttTaskNameWidth).toBe(520);
    expect(normalized.showCriticalPathVisuals).toBe(false);
    expect(normalized.showDependencyArrows).toBe(true);
    expect(normalized.showHeatmap).toBe(false);
    expect(normalized.teamIntervalStart).toBe(projectStartDate.toISOString());
    expect(normalized.teamIntervalEnd).toBe("2026-03-20T00:00:00.000Z");
    expect(normalized.analyticsIntervalEnd).toBe("2026-03-12T00:00:00.000Z");
    expect(normalized.comparisonExpandedRoleRows).toEqual({ "scenario-1": true });
    expect(normalized.tableSorts.customTable).toEqual({ key: "name", direction: "asc" });
    expect(normalized.periodReportKind).toBe("quarter");
    expect(normalized.periodReportDay).toBe("2026-03-22");
  });

  it("falls back to grouped mode and hidden dependency arrows for invalid persisted toggles", () => {
    const normalized = normalizePersistedProjectViewState({
      ganttPresentationMode: "broken-mode",
      ganttTimelineScale: "broken-scale",
      showDependencyArrows: "yes",
    });

    expect(normalized.ganttPresentationMode).toBe("grouped");
    expect(normalized.ganttTimelineScale).toBe("day");
    expect(normalized.showDependencyArrows).toBe(false);
  });

  it("keeps the administrative catalog tab", () => {
    const normalized = normalizePersistedProjectViewState({ dictTab: "admin" });

    expect(normalized.dictTab).toBe("admin");
  });

  it("overlays personal group and top-level epic collapse without changing nested tasks", () => {
    const snapshot = {
      groups: [
        { id: "group-1", isCollapsed: false },
        { id: "group-2", isCollapsed: true },
      ],
      tasksData: [
        { id: "epic-1", isCollapsed: false, isParent: true, level: 0 },
        { id: "epic-2", isCollapsed: true, isParent: true, level: 0 },
        { id: "nested-1", isCollapsed: true, isParent: true, level: 1 },
      ],
    };

    const overlaid = applyPersistedProjectCollapseState(snapshot, {
      collapsedGroupIds: ["group-1"],
      collapsedTopLevelEpicIds: ["epic-1"],
    });

    expect(overlaid.groups).toEqual([
      { id: "group-1", isCollapsed: true },
      { id: "group-2", isCollapsed: false },
    ]);
    expect(overlaid.tasksData).toEqual([
      { id: "epic-1", isCollapsed: true, isParent: true, level: 0 },
      { id: "epic-2", isCollapsed: false, isParent: true, level: 0 },
      { id: "nested-1", isCollapsed: true, isParent: true, level: 1 },
    ]);
    expect(snapshot.groups[0].isCollapsed).toBe(false);
  });

  it("clamps persisted Gantt task name width to the supported range", () => {
    expect(normalizePersistedProjectViewState({ ganttTaskNameWidth: 120 }).ganttTaskNameWidth).toBe(280);
    expect(normalizePersistedProjectViewState({ ganttTaskNameWidth: 900 }).ganttTaskNameWidth).toBe(560);
    expect(normalizePersistedProjectViewState({ ganttTaskNameWidth: "wide" }).ganttTaskNameWidth).toBe(304);
  });

  it("normalizes legacy tasks tab to gantt", () => {
    const normalized = normalizePersistedProjectViewState({
      activeTab: "tasks",
    });

    expect(normalized.activeTab).toBe("gantt");
  });

  it("treats budget as a planned-load consumer alongside canonical schedule tabs", () => {
    expect(shouldTabComputePlannedResourceLoad("gantt")).toBe(true);
    expect(shouldTabComputePlannedResourceLoad("timeline")).toBe(true);
    expect(shouldTabComputePlannedResourceLoad("budget")).toBe(true);
    expect(shouldTabComputePlannedResourceLoad("analytics")).toBe(true);
    expect(shouldTabComputePlannedResourceLoad("planning")).toBe(false);
  });

  it("clears only missing baseline and scenario view references", () => {
    const state = {
      ...createDefaultPersistedProjectViewState(),
      selectedPlanBaselineId: "missing-baseline",
      selectedScenarioIds: ["scenario-kept", "scenario-missing"],
      comparisonBaselineScenarioId: "scenario-missing",
      comparisonExpandedRoleRows: {
        "scenario-kept": true,
        "scenario-missing": true,
      },
    };

    const reconciled = reconcilePersistedProjectViewReferences(state, {
      planBaselineIds: [],
      scenarioIds: ["scenario-kept"],
    });

    expect(reconciled).toMatchObject({
      selectedPlanBaselineId: "",
      selectedScenarioIds: ["scenario-kept"],
      comparisonBaselineScenarioId: "",
      comparisonExpandedRoleRows: { "scenario-kept": true },
    });
    expect(reconciled.activeTab).toBe(state.activeTab);
    expect(reconciled.analyticsIntervalStart).toBe(state.analyticsIntervalStart);
  });

  it("preserves object identity when every persisted reference exists", () => {
    const state = {
      ...createDefaultPersistedProjectViewState(),
      selectedPlanBaselineId: "baseline-1",
      selectedScenarioIds: ["scenario-1"],
      comparisonBaselineScenarioId: "scenario-1",
      comparisonExpandedRoleRows: { "scenario-1": true },
    };

    expect(
      reconcilePersistedProjectViewReferences(state, {
        planBaselineIds: ["baseline-1"],
        scenarioIds: ["scenario-1"],
      })
    ).toBe(state);
  });
});
