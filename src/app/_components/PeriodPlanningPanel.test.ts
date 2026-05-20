import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PeriodPlanningPanel from "@/app/_components/PeriodPlanningPanel";
import type { ProjectSnapshot } from "@/lib/types";

const buildSnapshot = (): ProjectSnapshot => ({
  projectName: "QA Period Planning",
  projectStartDate: new Date(2026, 4, 18),
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: null,
      color: "#000000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [],
});

describe("PeriodPlanningPanel availability layout", () => {
  it("keeps absence controls in one compact row and renders an empty table row", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPanel, {
        snapshot: buildSnapshot(),
        onSnapshotApplied: () => undefined,
      })
    );

    expect(markup).toContain('data-testid="period-planning-absence-form"');
    expect(markup).toContain("xl:grid-cols-[minmax(180px,1.5fr)_minmax(120px,0.8fr)_minmax(132px,0.7fr)_minmax(132px,0.7fr)_auto]");
    expect(markup).toContain('data-testid="period-planning-absence-empty-row"');
    expect(markup).toContain("Пока нет draft-отсутствий.");
  });
});
