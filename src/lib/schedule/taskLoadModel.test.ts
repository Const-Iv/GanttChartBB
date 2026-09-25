import { describe, expect, it } from "vitest";

import taskLoadModel from "@/lib/schedule/taskLoadModel";

const {
  calculateTaskWorkUnitsFromHours,
  getNormHoursPerUnit,
  resolveDefaultTaskWorkUnits,
  resolveTaskLoadModel,
  distributePlannedHours,
  calculateTaskWorkHoursFromNorm,
  sumDailyHours,
} = taskLoadModel;

describe("taskLoadModel", () => {
  it("keeps manual plans, pinned norms and unresolved source evidence distinct in the shared load", () => {
    const norm = { id: "n", unitCount: 1, minutesPerUnit: 2 };
    const options = { norm, getWorkingDateKeys: () => ["2026-09-09"] };
    const manual = resolveTaskLoadModel({ work: 0.7, workUnits: 1, workPlan: { source: "manual" } }, options);
    expect(manual.totalHours).toBe(0.7);
    expect(manual.dailyHoursByDate).toEqual({ "2026-09-09": 0.7 });
    expect(manual.estimate).toMatchObject({ hours: 0.7, source: "manual", issue: null });
    const pinned = resolveTaskLoadModel({ work: 0.7, workUnits: 1, workPlan: { source: "norm", norm } },
      { ...options, norm: { ...norm, minutesPerUnit: 3 } });
    expect(pinned.totalHours).toBe(1 / 30);
    expect(pinned.estimate).toMatchObject({ hours: 1 / 30, source: "norm", issue: null });
    const unknown = resolveTaskLoadModel({ work: 0.7, workUnits: 1 }, options);
    expect(unknown.estimate).toMatchObject({ hours: 0.7, storedHours: 0.7, source: "stored", issue: null });
    const zero = resolveTaskLoadModel({ work: 0, workPlan: { source: "manual" }, plannedDailyHours: { "2026-09-09": 0.7 } }, options);
    expect(zero.totalHours).toBe(0);
    expect(zero.estimate.hours).toBe(0);
    expect(zero.dailyHoursByDate).toEqual({ "2026-09-09": 0.7 });
  });
  it("preserves source precision and proportional shares even below the old allocation quantum", () => {
    expect(distributePlannedHours(0.0001, [50, 50])).toEqual([0.00005, 0.00005]);
    expect(distributePlannedHours(0.03, [1, 1, 1]).every(value => Math.abs(value - 0.01) < Number.EPSILON)).toBe(true);
    const equalShares = distributePlannedHours(0.3334, [1, 1, 1]);
    expect(equalShares.every(value => Math.abs(value - 0.3334 / 3) < Number.EPSILON)).toBe(true);
    for (let units = 0; units <= 200; units += 1) {
      const allocated = distributePlannedHours(units / 10000, [0, 25, 50, 25]);
      expect(allocated.reduce((sum, value) => sum + value, 0)).toBeCloseTo(units / 10000, 14);
      expect(allocated[0]).toBe(0);
    }
  });
  it("keeps two normative minutes through repeated allocation and a large exact sum", () => {
    const norm = { unitCount: 1, minutesPerUnit: 2 };
    let hours = calculateTaskWorkHoursFromNorm({ workUnits: 1 }, norm);
    expect(hours).toBe(1 / 30);
    for (let pass = 0; pass < 20; pass += 1) {
      const shares = distributePlannedHours(hours, [1, 2, 3, 7]);
      hours = sumDailyHours(Object.fromEntries(shares.map((value, index) => [String(index), value])));
      expect(hours).toBe(1 / 30);
      expect(shares.every(value => value > 0)).toBe(true);
    }
    expect(sumDailyHours(Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [String(i), hours])))).toBe(100);
    const tiny = resolveTaskLoadModel({ workUnits: 0.001 }, { norm, getWorkingDateKeys: () => ["2026-09-09"] });
    expect(tiny.totalHours).toBe(0.002 / 60);
    expect(tiny.dailyHoursByDate["2026-09-09"]).toBe(tiny.totalHours);
  });
  it("preserves a sparse profile already inside the canonical working window", () => {
    const task = {work: 0.6, plannedDailyHours: {"2026-08-19": 0.6, "2026-09-02": 0.0844}};
    const before = structuredClone(task);
    const result = resolveTaskLoadModel(task, {
      getWorkingDateKeys: () => ["2026-08-13", "2026-08-18", "2026-08-19", "2026-09-02"],
    });
    expect(result.dailyHoursByDate).toEqual(task.plannedDailyHours);
    expect(result.overflowHours).toBe(0);
    expect(task).toEqual(before);
  });

  it("preserves every recorded date when the task window is shorter", () => {
    const result = resolveTaskLoadModel({work: 33.7, plannedDailyHours: {"2026-06-01": 1.7, "2026-06-02": 32}}, {
      getWorkingDateKeys: () => ["2026-09-02"],
    });
    expect(result.dailyHoursByDate).toEqual({"2026-06-01": 1.7, "2026-06-02": 32});
    expect(result.overflowHours).toBe(0);
    expect(result.totalHours).toBe(33.7);
  });

  it("does not lose small estimates or repeated fractional allocations", () => {
    const dates = ["2026-09-02", "2026-09-03", "2026-09-04"];
    const tiny = resolveTaskLoadModel({work: 0.03}, {getWorkingDateKeys: () => [dates[0]]});
    expect(tiny.totalHours).toBe(0.03);
    expect(tiny.dailyHoursByDate).toEqual({[dates[0]]: 0.03});
    const distributed = resolveTaskLoadModel({work: 1}, {getWorkingDateKeys: () => dates});
    expect(Object.values(distributed.dailyHoursByDate).reduce((sum, value) => sum + value, 0)).toBe(1);
  });

  it("honors a working-day cap without compacting a valid sparse profile", () => {
    const result = resolveTaskLoadModel({work: 1, plannedDailyHours: {"2026-09-04": 1}}, {
      getWorkingDateKeys: () => ["2026-09-02", "2026-09-03", "2026-09-04"], maxWorkingDays: 2,
    });
    expect(result.dailyHoursByDate).toEqual({});
    expect(result.overflowHours).toBe(1);
  });
  it("uses minutes per task unit without multiplying the catalog default quantity twice", () => {
    const norm = {
      taskTypeId: "type-design",
      unitCount: 10,
      minutesPerUnit: 2,
    };

    expect(getNormHoursPerUnit(norm)).toBe(1 / 30);
    expect(calculateTaskWorkUnitsFromHours(1.5, norm)).toBe(45);
    expect(calculateTaskWorkHoursFromNorm({ workUnits: 10 }, norm)).toBe(1 / 3);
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

  it("reads date-keyed work without changing its dates", () => {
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
      "2026-03-01": 2,
      "2026-03-02": 4,
    });
  });
});
