import { describe, expect, it } from "vitest";

import {
  createDefaultPersistedProjectViewState,
  normalizePersistedProjectViewState,
} from "@/lib/projectViewState";

describe("projectViewState", () => {
  it("creates defaults tied to project start date", () => {
    const projectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const now = new Date("2026-03-15T12:30:00.000Z");

    const state = createDefaultPersistedProjectViewState(projectStartDate, now);

    expect(state.activeTab).toBe("gantt");
    expect(state.ganttPresentationMode).toBe("grouped");
    expect(state.ganttTimelineScale).toBe("day");
    expect(state.showCriticalPathVisuals).toBe(true);
    expect(state.timelineSortMode).toBe("gantt");
    expect(state.showDependencyArrows).toBe(false);
    expect(state.teamIntervalStart).toBe(projectStartDate.toISOString());
    expect(state.analyticsIntervalStart).toBe(projectStartDate.toISOString());
    expect(state.teamIntervalEnd).toBe(now.toISOString());
    expect(state.periodReportDay).toBe("2026-03-15");
  });

  it("normalizes invalid persisted payload and keeps valid workspace toggles", () => {
    const projectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const now = new Date("2026-03-15T12:30:00.000Z");

    const normalized = normalizePersistedProjectViewState(
      {
        activeTab: "analytics",
        dictTab: "services",
        ganttGroupFilterIds: ["group-1", "", 42],
        ganttGroupFilterImplicitAll: false,
        timelineSortMode: "date_desc",
        ganttPresentationMode: "flat",
        ganttTimelineScale: "cycle",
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
    expect(normalized.ganttGroupFilterImplicitAll).toBe(false);
    expect(normalized.timelineSortMode).toBe("gantt");
    expect(normalized.ganttPresentationMode).toBe("flat");
    expect(normalized.ganttTimelineScale).toBe("cycle");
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

  it("normalizes legacy tasks tab to gantt", () => {
    const normalized = normalizePersistedProjectViewState({
      activeTab: "tasks",
    });

    expect(normalized.activeTab).toBe("gantt");
  });
});
