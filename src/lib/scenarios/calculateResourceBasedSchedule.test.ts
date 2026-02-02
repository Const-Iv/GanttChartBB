import { describe, it, expect } from "vitest";
import type { Resource, ResourceCalendar, ResourceLoadEntry, TaskType, WorkNorm } from "@/lib/types";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";

describe("calculateResourceBasedSchedule (resource-based allocation)", () => {
  const taskTypes: TaskType[] = [{ id: "tt-1", name: "TT", preferredRoleIds: ["role-1"], defaultUnits: 0 }];
  const workNorms: WorkNorm[] = [];

  const baseResource: Resource = {
    id: "res-1",
    firstName: "A",
    lastName: "B",
    roleId: "role-1",
    color: "#000000",
    maxUnits: 40, // hours/week (=> 8h/day for Mon-Fri)
    hourlyRate: 10,
    isActive: true,
  };

  it("учитывает изменение weeklyHours по дате (resourceLoads) при распределении по дням", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceLoads: ResourceLoadEntry[] = [
      { resourceId: "res-1", effectiveDate: new Date(2026, 0, 6), maxUnits: 20 }, // from Tue: 4h/day
    ];
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 12, // 12h total in one unit
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource],
        resourceLoads,
        resourceCalendars,
      }
    );

    expect(schedule.slots).toHaveLength(1);
    const slot = schedule.slots[0];
    expect(slot.startDate).toBe("2026-01-05");
    expect(slot.endDate).toBe("2026-01-06");
    expect(slot.hoursPerDay["2026-01-05"]).toBeCloseTo(8, 6);
    expect(slot.hoursPerDay["2026-01-06"]).toBeCloseTo(4, 6);
  });

  it("пропускает исключения календаря (vacation) и переносит работу на следующий рабочий день", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceLoads: ResourceLoadEntry[] = [
      { resourceId: "res-1", effectiveDate: new Date(2026, 0, 6), maxUnits: 20 }, // from Tue: 4h/day
    ];
    const resourceCalendars: ResourceCalendar[] = [
      {
        resourceId: "res-1",
        workingDays: [1, 2, 3, 4, 5],
        exceptions: [{ startDate: new Date(2026, 0, 6), endDate: new Date(2026, 0, 6) }], // Tue is off
      },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 12,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource],
        resourceLoads,
        resourceCalendars,
      }
    );

    expect(schedule.slots).toHaveLength(1);
    const slot = schedule.slots[0];
    expect(slot.startDate).toBe("2026-01-05");
    // 2026-01-06 excluded -> next working day is 2026-01-07
    expect(slot.endDate).toBe("2026-01-07");
    expect(slot.hoursPerDay["2026-01-05"]).toBeCloseTo(8, 6);
    expect(slot.hoursPerDay["2026-01-06"]).toBeUndefined();
    expect(slot.hoursPerDay["2026-01-07"]).toBeCloseTo(4, 6);
  });
});

