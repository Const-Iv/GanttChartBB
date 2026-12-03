import { expect, it } from "vitest";
import type { Task } from "@/lib/types";
import { parseDateKey } from "./dates";
import { moveTaskSchedule } from "./taskScheduleMove";
const base = { name: "Work", dependencies: [], groupId: "g", parentId: null, isParent: false, isCollapsed: false, level: 0, order: 0, progress: 0 };

it("moves every recorded date including out-of-window work without rounding", () => {
  const task: Task = { ...base, id: "t", status: "todo", startDate: parseDateKey("2026-09-07"), duration: 1,
    work: 1 / 30, plannedDailyHours: { "2026-09-07": 1 / 60, "2026-09-09": 1 / 60 } };
  const moved = moveTaskSchedule(task, parseDateKey("2026-09-14"));
  expect(moved.plannedDailyHours).toEqual({ "2026-09-14": 1 / 60, "2026-09-16": 1 / 60 });
  expect(moved.work).toBe(task.work);
  expect(moveTaskSchedule(moved, task.startDate).plannedDailyHours).toEqual(task.plannedDailyHours);
});

it("keeps completed work and actual dates while moving pending segments", () => {
  const done = { id: "done", startDate: parseDateKey("2026-09-07"), duration: 1, status: "done" as const, loadHours: 1 / 60 };
  const task: Task = { ...base, id: "t", status: "in-progress", progress: 50, startDate: done.startDate, duration: 2,
    actualStart: done.startDate, segments: [done, { ...done, id: "pending", startDate: parseDateKey("2026-09-08"), status: "todo" }],
    plannedDailyHours: { "2026-09-07": 1 / 60, "2026-09-08": 1 / 60 } };
  const moved = moveTaskSchedule(task, parseDateKey("2026-09-14"));
  expect(moved.segments?.find(segment => segment.id === "done")).toEqual(done);
  expect(moved.plannedDailyHours).toEqual({ "2026-09-07": 1 / 60, "2026-09-15": 1 / 60 });
  expect(moved.progress).toBe(50);
  expect(moved.actualStart).toBe(task.actualStart);
  const completed = { ...task, status: "done" as const };
  expect(moveTaskSchedule(completed, parseDateKey("2026-09-21"))).toBe(completed);
});


it("a user date move with current facts carries only remainder and archives the full old allocation", () => {
  const task: Task = { ...base, id: "t", status: "in-progress", work: 10, startDate: parseDateKey("2026-09-07"), duration: 1,
    plannedDailyHours: { "2026-09-07": 10 } };
  const moved = moveTaskSchedule(task, parseDateKey("2026-09-14"), { actualHours: 1 });
  expect(moved.plannedDailyHours).toEqual({ "2026-09-14": 9 });
  expect(moved.work).toBe(10);
  expect(moved.progress).toBe(0);
  expect(moved.planningHistory?.beforeReplan?.plannedDailyHours).toEqual(task.plannedDailyHours);
  expect(moveTaskSchedule(task, parseDateKey("2026-09-14"), { actualHours: 12 })).toBe(task);
  expect(moveTaskSchedule({ ...task, remainingHours: 2 }, parseDateKey("2026-09-14"), { actualHours: 12 }).plannedDailyHours)
    .toEqual({ "2026-09-14": 2 });
});

it("places the first remaining day at the chosen date and preserves dated facts without closed segments", () => {
  const task: Task = { ...base, id: "split", status: "in-progress", work: 7, duration: 3,
    startDate: parseDateKey("2026-12-07"), plannedDailyHours: { "2026-12-07": 3, "2026-12-08": 2, "2026-12-10": 2 } };
  const facts = { actualHours: 3, actualDays: ["2026-12-07"] };
  expect(moveTaskSchedule(task, parseDateKey("2026-12-15"), facts).plannedDailyHours)
    .toEqual({ "2026-12-15": 2, "2026-12-17": 2 });
  expect(moveTaskSchedule(task, parseDateKey("2026-12-07"), facts)).toBe(task);
});
