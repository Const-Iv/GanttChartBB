import { describe, expect, it } from "vitest";

import { shouldShowTaskLevelResourceOverload } from "@/lib/gantt/taskLevelOverloadVisibility";

const buildTaskInput = (
  overrides: Partial<Parameters<typeof shouldShowTaskLevelResourceOverload>[0]> = {}
) => ({
  isParent: false,
  status: "todo" as const,
  isMilestone: false,
  progress: 0,
  actualStart: null,
  startDate: new Date("2026-03-11T09:00:00"),
  taskWorkHours: 8,
  ...overrides,
});

describe("shouldShowTaskLevelResourceOverload", () => {
  const today = new Date("2026-03-10T12:00:00");

  it("shows overload only for future todo tasks with real work", () => {
    expect(shouldShowTaskLevelResourceOverload(buildTaskInput(), today)).toBe(true);
  });

  it("hides overload for done tasks", () => {
    expect(
      shouldShowTaskLevelResourceOverload(buildTaskInput({ status: "done" }), today)
    ).toBe(false);
  });

  it("hides overload for in-progress tasks", () => {
    expect(
      shouldShowTaskLevelResourceOverload(buildTaskInput({ status: "in-progress" }), today)
    ).toBe(false);
  });

  it("hides overload for past tasks", () => {
    expect(
      shouldShowTaskLevelResourceOverload(
        buildTaskInput({ startDate: new Date("2026-03-09T09:00:00") }),
        today
      )
    ).toBe(false);
  });

  it("hides overload when the task already has progress or actual start", () => {
    expect(
      shouldShowTaskLevelResourceOverload(buildTaskInput({ progress: 10 }), today)
    ).toBe(false);
    expect(
      shouldShowTaskLevelResourceOverload(
        buildTaskInput({ actualStart: new Date("2026-03-10T09:00:00") }),
        today
      )
    ).toBe(false);
  });

  it("hides overload for milestones and zero-work tasks", () => {
    expect(
      shouldShowTaskLevelResourceOverload(buildTaskInput({ isMilestone: true }), today)
    ).toBe(false);
    expect(
      shouldShowTaskLevelResourceOverload(buildTaskInput({ taskWorkHours: 0 }), today)
    ).toBe(false);
  });
});
