import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (relativePath: string) =>
  readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

const expectWiring = (source: string, calls: string[]) => {
  for (const call of calls) {
    expect(source).toContain(call);
  }
};

describe("directed date-range alignment consumers", () => {
  it("routes component-owned ranges through the shared invariant", () => {
    const periodPlanning = readSource("src/app/_components/PeriodPlanningPanel.tsx");
    const crossProjectWorkload = readSource("src/app/_components/CrossProjectWorkload.tsx");
    const timeDoctor = readSource("src/app/_components/TimeImportConnectDialog.tsx");
    const weeklyReport = readSource("src/app/_components/WeeklyReportPanel.tsx");

    expectWiring(periodPlanning, [
      'onChange={(date) => applyCustomDateRangeBoundary("start", date)}',
      'onChange={(date) => applyCustomDateRangeBoundary("end", date)}',
      'onChange={(date) => applyAvailabilityDateRangeBoundary("start", date)}',
      'onChange={(date) => applyAvailabilityDateRangeBoundary("end", date)}',
    ]);
    expect(periodPlanning).not.toContain("onChange={setCustomStartDate}");
    expect(periodPlanning).not.toContain("onChange={setCustomEndDate}");
    expect(periodPlanning).not.toContain("onChange={setDraftStartDate}");
    expect(periodPlanning).not.toContain("onChange={setDraftEndDate}");

    expectWiring(crossProjectWorkload, [
      'onChange={(date) => applyCrossWorkloadDateRangeBoundary("start", date)}',
      'onChange={(date) => applyCrossWorkloadDateRangeBoundary("end", date)}',
    ]);
    expectWiring(timeDoctor, [
      'onChange={value => applyTimeDoctorDateRangeBoundary("start", value)}',
      'onChange={value => applyTimeDoctorDateRangeBoundary("end", value)}',
    ]);
    expectWiring(weeklyReport, [
      'onChange={(date) => applyWeeklyProfileDateRangeBoundary("start", date)}',
      'onChange={(date) => applyWeeklyProfileDateRangeBoundary("end", date)}',
    ]);

    for (const source of [periodPlanning, crossProjectWorkload, timeDoctor, weeklyReport]) {
      expect(source).toContain("alignDateRangeOnBoundaryChange");
    }
  });

  it("routes page-owned ranges through the shared invariant", () => {
    const page = readSource("src/app/page.tsx");

    expectWiring(page, [
      'updateCalendarExceptionDate(resource.id, exception.id, "start", date)',
      'updateCalendarExceptionDate(resource.id, exception.id, "end", date)',
      'applyPaymentReconciliationDateRangeBoundary("start", date)',
      'applyPaymentReconciliationDateRangeBoundary("end", date)',
      'applyTeamIntervalDateRangeBoundary(teamDatePickerOpen, newDate)',
      'onClick={applyProjectToTodayTeamInterval}',
      'onClick: applyProjectToTodayTeamInterval',
      'applyTeamIntervalDateRangeBoundary(teamDatePickerOpen, today)',
      'applyAnalyticsIntervalDateRangeBoundary(analyticsDatePickerOpen, newDate)',
      'applyAnalyticsIntervalDateRangeBoundary(analyticsDatePickerOpen, today)',
    ]);
    expect(page).toContain("alignDateRangeOnBoundaryChange");
    expect(page).not.toContain("onChange={setPaymentReconciliationStartDate}");
    expect(page).not.toContain("onChange={setPaymentReconciliationEndDate}");
  });
});
