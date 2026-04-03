import { describe, expect, it } from "vitest";

import taskLoadModel from "@/lib/schedule/taskLoadModel";

const {
  calculateTaskWorkUnitsFromHours,
  getNormHoursPerUnit,
  resolveDefaultTaskWorkUnits,
  resolveTaskLoadModel,
} = taskLoadModel;

describe("taskLoadModel", () => {
  it("keeps the same normative conversion in both directions", () => {
    const norm = {
      taskTypeId: "type-design",
      unitCount: 10,
      minutesPerUnit: 2,
    };

    expect(getNormHoursPerUnit(norm)).toBeCloseTo(1 / 3, 6);
    expect(calculateTaskWorkUnitsFromHours(1.5, norm)).toBe(4.5);
  });

  it("uses norm unitCount before task type defaultUnits for every entrypoint seam", () => {
    const taskType = { id: "type-design", defaultUnits: 3 };
    const norm = { taskTypeId: "type-design", unitCount: 10, minutesPerUnit: 2 };

    const manualCreateUnits = resolveDefaultTaskWorkUnits(taskType, norm);
    const taskTypeSwitchUnits = resolveDefaultTaskWorkUnits(taskType, norm);
    const scenarioTransferUnits = resolveDefaultTaskWorkUnits(taskType, norm);

    expect(manualCreateUnits).toBe(10);
    expect(taskTypeSwitchUnits).toBe(10);
    expect(scenarioTransferUnits).toBe(10);
  });

  it("remaps stale plannedDailyHours onto the current task window", () => {
    const loadModel = resolveTaskLoadModel(
      {
        taskTypeId: null,
        work: 6,
        startDate: "2026-04-10T00:00:00.000Z",
        duration: 2,
        plannedDailyHours: {
          "2026-03-01": 2,
          "2026-03-02": 4,
        },
      },
      {
        getWorkingDateKeys: () => ["2026-04-10", "2026-04-11"],
      }
    );

    expect(loadModel.source).toBe("plannedDailyHours");
    expect(loadModel.explicitProfile).toBe(true);
    expect(loadModel.dailyHoursByDate).toEqual({
      "2026-04-10": 2,
      "2026-04-11": 4,
    });
  });
});
