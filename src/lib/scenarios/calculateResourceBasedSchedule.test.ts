import { describe, it, expect } from "vitest";
import type { Resource, ResourceCalendar, ResourceLoadEntry, ScenarioLine, TaskType, WorkNorm } from "@/lib/types";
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

  it.each([1, 2, 3])("enforces inclusive daily WIP %s even for short completed blocks", limit => {
    const schedule = calculateResourceBasedSchedule([{ id: "daily-wip", taskTypeId: "tt-1", units: 7,
      customHoursPerUnit: 1, epicId: "epic", assignments: [{ resourceId: "res-1" }], dependencies: [] }], {
      projectStartDate: new Date(2026, 0, 5), taskTypes, workNorms, resources: [baseResource],
      resourceLoads: [], resourceCalendars: [], schedulingPolicy: { activeBlockLimitPerResource: limit },
    });
    expect(schedule.slots).toHaveLength(7);
    const blocksByDay = new Map<string, Set<number>>();
    for (const slot of schedule.slots) for (const [day, hours] of Object.entries(slot.hoursPerDay)) {
      if (hours <= 0) continue;
      const blocks = blocksByDay.get(day) ?? new Set<number>();
      blocks.add(slot.unitIndex);
      blocksByDay.set(day, blocks);
    }
    expect(Math.max(...[...blocksByDay.values()].map(blocks => blocks.size))).toBeLessThanOrEqual(limit);
    expect(schedule.slots.reduce((sum, slot) => sum + slot.totalHours, 0)).toBe(7);
  });

  it("учитывает изменение weeklyHours по дате (resourceLoads) при распределении по дням", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceLoads: ResourceLoadEntry[] = [
      { id: "load-1", resourceId: "res-1", effectiveDate: new Date(2026, 0, 6), maxUnits: 20 }, // from Tue: 4h/day
    ];
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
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

  it("вычитает админку из мощности сценария, не создавая отдельный slot", () => {
    const projectStartDate = new Date(2026, 0, 5);
    const schedule = calculateResourceBasedSchedule(
      [{
        id: "l-admin-capacity",
        taskTypeId: "tt-1",
        units: 1,
        customHoursPerUnit: 12,
        assignments: [{ resourceId: "res-1" }],
        dependencies: [],
      }],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource],
        resourceLoads: [],
        resourceCalendars: [{
          resourceId: "res-1",
          workingDays: [1, 2, 3, 4, 5],
          workingHoursPerDay: 8,
          exceptions: [],
        }],
        administrativeWorkloadNorms: [{
          id: "admin-norm-1",
          resourceId: "res-1",
          effectiveDate: projectStartDate,
          mode: "hours",
          capacityPercent: 0,
          fixedWeeklyHours: 10,
          dailyHoursPerWorkingDay: 0,
          weeklyCategoryHours: 0,
          otherWeeklyHours: 0,
        }],
      }
    );

    expect(schedule.slots).toHaveLength(1);
    expect(schedule.slots[0].hoursPerDay).toEqual({
      "2026-01-05": 6,
      "2026-01-06": 6,
    });
    expect(schedule.slots[0].endDate).toBe("2026-01-06");
  });

  it("пропускает исключения календаря (vacation) и переносит работу на следующий рабочий день", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceLoads: ResourceLoadEntry[] = [
      { id: "load-2", resourceId: "res-1", effectiveDate: new Date(2026, 0, 6), maxUnits: 20 }, // from Tue: 4h/day
    ];
    const resourceCalendars: ResourceCalendar[] = [
      {
        resourceId: "res-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [
          {
            id: "exc-1",
            startDate: new Date(2026, 0, 6),
            endDate: new Date(2026, 0, 6),
            type: "vacation",
          },
        ], // Tue is off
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

  it("разрешает FS с lag=0 в тот же день при наличии свободного времени", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 4,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
        {
          id: "l-2",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 4,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [{ predecessorLineId: "l-1", type: "FS", lag: 0 }],
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource],
        resourceLoads: [],
        resourceCalendars,
      }
    );

    expect(schedule.slots).toHaveLength(2);
    const slot1 = schedule.slots.find(s => s.lineId === "l-1");
    const slot2 = schedule.slots.find(s => s.lineId === "l-2");
    expect(slot1?.startDate).toBe("2026-01-05");
    expect(slot1?.endDate).toBe("2026-01-05");
    expect(slot2?.startDate).toBe("2026-01-05");
    expect(slot2?.endDate).toBe("2026-01-05");
  });

  it("переносит FS с lag=0 на следующий день при отсутствии свободных часов", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 6,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
        {
          id: "l-2",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 4,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [{ predecessorLineId: "l-1", type: "FS", lag: 0 }],
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource],
        resourceLoads: [],
        resourceCalendars,
      }
    );

    expect(schedule.slots).toHaveLength(2);
    const slot1 = schedule.slots.find(s => s.lineId === "l-1");
    const slot2 = schedule.slots.find(s => s.lineId === "l-2");
    expect(slot1?.startDate).toBe("2026-01-05");
    expect(slot1?.endDate).toBe("2026-01-05");
    expect(slot2?.startDate).toBe("2026-01-06");
    expect(slot2?.endDate).toBe("2026-01-06");
  });

  it("для FS с lag=1 стартует на следующий рабочий день после дня завершения predecessor", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 4,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
        {
          id: "l-2",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 2,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [{ predecessorLineId: "l-1", type: "FS", lag: 1 }],
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource],
        resourceLoads: [],
        resourceCalendars,
      }
    );

    expect(schedule.slots).toHaveLength(2);
    const slot1 = schedule.slots.find(s => s.lineId === "l-1");
    const slot2 = schedule.slots.find(s => s.lineId === "l-2");
    expect(slot1?.endDate).toBe("2026-01-05");
    expect(slot2?.startDate).toBe("2026-01-06");
  });

  it("не ставит следующую независимую задачу на тот же день при нехватке дневной загрузки ресурса", () => {
    const projectStartDate = new Date(2026, 1, 2); // 2026-02-02 (Mon)
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    ];
    const resourceLoads: ResourceLoadEntry[] = [
      { id: "load-3", resourceId: "res-1", effectiveDate: new Date(2026, 1, 2), maxUnits: 10 }, // 2h/day
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 3,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
        {
          id: "l-2",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 3,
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

    expect(schedule.slots).toHaveLength(2);
    const slot1 = schedule.slots.find(s => s.lineId === "l-1");
    const slot2 = schedule.slots.find(s => s.lineId === "l-2");
    expect(slot1?.startDate).toBe("2026-02-02");
    expect(slot1?.endDate).toBe("2026-02-03");
    expect(slot2?.startDate).toBe("2026-02-03");
    expect(slot2?.endDate).toBe("2026-02-04");
  });

  it("плотно упаковывает малые нормативные задачи в день и переносит остаток на следующий рабочий день", () => {
    const projectStartDate = new Date(2026, 1, 2); // 2026-02-02 (Mon)
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    ];
    const resourceLoads: ResourceLoadEntry[] = [
      { id: "load-4", resourceId: "res-1", effectiveDate: new Date(2026, 1, 2), maxUnits: 10 }, // 2h/day
    ];
    const workNormsWithUnitCount: WorkNorm[] = [
      { id: "wn-1", taskTypeId: "tt-1", unitCount: 10, unitName: "мин видео", minutesPerUnit: 2 }, // 0.333ч на задачу
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "l-1",
          taskTypeId: "tt-1",
          units: 5, // 1.666ч
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
        {
          id: "l-2",
          taskTypeId: "tt-1",
          units: 2, // 0.666ч
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms: workNormsWithUnitCount,
        resources: [baseResource],
        resourceLoads,
        resourceCalendars,
      }
    );

    expect(schedule.slots).toHaveLength(7);

    const line1Slots = schedule.slots.filter(s => s.lineId === "l-1");
    expect(line1Slots).toHaveLength(5);
    line1Slots.forEach(slot => {
      expect(slot.startDate).toBe("2026-02-02");
      expect(slot.endDate).toBe("2026-02-02");
    });

    const line2Unit1 = schedule.slots.find(s => s.lineId === "l-2" && s.unitIndex === 0);
    const line2Unit2 = schedule.slots.find(s => s.lineId === "l-2" && s.unitIndex === 1);
    expect(line2Unit1?.startDate).toBe("2026-02-02");
    expect(line2Unit1?.endDate).toBe("2026-02-02");
    expect(line2Unit2?.startDate).toBe("2026-02-03");
    expect(line2Unit2?.endDate).toBe("2026-02-03");
  });

  it("может начать следующий номер эпика, если текущий номер ждёт другого исполнителя", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const reviewerResource: Resource = {
      ...baseResource,
      id: "res-2",
      firstName: "Reviewer",
      maxUnits: 5, // 1h/day for Mon-Fri
    };
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
      { resourceId: "res-2", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 1, exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "line-brief",
          taskTypeId: "tt-1",
          units: 2,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
          epicId: "epic-video",
          epicName: "Видео урок",
          epicGroupId: "group-1",
          epicGroupName: "Курс № 1.1",
          epicGroupOrder: 0,
          epicTypeOrder: 0,
        },
        {
          id: "line-review",
          taskTypeId: "tt-1",
          units: 2,
          customHoursPerUnit: 2,
          assignments: [{ resourceId: "res-2" }],
          dependencies: [{ predecessorLineId: "line-brief", type: "FS", lag: 0 }],
          epicId: "epic-video",
          epicName: "Видео урок",
          epicGroupId: "group-1",
          epicGroupName: "Курс № 1.1",
          epicGroupOrder: 0,
          epicTypeOrder: 0,
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [baseResource, reviewerResource],
        resourceLoads: [],
        resourceCalendars,
      }
    );

    const firstReview = schedule.slots.find(slot => slot.lineId === "line-review" && slot.unitIndex === 0);
    const secondBrief = schedule.slots.find(slot => slot.lineId === "line-brief" && slot.unitIndex === 1);

    expect(firstReview?.endDate).toBe("2026-01-06");
    expect(secondBrief?.startDate).toBe("2026-01-05");
  });

  it("закрывает готовую работу в активном уроке перед открытием нового урока", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resource: Resource = {
      ...baseResource,
      maxUnits: 5, // 1h/day for Mon-Fri
    };
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 1, exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "line-active",
          taskTypeId: "tt-1",
          units: 2,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
          epicId: "epic-active",
          epicName: "Видео урок № 1.1",
          epicGroupId: "group-1",
          epicGroupName: "Курс № 1.1",
          epicGroupOrder: 0,
          epicTypeOrder: 0,
        },
        {
          id: "line-new",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
          epicId: "epic-new",
          epicName: "Видео урок № 1.2",
          epicGroupId: "group-1",
          epicGroupName: "Курс № 1.1",
          epicGroupOrder: 0,
          epicTypeOrder: 1,
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [resource],
        resourceLoads: [],
        resourceCalendars,
      }
    );

    const activeSecondUnit = schedule.slots.find(slot => slot.lineId === "line-active" && slot.unitIndex === 1);
    const newLesson = schedule.slots.find(slot => slot.lineId === "line-new" && slot.unitIndex === 0);

    expect(activeSecondUnit?.startDate).toBe("2026-01-06");
    expect(newLesson?.startDate).toBe("2026-01-07");
  });

  it("не открывает шестой активный урок для сотрудника до закрытия одного из пяти начатых", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const reviewerResource: Resource = {
      ...baseResource,
      id: "res-2",
      firstName: "Reviewer",
      maxUnits: 40,
    };
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
      { resourceId: "res-2", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] },
    ];
    const lines: ScenarioLine[] = Array.from({ length: 6 }, (_, index) => {
      const lessonNumber = index + 1;
      const epicId = `epic-${lessonNumber}`;
      const groupName = `Курс № 1.${lessonNumber}`;
      return [
        {
          id: `line-start-${lessonNumber}`,
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
          epicId,
          epicName: `Видео урок № 1.${lessonNumber}`,
          epicGroupId: `group-${lessonNumber}`,
          epicGroupName: groupName,
          epicGroupOrder: index,
          epicTypeOrder: 0,
        },
        {
          id: `line-review-${lessonNumber}`,
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 16,
          assignments: [{ resourceId: "res-2" }],
          dependencies: [{ predecessorLineId: `line-start-${lessonNumber}`, type: "FS" as const, lag: 0 }],
          epicId,
          epicName: `Видео урок № 1.${lessonNumber}`,
          epicGroupId: `group-${lessonNumber}`,
          epicGroupName: groupName,
          epicGroupOrder: index,
          epicTypeOrder: 0,
        },
        {
          id: `line-finish-${lessonNumber}`,
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [{ predecessorLineId: `line-review-${lessonNumber}`, type: "FS" as const, lag: 0 }],
          epicId,
          epicName: `Видео урок № 1.${lessonNumber}`,
          epicGroupId: `group-${lessonNumber}`,
          epicGroupName: groupName,
          epicGroupOrder: index,
          epicTypeOrder: 0,
        },
      ];
    }).flat();

    const schedule = calculateResourceBasedSchedule(lines, {
      projectStartDate,
      taskTypes,
      workNorms,
      resources: [baseResource, reviewerResource],
      resourceLoads: [],
      resourceCalendars,
    });

    const firstFinishIndex = schedule.slots.findIndex((slot) => slot.lineId === "line-finish-1");
    const sixthStartIndex = schedule.slots.findIndex((slot) => slot.lineId === "line-start-6");
    const sixthStart = schedule.slots.find((slot) => slot.lineId === "line-start-6");

    expect(firstFinishIndex).toBeGreaterThanOrEqual(0);
    expect(sixthStartIndex).toBeGreaterThan(firstFinishIndex);
    expect(sixthStart?.startDate).not.toBe("2026-01-05");
  });

  it("сначала планирует более раннюю группу эпиков, даже если строки пришли в обратном порядке", () => {
    const projectStartDate = new Date(2026, 0, 5); // 2026-01-05 (Mon)
    const resource: Resource = {
      ...baseResource,
      maxUnits: 5, // 1h/day for Mon-Fri
    };
    const resourceCalendars: ResourceCalendar[] = [
      { resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 1, exceptions: [] },
    ];

    const schedule = calculateResourceBasedSchedule(
      [
        {
          id: "line-group-2",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
          epicId: "epic-group-2",
          epicName: "Видео урок",
          epicGroupId: "group-2",
          epicGroupName: "Курс № 1.2",
          epicGroupOrder: 1,
          epicTypeOrder: 0,
        },
        {
          id: "line-group-1",
          taskTypeId: "tt-1",
          units: 1,
          customHoursPerUnit: 1,
          assignments: [{ resourceId: "res-1" }],
          dependencies: [],
          epicId: "epic-group-1",
          epicName: "Видео урок",
          epicGroupId: "group-1",
          epicGroupName: "Курс № 1.1",
          epicGroupOrder: 0,
          epicTypeOrder: 0,
        },
      ],
      {
        projectStartDate,
        taskTypes,
        workNorms,
        resources: [resource],
        resourceLoads: [],
        resourceCalendars,
      }
    );

    const firstGroupSlot = schedule.slots.find(slot => slot.lineId === "line-group-1");
    const secondGroupSlot = schedule.slots.find(slot => slot.lineId === "line-group-2");

    expect(firstGroupSlot?.startDate).toBe("2026-01-05");
    expect(secondGroupSlot?.startDate).toBe("2026-01-06");
  });
});
