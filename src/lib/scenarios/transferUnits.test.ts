import { describe, expect, it } from "vitest";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { ScenarioCalculatedSlot } from "@/lib/types";
import {
  buildScenarioTransferTaskWindow,
  buildScenarioTransferDailyLoad,
  resolveScenarioTransferAssignmentUnits,
  resolveScenarioTransferResourceId,
} from "@/lib/scenarios/transferUnits";

const baseSlot = (hoursPerDay: Record<string, number>): ScenarioCalculatedSlot => ({
  lineId: "line-1",
  unitIndex: 0,
  resourceId: "res-1",
  startDate: "2026-03-09",
  endDate: "2026-03-12",
  hoursPerDay,
  totalHours: Object.values(hoursPerDay).reduce((sum, value) => sum + value, 0),
});

describe("resolveScenarioTransferAssignmentUnits", () => {
  it("returns fallback when slot is missing", () => {
    expect(resolveScenarioTransferAssignmentUnits(null, 4, 100)).toBe(100);
  });

  it("derives units from first day slot load and resource daily capacity", () => {
    const slot = baseSlot({
      "2026-03-09": 0.5,
      "2026-03-10": 1,
      "2026-03-11": 1.5,
      "2026-03-12": 1,
    });

    expect(resolveScenarioTransferAssignmentUnits(slot, 4, 100)).toBe(12.5);
  });

  it("uses first day even when later days have higher load", () => {
    const slot = baseSlot({
      "2026-03-09": 0.5,
      "2026-03-10": 3.5,
    });

    expect(resolveScenarioTransferAssignmentUnits(slot, 4, 100)).toBe(12.5);
  });

  it("clamps to valid units range", () => {
    const tinySlot = baseSlot({ "2026-03-09": 0.001 });
    const hugeSlot = baseSlot({ "2026-03-09": 10 });

    expect(resolveScenarioTransferAssignmentUnits(tinySlot, 8, 100)).toBe(1);
    expect(resolveScenarioTransferAssignmentUnits(hugeSlot, 4, 100)).toBe(100);
  });
});

describe("buildScenarioTransferDailyLoad", () => {
  it("returns undefined when slot is missing", () => {
    expect(buildScenarioTransferDailyLoad(null)).toBeUndefined();
  });

  it("builds normalized date->hours map in chronological order", () => {
    const slot = baseSlot({
      "2026-03-11": 1.5,
      "2026-03-09": 0.5,
      "2026-03-10": 1,
    });

    expect(buildScenarioTransferDailyLoad(slot)).toEqual({
      "2026-03-09": 0.5,
      "2026-03-10": 1,
      "2026-03-11": 1.5,
    });
  });
});

describe("buildScenarioTransferTaskWindow", () => {
  it("preserves weekday gaps between slot dates as breakDates", () => {
    const slot = baseSlot({
      "2026-03-09": 1,
      "2026-03-12": 1,
    });

    expect(buildScenarioTransferTaskWindow(slot)).toEqual({
      startDate: parseProjectDateKey("2026-03-09"),
      duration: 2,
      breakDates: ["2026-03-10", "2026-03-11"],
      manualWorkingDates: [],
    });
  });

  it("keeps explicit weekend slot dates as manual working dates", () => {
    const slot = {
      ...baseSlot({
        "2026-03-21": 2,
        "2026-03-23": 2,
      }),
      startDate: "2026-03-21",
      endDate: "2026-03-23",
    };

    expect(buildScenarioTransferTaskWindow(slot)).toEqual({
      startDate: parseProjectDateKey("2026-03-21"),
      duration: 2,
      breakDates: [],
      manualWorkingDates: ["2026-03-21"],
    });
  });
});

describe("resolveScenarioTransferResourceId", () => {
  it("uses constrained slot resource before line fallback", () => {
    const slot = {
      ...baseSlot({ "2026-03-09": 4 }),
      resourceId: "res-from-slot",
    };

    expect(resolveScenarioTransferResourceId(slot, "res-from-line")).toBe("res-from-slot");
  });

  it("falls back to line resource when slot has no resource", () => {
    const slot = {
      ...baseSlot({ "2026-03-09": 4 }),
      resourceId: null,
    };

    expect(resolveScenarioTransferResourceId(slot, "res-from-line")).toBe("res-from-line");
  });
});
