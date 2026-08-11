import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const reportingCalendarPath = fileURLToPath(
  new URL("../../src/lib/reportingCalendar.js", import.meta.url)
);

const inspectCalendarInTimezone = (timezone) => {
  const script = `
    const calendar = require(${JSON.stringify(reportingCalendarPath)});
    const periods = calendar.getReportingPeriodsForYear("2026-04-01");
    const weeks = periods.filter((period) => period.kind === "week");
    const cycles = periods.filter((period) => period.kind === "cycle");
    const quarters = periods.filter((period) => period.kind === "quarter");
    const years = periods.filter((period) => period.kind === "year");
    const startsAtCanonicalWednesdayAnchor = periods.every((period) =>
      calendar.getReportingDayOfWeek(period.startDate) === 3 &&
      period.startDate.getUTCHours() === 12 &&
      period.startDate.getUTCMinutes() === 0 &&
      period.startDate.getUTCSeconds() === 0 &&
      period.startDate.getUTCMilliseconds() === 0
    );
    const cyclesPerQuarter = quarters.map((quarter) =>
      cycles.filter((cycle) => cycle.parentId === quarter.id).length
    );
    process.stdout.write(JSON.stringify({
      counts: {
        weeks: weeks.length,
        cycles: cycles.length,
        quarters: quarters.length,
        years: years.length,
      },
      startsAtCanonicalWednesdayAnchor,
      cyclesPerQuarter,
      cycleRanges: cycles.map((cycle) => [
        calendar.formatDateKey(cycle.startDate),
        calendar.formatDateKey(cycle.endDate),
      ]),
      quarterRanges: quarters.map((quarter) => [
        calendar.formatDateKey(quarter.startDate),
        calendar.formatDateKey(quarter.endDate),
      ]),
      cycle6: {
        id: cycles[5]?.id,
        label: cycles[5]?.label,
        startIso: cycles[5]?.startDate.toISOString(),
        endKey: calendar.formatDateKey(cycles[5]?.endDate),
        startDay: calendar.getReportingDayOfWeek(cycles[5]?.startDate),
        nextDayKey: calendar.formatDateKey(calendar.addCalendarDays(cycles[5]?.startDate, 1)),
      },
      year: {
        startIso: years[0]?.startDate.toISOString(),
        endKey: calendar.formatDateKey(years[0]?.endDate),
      },
    }));
  `;
  const result = spawnSync(process.execPath, ["-e", script], {
    encoding: "utf8",
    env: { TZ: timezone },
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};

describe("canonical reporting calendar", () => {
  it("keeps UTC+3 boundaries identical in every runtime timezone", () => {
    const expected = {
      counts: { weeks: 52, cycles: 13, quarters: 4, years: 1 },
      startsAtCanonicalWednesdayAnchor: true,
      cyclesPerQuarter: [4, 3, 3, 3],
      cycleRanges: [
        ["2026-04-01", "2026-04-28"],
        ["2026-04-29", "2026-05-26"],
        ["2026-05-27", "2026-06-23"],
        ["2026-06-24", "2026-07-21"],
        ["2026-07-22", "2026-08-18"],
        ["2026-08-19", "2026-09-15"],
        ["2026-09-16", "2026-10-13"],
        ["2026-10-14", "2026-11-10"],
        ["2026-11-11", "2026-12-08"],
        ["2026-12-09", "2027-01-05"],
        ["2027-01-06", "2027-02-02"],
        ["2027-02-03", "2027-03-02"],
        ["2027-03-03", "2027-03-30"],
      ],
      quarterRanges: [
        ["2026-04-01", "2026-07-21"],
        ["2026-07-22", "2026-10-13"],
        ["2026-10-14", "2027-01-05"],
        ["2027-01-06", "2027-03-30"],
      ],
      cycle6: {
        id: "reporting-cycle-2026-08-19",
        label: "ОГ 26/27 · 2.2",
        startIso: "2026-08-19T12:00:00.000Z",
        endKey: "2026-09-15",
        startDay: 3,
        nextDayKey: "2026-08-20",
      },
      year: {
        startIso: "2026-04-01T12:00:00.000Z",
        endKey: "2027-03-30",
      },
    };

    assert.deepEqual(inspectCalendarInTimezone("UTC"), expected);
    assert.deepEqual(inspectCalendarInTimezone("Europe/Moscow"), expected);
    assert.deepEqual(inspectCalendarInTimezone("America/Los_Angeles"), expected);
  });
});
