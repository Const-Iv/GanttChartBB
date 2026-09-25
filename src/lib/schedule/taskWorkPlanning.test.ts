import { describe, expect, it } from "vitest";
import type { Task, WorkNorm } from "@/lib/types";
import { resolveTaskWork, setManualTaskPlan, setNormTaskPlan, setTaskRemaining, attributeSegmentActuals, setTaskSegmentPlan } from "./taskWorkPlanning";

const norm = { id: "n", taskTypeId: "check", unitCount: 1, minutesPerUnit: 2 } as WorkNorm;
const task = { id: "t", status: "todo", workUnits: 1, progress: 0 } as Task;
describe("task planning edits", () => {
  it("rejects a total below completed work and edits of overlapping dated segments", () => {
    const done = { id: "done", startDate: new Date("2026-09-07"), duration: 1, status: "done" as const, loadHours: 1 / 30 };
    const source = { ...task, work: 1, segments: [done, { ...done, id: "next", status: "todo" as const }] };
    expect(setManualTaskPlan(source, 1 / 60)).toBe(source);
    expect(setTaskSegmentPlan(source, source.segments, 1, 2)).toBe(source);
  });
  it("counts dated facts once and keeps undated work outside segment totals", () => {
    const segment = { id: "s", startDate: new Date("2026-09-07"), duration: 1, status: "todo" as const };
    const actual = attributeSegmentActuals([segment], [{ taskId: "t", resourceId: "r", units: 100,
      actualHours: 5 / 60, actualDaily: { "2026-09-07": 2 / 60 } }]);
    expect(actual.hoursBySegment.get("s")).toBe(2 / 60);
    expect(actual.unallocatedHours).toBeCloseTo(3 / 60, 15);
  });

  it("uses a segment remainder even before any segment is completed", () => {
    const planned = setNormTaskPlan(task, norm);
    planned.segments = [{ id: "s", startDate: new Date("2026-09-07"), duration: 1, status: "in-progress", loadHours: 1 / 30, remainingHours: 1 / 120 }];
    expect(resolveTaskWork(planned, norm, 1 / 12).remaining.hours).toBe(1 / 120);
  });

  it("a segment plan edit explicitly changes the manual task total and preserves completed history", () => {
    const segments = [{ id: "done", status: "done" as const, duration: 1, startDate: new Date("2026-09-07"), loadHours: 1 / 60 },
      { id: "next", status: "todo" as const, duration: 1, startDate: new Date("2026-09-08"), loadHours: 1 / 60 }];
    const edited = setTaskSegmentPlan({ ...task, segments, plannedDailyHours: { "2026-09-07": 1 / 60, "2026-09-08": 1 / 60 } }, segments, 1, 1 / 120);
    expect(edited.workPlan).toEqual({ source: "manual" });
    expect(edited.work).toBe(1 / 60 + 1 / 120);
    expect(edited.segments?.[0]).toBe(segments[0]);
    expect(edited.plannedDailyHours).toEqual({ "2026-09-07": 1 / 60, "2026-09-08": 1 / 120 });
  });
  it("preserves explicit manual priority until an explicit return to the catalog", () => {
    const manual = setManualTaskPlan(setNormTaskPlan(task, norm), 0.7);
    expect(resolveTaskWork(manual, norm, 0).estimate.hours).toBe(0.7);
    const catalog = setNormTaskPlan(manual, norm);
    expect(catalog.work).toBe(1 / 30);
    expect(catalog.workPlan).toEqual({ source: "norm", norm: { id: "n", unitCount: 1, minutesPerUnit: 2 } });
  });
  it("preserves completed segment records and their exact hours during plan edits", () => {
    const done = { id: "done", status: "done", duration: 1, loadHours: 1 / 3600, startDate: new Date("2026-09-01") } as const;
    const planned = setManualTaskPlan({ ...task, segments: [done, { ...done, id: "pending", status: "todo" }] }, 1 / 30);
    expect(planned.segments?.[0]).toBe(done);
    expect(planned.segments?.[1].loadHours).toBe(1 / 30 - 1 / 3600);
  });
  it("updates only pending dated allocation when a manual total changes", () => {
    const done = { id: "done", status: "done" as const, duration: 1, loadHours: 1 / 60, startDate: new Date("2026-09-07") };
    const source = { ...task, status: "in-progress" as const, segments: [done, { ...done, id: "pending", status: "todo" as const, startDate: new Date("2026-09-08") }],
      plannedDailyHours: { "2026-09-07": 1 / 60, "2026-09-08": 1 / 60 } };
    const planned = setManualTaskPlan(source, 3 / 60);
    expect(planned.plannedDailyHours).toEqual({ "2026-09-07": 1 / 60, "2026-09-08": 3 / 60 - 1 / 60 });
    expect(planned.segments?.[0]).toBe(done);
  });
  it("keeps actual time independent of remaining units, including overruns", () => {
    const started = { ...setNormTaskPlan(task, norm), status: "in-progress" as const };
    expect(resolveTaskWork(started, norm, 5 / 60).remaining.hours).toBeNull();
    const clarified = setTaskRemaining(started, 1, "units");
    expect(resolveTaskWork(clarified, norm, 5 / 60).remaining.hours).toBe(2 / 60);
    expect(resolveTaskWork(clarified, norm, 5 / 60).remaining.forecastHours).toBe(7 / 60);
    expect(clarified.progress).toBe(0);
    expect(clarified.status).toBe("in-progress");
  });
});
