import { describe, expect, it } from "vitest";

import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  ScenarioLine,
  TaskType,
} from "@/lib/types";
import { validateSchedule } from "@/lib/scenarios/validateSchedule";

const baseResources: Resource[] = [
  {
    id: "res-1",
    firstName: "A",
    lastName: "B",
    roleId: "role-1",
    color: "#000000",
    maxUnits: 40,
    hourlyRate: 10,
    isActive: true,
  },
];

const baseCalendars: ResourceCalendar[] = [
  { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
];

const baseLoads: ResourceLoadEntry[] = [];
const baseTaskTypes: TaskType[] = [{ id: "tt-1", name: "TT", preferredRoleIds: ["role-1"], defaultUnits: 0 }];

const buildSchedule = (slots: ScenarioCalculatedSlot[]): ScenarioCalculatedSchedule => ({
  calculatedAt: "2026-01-05T00:00:00.000Z",
  inputHash: "hash",
  slots,
  totalDurationDays: 1,
  totalCalendarDays: 1,
  forecastStart: "2026-01-05",
  forecastFinish: "2026-01-05",
});

const buildLines = (lag: number): ScenarioLine[] => [
  {
    id: "l-1",
    taskTypeId: baseTaskTypes[0].id,
    units: 1,
    assignments: [{ resourceId: "res-1" }],
    dependencies: [],
  },
  {
    id: "l-2",
    taskTypeId: baseTaskTypes[0].id,
    units: 1,
    assignments: [{ resourceId: "res-1" }],
    dependencies: [{ predecessorLineId: "l-1", type: "FS", lag }],
  },
];

const baseSlots: ScenarioCalculatedSlot[] = [
  {
    lineId: "l-1",
    unitIndex: 0,
    resourceId: "res-1",
    startDate: "2026-01-05",
    endDate: "2026-01-05",
    hoursPerDay: { "2026-01-05": 4 },
    totalHours: 4,
  },
  {
    lineId: "l-2",
    unitIndex: 0,
    resourceId: "res-1",
    startDate: "2026-01-05",
    endDate: "2026-01-05",
    hoursPerDay: { "2026-01-05": 4 },
    totalHours: 4,
  },
];

describe("validateSchedule FS semantics", () => {
  it("rejects overlapping personal blocks even when daily capacity fits", () => {
    const lines = buildLines(0).map((line, index) => ({ ...line, epicId: `epic-${index}`, dependencies: [] }));
    const result = validateSchedule(buildSchedule(baseSlots), lines, {
      projectStartDate: new Date(2026, 0, 5), resources: baseResources,
      resourceLoads: baseLoads, resourceCalendars: baseCalendars,
      ...{ activeBlockLimitPerResource: 1 },
    });
    expect(result.isValid).toBe(false);
    expect(result.unfixableErrors).toContainEqual(expect.objectContaining({ type: "constraint_violation",
      resourceId: "res-1", message: expect.stringContaining("WIP") }));
  });

  it("accepts same-day start for FS lag=0", () => {
    const result = validateSchedule(buildSchedule(baseSlots), buildLines(0), {
      projectStartDate: new Date(2026, 0, 5),
      resources: baseResources,
      resourceLoads: baseLoads,
      resourceCalendars: baseCalendars,
    });

    expect(result.isValid).toBe(true);
    expect(result.errors.filter(error => error.type === "dependency_violation")).toHaveLength(0);
  });

  it("flags same-day start for FS lag=1", () => {
    const result = validateSchedule(buildSchedule(baseSlots), buildLines(1), {
      projectStartDate: new Date(2026, 0, 5),
      resources: baseResources,
      resourceLoads: baseLoads,
      resourceCalendars: baseCalendars,
    });

    const dependencyErrors = result.errors.filter(error => error.type === "dependency_violation");
    expect(dependencyErrors).toHaveLength(1);
    expect(dependencyErrors[0]?.details.expectedDate).toBe("2026-01-06");
  });
});
