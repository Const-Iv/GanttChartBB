import { describe, expect, it } from "vitest";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import type { ScenarioLine } from "@/lib/types";
import { applyPeriodQueue, buildPeriodQueues } from "./queueSearch";
import { exactSmallMakespan, type TinyJob } from "./testHelpers/exactSmallSchedule";

const linesFor = (jobs: TinyJob[]): ScenarioLine[] => jobs.map((job, index) => ({
  id: job.id, taskTypeId: "work", units: 1, customHoursPerUnit: job.duration * 8,
  assignments: [{ resourceId: `r${job.resource}` }],
  dependencies: job.predecessors.map(id => ({ predecessorLineId: id, type: "FS", lag: 1 })),
  epicId: `block-${job.id}`, epicName: job.id, epicGroupOrder: 1, epicTypeOrder: index,
}));

const makespan = (lines: ScenarioLine[]) => {
  const result = calculateResourceBasedSchedule(lines, {
    projectStartDate: new Date(2026, 8, 7), taskTypes: [{ id: "work", name: "Work", preferredRoleIds: [], defaultUnits: 1 }],
    workNorms: [], resourceLoads: [], resourceCalendars: [],
    resources: [0, 1, 2].map(i => ({ id: `r${i}`, firstName: "Test", lastName: String(i), roleId: null,
      color: "#000", maxUnits: 40, hourlyRate: 1, isActive: true })),
  });
  const end = result.slots.map(slot => slot.endDate).sort().at(-1);
  if (!end) return 0;
  let days = 0;
  for (const day = new Date("2026-09-07T12:00:00Z"); day <= new Date(`${end}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + 1)) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days += 1;
  }
  return days;
};

describe("period queue search", () => {
  const chain: TinyJob[] = [
    { id: "independent", resource: 0, duration: 2, predecessors: [] },
    { id: "feed", resource: 0, duration: 1, predecessors: [] },
    { id: "tail", resource: 1, duration: 3, predecessors: ["feed"] },
  ];
  it("changes real block scheduling, reaches the independent optimum and preserves inputs", () => {
    const lines = linesFor(chain);
    const original = structuredClone(lines);
    expect(exactSmallMakespan(chain)).toBe(4);
    expect(makespan(lines)).toBe(6);
    const results = buildPeriodQueues({ lines }).map(queue => makespan(queue.id === "current" ? lines : applyPeriodQueue(lines, queue.lineIds)));
    expect(Math.min(...results)).toBe(exactSmallMakespan(chain));
    expect(lines).toEqual(original);
  });
  it.each([
    [{ id: "a", resource: 0, duration: 2, predecessors: [] }, { id: "b", resource: 1, duration: 3, predecessors: [] }],
    [{ id: "a", resource: 0, duration: 1, predecessors: [] }, { id: "b", resource: 1, duration: 2, predecessors: ["a"] }, { id: "c", resource: 2, duration: 1, predecessors: ["b"] }],
    Array.from({ length: 8 }, (_, i) => ({ id: `j${i}`, resource: i % 3, duration: 1, predecessors: [] })),
  ])("matches the exact oracle on the supported small model %#", (...jobs: TinyJob[]) => {
    const lines = linesFor(jobs);
    expect(Math.min(...buildPeriodQueues({ lines }).map(queue => makespan(queue.id === "current" ? lines : applyPeriodQueue(lines, queue.lineIds)))))
      .toBe(exactSmallMakespan(jobs));
  });
  it("is deterministic, includes all work once, and does not reorder a cycle as a purported repair", () => {
    const lines = linesFor(chain);
    expect(buildPeriodQueues({ lines })).toEqual(buildPeriodQueues({ lines }));
    buildPeriodQueues({ lines }).forEach(queue => expect([...queue.lineIds].sort()).toEqual(lines.map(line => line.id).sort()));
    lines[1].dependencies = [{ predecessorLineId: "tail", type: "FS", lag: 0 }];
    expect(buildPeriodQueues({ lines })).toHaveLength(1);
    expect(() => applyPeriodQueue(lines, ["feed", "feed", "tail"])).toThrow(/each movable/);
  });
});
