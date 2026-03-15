import { describe, expect, it } from "vitest";

import type { WeeklyReportProfile } from "@/lib/types";
import { syncProjectStartDateDefaults } from "@/lib/projectStartDateSync";

const createWeeklyProfile = (kickoffDate: Date | null): WeeklyReportProfile => ({
  id: "weekly-default",
  kickoffDate,
  finishLabel: "Готовность проекта",
  deadlineDate: null,
  overallProgressLabel: "Реализовано по проекту",
  projectManagerName: "",
  idealConceptLabel: "ИК",
  idealConceptUrl: "",
  projectLinkLabel: "Проект",
  projectLinkUrl: "",
});

describe("syncProjectStartDateDefaults", () => {
  it("moves default-like dependent fields together with the new project start date", () => {
    const previousProjectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const nextProjectStartDate = new Date("2026-03-20T00:00:00.000Z");
    const projectDeadlineDate = new Date("2026-03-30T00:00:00.000Z");

    const result = syncProjectStartDateDefaults({
      previousProjectStartDate,
      nextProjectStartDate,
      projectDeadlineDate,
      weeklyProfile: createWeeklyProfile(previousProjectStartDate),
      teamIntervalStart: new Date(previousProjectStartDate),
      analyticsIntervalStart: new Date(previousProjectStartDate),
      analyticsIntervalEnd: new Date("2026-03-25T00:00:00.000Z"),
      analyticsIntervalIsDefault: true,
    });

    expect(result.weeklyProfile?.kickoffDate?.toISOString()).toBe(nextProjectStartDate.toISOString());
    expect(result.teamIntervalStart?.toISOString()).toBe(nextProjectStartDate.toISOString());
    expect(result.analyticsIntervalStart?.toISOString()).toBe(nextProjectStartDate.toISOString());
    expect(result.analyticsIntervalEnd?.toISOString()).toBe(projectDeadlineDate.toISOString());
  });

  it("treats null kickoffDate as default-like and falls back analytics end to the new start when deadline is absent", () => {
    const previousProjectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const nextProjectStartDate = new Date("2026-03-18T00:00:00.000Z");

    const result = syncProjectStartDateDefaults({
      previousProjectStartDate,
      nextProjectStartDate,
      projectDeadlineDate: null,
      weeklyProfile: createWeeklyProfile(null),
      teamIntervalStart: new Date("2026-03-14T00:00:00.000Z"),
      analyticsIntervalStart: null,
      analyticsIntervalEnd: null,
      analyticsIntervalIsDefault: true,
    });

    expect(result.weeklyProfile?.kickoffDate?.toISOString()).toBe(nextProjectStartDate.toISOString());
    expect(result.teamIntervalStart?.toISOString()).toBe("2026-03-14T00:00:00.000Z");
    expect(result.analyticsIntervalStart?.toISOString()).toBe(nextProjectStartDate.toISOString());
    expect(result.analyticsIntervalEnd?.toISOString()).toBe(nextProjectStartDate.toISOString());
  });

  it("preserves custom dependent values when they are no longer in the default state", () => {
    const previousProjectStartDate = new Date("2026-03-10T00:00:00.000Z");
    const nextProjectStartDate = new Date("2026-03-20T00:00:00.000Z");
    const customKickoffDate = new Date("2026-03-05T00:00:00.000Z");
    const customTeamStart = new Date("2026-03-07T00:00:00.000Z");
    const customAnalyticsStart = new Date("2026-03-08T00:00:00.000Z");
    const customAnalyticsEnd = new Date("2026-03-28T00:00:00.000Z");

    const result = syncProjectStartDateDefaults({
      previousProjectStartDate,
      nextProjectStartDate,
      projectDeadlineDate: new Date("2026-03-30T00:00:00.000Z"),
      weeklyProfile: createWeeklyProfile(customKickoffDate),
      teamIntervalStart: customTeamStart,
      analyticsIntervalStart: customAnalyticsStart,
      analyticsIntervalEnd: customAnalyticsEnd,
      analyticsIntervalIsDefault: false,
    });

    expect(result.weeklyProfile?.kickoffDate?.toISOString()).toBe(customKickoffDate.toISOString());
    expect(result.teamIntervalStart?.toISOString()).toBe(customTeamStart.toISOString());
    expect(result.analyticsIntervalStart?.toISOString()).toBe(customAnalyticsStart.toISOString());
    expect(result.analyticsIntervalEnd?.toISOString()).toBe(customAnalyticsEnd.toISOString());
  });
});
