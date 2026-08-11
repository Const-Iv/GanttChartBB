import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PmPlanGovernancePanel, {
  resolvePmPlanDraftRange,
} from "@/app/_components/PmPlanGovernancePanel";
import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";

const cycle = (id: string, label: string, startDate: string): ReportingPeriod => ({
  id,
  kind: "cycle",
  label,
  startDate: new Date(startDate),
  endDate: new Date(new Date(startDate).getTime() + 27 * 24 * 60 * 60 * 1000),
  order: 1,
  parentId: null,
});

const snapshot = (reportingPeriods: ReportingPeriod[]): ProjectSnapshot => ({
  projectName: "PM plan calendar QA",
  projectStartDate: new Date("2026-04-01T00:00:00.000Z"),
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [],
});

describe("PmPlanGovernancePanel reporting periods", () => {
  it("serializes a selected day with the canonical project-date anchor", () => {
    expect(resolvePmPlanDraftRange({
      periodKind: "day",
      dayDate: "2026-08-19",
      selectedPeriod: null,
    })).toEqual({
      rangeStart: "2026-08-19T12:00:00.000Z",
      rangeEnd: "2026-08-19T12:00:00.000Z",
    });
  });

  it("renders canonical periods instead of stale snapshot ranges", () => {
    const stalePeriod = cycle("stale-cycle", "Старый 14-дневный цикл", "2026-08-01T00:00:00.000Z");
    const canonicalPeriod = cycle(
      "reporting-cycle-2026-08-19",
      "ОГ 26/27 · 2.2",
      "2026-08-18T21:00:00.000Z",
    );

    const markup = renderToStaticMarkup(
      React.createElement(PmPlanGovernancePanel, {
        snapshot: snapshot([stalePeriod]),
        reportingPeriods: [canonicalPeriod],
      }),
    );

    expect(markup).toContain("ОГ 26/27 · 2.2");
    expect(markup).not.toContain("Старый 14-дневный цикл");
  });
});
