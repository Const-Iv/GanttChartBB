import { describe, it, expect } from "vitest";
import { createInitialSnapshot, createReportingPeriods } from "./initialState";

describe("createInitialSnapshot", () => {
  it("создает базовые коллекции", () => {
    const snapshot = createInitialSnapshot();

    expect(snapshot.groups.length).toBeGreaterThan(0);
    expect(snapshot.tasksData.length).toBeGreaterThan(0);
    expect(snapshot.roles.length).toBeGreaterThan(0);
    expect(snapshot.resources.length).toBeGreaterThan(0);
  });

  it("задает метаданные проекта", () => {
    const snapshot = createInitialSnapshot();

    expect(snapshot.projectName).toBeTruthy();
    expect(snapshot.projectStartDate instanceof Date).toBe(true);
    expect(snapshot.reportingTimezone).toBe("Indian/Antananarivo");
  });

  it("anchors default reporting periods to the 2026/27 reporting year", () => {
    const year = createReportingPeriods().find((period) => period.kind === "year");

    expect(year?.id).toBe("reporting-year-2026-04-01");
    expect(year?.startDate.toISOString()).toBe("2026-04-01T12:00:00.000Z");
  });
});
