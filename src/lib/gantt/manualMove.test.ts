import { describe, expect, it, vi } from "vitest";
import type { Task, TaskAssignment, Resource } from "@/lib/types";
import { previewManualMove } from "./manualMove";
import {
  calculateProjectFromSnapshot,
  type ProjectCalculationInputSnapshot,
} from "@/lib/calculation/projectCalculation";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { withWorkingSegments } from "@/lib/schedule/workingSchedule";

const day = (n: number) => "2026-12-" + String(n).padStart(2, "0");
const task = (id: string, n: number, patch: Partial<Task> = {}): Task => ({
  id,
  name: id,
  startDate: parseDateKey(day(n)),
  work: 2,
  duration: 1,
  remainingHours: 2,
  status: "todo",
  groupId: "g",
  parentId: null,
  level: 0,
  order: 0,
  isParent: false,
  isCollapsed: false,
  progress: 0,
  dependencies: [],
  constraintType: "ASAP",
  constraintDate: null,
  plannedDailyHours: { [day(n)]: 2 },
  ...patch,
});
const project = (tasksData: Task[]): ProjectCalculationInputSnapshot => ({
  tasksData,
  planningPolicy: normalizeProjectPlanningPolicy(null),
  projectStartDate: parseDateKey(day(7)),
  groups: [],
  assignments: [],
  resources: [],
  resourceLoads: [],
  resourceCalendars: [],
  administrativeWorkloadNorms: [],
  workNorms: [],
  maxAllocationDays: 180,
  maxLevelingIterations: 5,
  shouldUseLightweightResourceCalcs: false,
});
const resource = (id: string): Resource => ({
  id,
  firstName: id,
  lastName: "",
  isActive: true,
  roleId: null,
  maxUnits: 40,
  hourlyRate: 1,
  color: "#abcd00",
});
const assigned = (taskId: string, resourceId: string, units = 100): TaskAssignment => ({
  taskId,
  resourceId,
  units,
  actualHours: 0,
});

describe("manual task move", () => {
  it("gives the worker and the local preview identical consequences", async () => {
    const input = project([
      task("prep", 11),
      task("mont", 14, { dependencies: [{ predecessorId: "prep", type: "FS", lag: 0 }] }),
    ]);
    const intent = { taskId: "mont", day: day(10) };
    const scope = {
      postMessage: vi.fn(),
      onmessage: undefined as undefined | ((event: { data: unknown }) => void),
    };
    vi.stubGlobal("self", scope);
    try {
      await import("../../workers/manualMove.worker");
      scope.onmessage!({ data: { input: structuredClone(input), intent } });
      expect(scope.postMessage.mock.calls[0][0].options).toEqual(previewManualMove(input, intent));
      scope.onmessage!({ data: { intent: { ...intent, day: day(11) } } });
      expect(scope.postMessage.mock.calls[1][0].options).toEqual(
        previewManualMove(input, { ...intent, day: day(11) }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("automatically places a new task after its saved predecessor until the user moves it", () => {
    const dep = [{ predecessorId: "prep", type: "FS" as const, lag: 1 }];
    const input = project([
      task("prep", 14),
      task("auto", 7, {
        dependencies: dep,
        plannedDailyHours: undefined,
        planningHistory: { version: 1, placement: "automatic" },
      }),
    ]);
    let row = calculateProjectFromSnapshot(input).schedule.scheduledTasks.find((t) => t.id === "auto")!;
    expect(formatDateKey(row.startDate)).toBe(day(15));
    const chosen = previewManualMove(input, { taskId: "auto", day: day(18) })[0].writes[0];
    input.tasksData = [{ ...input.tasksData[0], startDate: parseDateKey(day(10)) }, chosen];
    row = calculateProjectFromSnapshot(input).schedule.scheduledTasks.find((t) => t.id === "auto")!;
    expect(formatDateKey(row.startDate)).toBe(day(18));
  });
  it("keeps the approved period placement of a formerly automatic task", () => {
    const input = project([
      task("prep", 17),
      task("approved", 14, {
        dependencies: [{ predecessorId: "prep", type: "FS", lag: 1 }],
        planningHistory: { version: 1, placement: "automatic", activeFrom: day(14) },
      }),
    ]);
    const { schedule } = calculateProjectFromSnapshot(input);
    const row = schedule.scheduledTasks.find((t) => t.id === "approved")!;
    expect(formatDateKey(row.startDate)).toBe(day(14));
    expect(row.plannedDailyHours).toEqual({ [day(14)]: 2 });
    expect(schedule.forecastStartDays?.approved).toBeDefined();
  });
  it("forecasts the predecessor's required day on either side of the chosen working day", () => {
    const prep = task("prep", 16, { constraintType: "MSO", constraintDate: parseDateKey(day(16)) });
    for (const chosenDay of [14, 16, 18]) {
      const t = task("chosen", chosenDay, {
        manualStartDay: day(chosenDay), dependencies: [{predecessorId: prep.id, type: "FS", lag: 0}],
      });
      const { schedule } = calculateProjectFromSnapshot(project([prep, t]));
      expect(schedule.forecastStartDays?.chosen).toBe(day(16));
      const working = schedule.scheduledTasks.find(row => row.id === t.id)!;
      expect(formatDateKey(working.startDate)).toBe(day(chosenDay));
      expect(working.plannedDailyHours).toEqual({[day(chosenDay)]: 2});
    }
  });
  it("moves the displayed single segment to the selected day when the stored task starts on a weekend", () => {
    const saturday = task("weekend", 5, {
      segments: [{id: "saved", startDate: parseDateKey(day(5)), duration: 1, status: "todo"}],
    });
    expect(withWorkingSegments(saturday)).toBe(saturday);
    const example = task("segment", 5, {
      segments: [{id: "part", startDate: parseDateKey(day(7)), duration: 1, status: "todo", loadHours: 2}],
      plannedDailyHours: { [day(7)]: 2 },
    });
    const input = project([example]);
    input.projectStartDate = parseDateKey(day(4));
    const [option] = previewManualMove(input, {taskId: example.id, day: day(8)});
    expect(option.blocks).toEqual([]);
    const [write] = option.writes;
    expect(formatDateKey(write.startDate)).toBe(day(8));
    expect(formatDateKey(write.segments![0].startDate)).toBe(day(8));
    expect(write.plannedDailyHours).toEqual({[day(8)]: 2});
    expect(write.manualStartDay).toBe(day(8));
  });
  it.each([false, true])(
    "keeps dated fact, historical start and two remaining days with a completed segment = %s",
    (withSegment) => {
      const t = task("mont", 7, {
        status: "in-progress",
        work: 7,
        remainingHours: 4,
        actualStart: parseDateKey(day(7)),
        constraintType: "MSO",
        constraintDate: parseDateKey(day(7)),
        dependencies: [{ predecessorId: "prep", type: "FS", lag: 0 }],
        segments: withSegment
          ? [{ id: "fact", startDate: parseDateKey(day(7)), duration: 1, status: "done", loadHours: 3 }]
          : [],
        plannedDailyHours: { [day(8)]: 2, [day(9)]: 2 },
      });
      const input = project([
        task("prep", 9),
        t,
        task("successor", 8, { dependencies: [{ predecessorId: "mont", type: "SS", lag: 1 }] }),
      ]);
      input.assignments = [{ ...assigned("mont", "owner"), actualHours: 3, actualDaily: { [day(7)]: 3 } }];
      const [option] = previewManualMove(input, { taskId: "mont", day: day(10) });
      expect(option.action).toBe("direct");
      expect(option.blocks).toEqual([]);
      expect(option.warnings.join(" ")).toContain("началась " + day(7));
      expect(option.writes[0].plannedDailyHours).toEqual({ [day(10)]: 2, [day(11)]: 2 });
      expect(option.writes[0].actualStart).toEqual(t.actualStart);
      expect(option.removed).toEqual([]);
    },
  );
  it("honors the fixed dates of other successors when moving preparation earlier", () => {
    const edge = [{ predecessorId: "prep", type: "FS" as const, lag: 0 }];
    const input = project([
      task("prep", 14),
      task("mont", 14, { dependencies: edge }),
      task("other", 8, { dependencies: edge }),
    ]);
    const option = previewManualMove(input, { taskId: "mont", day: day(10) }).find(
      (o) => o.action === "prepare",
    )!;
    expect(option.blocks).toEqual([]);
    expect(option.dates.find((t) => t.id === "prep")?.day).toBe(day(8));
    expect(option.dates.find((t) => t.id === "other")?.day).toBe(day(8));
    expect(option.writes.map((t) => t.id).sort()).toEqual(["mont", "prep"]);
  });
  it("compares the same actor-days including unchanged publication hours across choices", () => {
    const fs = (predecessorId: string) => [{ predecessorId, type: "FS" as const, lag: 0 }];
    const make = (id: string, n: number, h: number, dependencies: Task["dependencies"] = []) =>
      task(id, n, {
        work: h,
        remainingHours: h,
        plannedDailyHours: { [day(n)]: h },
        dependencies,
      });
    const rows = [
      make("mont", 8, 3),
      make("check", 8, 2, fs("mont")),
      make("pub", 15, 1, fs("mont")),
      make("m8", 8, 3),
      make("m9", 9, 3),
      make("c8", 8, 4),
      make("c9", 9, 5),
      make("p15", 15, 3),
      make("p16", 16, 3),
    ];
    const input = project(rows);
    input.resources = ["m", "c", "p"].map(resource);
    input.assignments = rows.map((t) => assigned(t.id, t.id[0]));
    const options = previewManualMove(input, { taskId: "mont", day: day(9) });
    const load = (action: string, id: string, n: number) =>
      options.find((o) => o.action === action)!.loads.find((l) => l.resourceId === id && l.day === day(n));
    expect(load("chain", "p", 15)).toMatchObject({ before: 4, after: 3, capacity: 8 });
    expect(load("chain", "p", 16)).toMatchObject({ before: 3, after: 4, capacity: 8 });
    expect(load("detach", "p", 15)).toMatchObject({ before: 4, after: 4 });
    expect(load("detach", "p", 16)).toMatchObject({ before: 3, after: 3 });
    expect(load("chain", "c", 8)).toMatchObject({ before: 6, after: 4 });
    expect(load("chain", "c", 9)).toMatchObject({ before: 5, after: 7 });
    for (const o of options) {
      expect(load(o.action, "m", 8)).toMatchObject({ before: 6, after: 3 });
      expect(load(o.action, "m", 9)).toMatchObject({ before: 3, after: 6 });
    }
  });
  it("explains both ends of an empty interval and leaves that option unavailable", () => {
    const fs = (predecessorId: string) => [{ predecessorId, type: "FS" as const, lag: 0 }];
    const input = project([
      task("prep", 11),
      task("mont", 9, { dependencies: fs("prep") }),
      task("check", 9, {
        dependencies: fs("mont"),
        constraintType: "MSO",
        constraintDate: parseDateKey(day(9)),
      }),
    ]);
    const options = previewManualMove(input, { taskId: "mont", day: day(10) });
    expect(options.find((o) => o.action === "detach")?.removed).toHaveLength(2);
    const nearest = options.find((o) => o.action === "nearest")!;
    expect(nearest.blocks.map((r) => r.message).join(" ")).toMatch(/prep.*2026-12-11.*check.*2026-12-09/);
    expect(options.find((o) => o.action === "prepare")?.blocks.length).toBeGreaterThan(0);
    expect(options.find((o) => o.action === "chain")?.blocks.length).toBeGreaterThan(0);
  });
  it("keeps ALAP and the accepted nearest day after the predecessor subsequently moves earlier", () => {
    const input = project([
      task("prep", 18),
      task("late", 17, {
        constraintType: "ALAP",
        dependencies: [{ predecessorId: "prep", type: "FS", lag: 0 }],
      }),
    ]);
    const choice = previewManualMove(input, { taskId: "late", day: day(14) }).find(
      (o) => o.action === "nearest",
    )!;
    expect(choice.blocks).toEqual([]);
    expect(choice.writes[0]).toMatchObject({
      manualStartDay: day(18),
      constraintType: "ALAP",
      plannedDailyHours: { [day(18)]: 2 },
    });
    input.tasksData = [task("prep", 15), choice.writes[0]];
    expect(
      formatDateKey(
        calculateProjectFromSnapshot(input).schedule.scheduledTasks.find((t) => t.id === "late")!.startDate,
      ),
    ).toBe(day(18));
  });
  it("removes a historical date only as a separate guarded choice", () => {
    const source = task("legacy", 14, { constraintDate: parseDateKey(day(14)) });
    const input = project([source]);
    expect(previewManualMove(input, { taskId: source.id, day: day(11) })[0].blocks).toHaveLength(1);
    const intent = { taskId: source.id, day: day(14), releaseLegacy: true };
    const release = previewManualMove(input, intent)[0];
    expect(release.writes).toEqual([{ ...source, constraintDate: null }]);
    expect(release.action).toBe("release");
    expect(previewManualMove(project([{ ...source, constraintDate: null }]), intent)[0].writes).toEqual([]);
  });
  it.each([
    ["FS", 0, 8],
    ["FS", 1, 7],
    ["FS", -1, 9],
    ["SS", 0, 10],
    ["SS", 1, 9],
    ["SS", -1, 11],
    ["FF", 0, 9],
    ["FF", 1, 8],
    ["FF", -1, 10],
    ["SF", 0, 14],
    ["SF", 1, 11],
    ["SF", -1, 15],
  ] as const)("%s with lag %i moves preparation to its latest feasible start", (type, lag, expected) => {
    const prep = task("prep", 21, { duration: 3, plannedDailyHours: undefined });
    const mont = task("mont", 21, {
      duration: 2,
      plannedDailyHours: undefined,
      dependencies: [{ predecessorId: "prep", type, lag }],
    });
    const keep = previewManualMove(project([prep, mont]), { taskId: "mont", day: day(10) }).find(
      (o) => o.action === "prepare",
    )!;
    expect(keep.blocks).toEqual([]);
    expect(formatDateKey(keep.writes.find((t) => t.id === "prep")!.startDate)).toBe(day(expected));
    expect(keep.writes.find((t) => t.id === "mont")?.dependencies).toEqual(mont.dependencies);
  });
  it.each(["MFO", "FNET", "FNLT"] as const)(
    "checks entered %s against the last worked day across breaks",
    (type) => {
      const fixed = task("finish", 10, {
        duration: 2,
        plannedDailyHours: undefined,
        breakDates: [day(14)],
        constraintType: type,
        constraintDate: parseDateKey(day(11)),
        constraintMetadata: {
          version: 1,
          kind: "external",
          origin: "constraint_editor",
          reason: "Finish",
          finishDayConvention: "inclusive",
        },
      });
      expect(previewManualMove(project([fixed]), { taskId: "finish", day: day(10) })[0].blocks).toEqual([]);
    },
  );
  it("moves only the selected task when all dependencies remain feasible", () => {
    const input = project([
      task("text", 14),
      task("layout", 16),
      task("publish", 17, {
        dependencies: [
          { predecessorId: "text", type: "FS", lag: 1 },
          { predecessorId: "layout", type: "FS", lag: 1 },
        ],
      }),
    ]);
    const options = previewManualMove(input, { taskId: "text", day: day(15) });
    expect(options.map((o) => o.action)).toEqual(["direct"]);
    expect(options[0].writes.map((t) => t.id)).toEqual(["text"]);
    expect(options[0].dates.find((t) => t.id === "publish")?.day).toBe(day(17));
  });
  it("preserves stored dates and resolves only an actual outgoing conflict", () => {
    const fs = (id: string) => [{ predecessorId: id, type: "FS" as const, lag: 0 }];
    const input = project([
      task("prep", 7),
      task("mont", 8, { dependencies: fs("prep") }),
      task("check", 8, { dependencies: fs("mont") }),
      task("pub", 15, { dependencies: fs("mont") }),
    ]);
    const options = previewManualMove(input, { taskId: "mont", day: day(9) });
    const one = options.find((o) => o.action === "detach")!,
      chain = options.find((o) => o.action === "chain")!;
    expect(one.blocks).toEqual([]);
    expect(chain.blocks).toEqual([]);
    expect(one.removed).toEqual([{ predecessorId: "mont", successorId: "check", type: "FS", lag: 0 }]);
    expect(one.writes.find((t) => t.id === "check")?.dependencies).toEqual([]);
    for (const [option, expected] of [
      [one, [9, 8, 15]],
      [chain, [9, 9, 16]],
    ] as const) {
      const applied = input.tasksData.map((t) => option.writes.find((w) => w.id === t.id) ?? t);
      const schedule = calculateProjectFromSnapshot({ ...input, tasksData: applied }).schedule;
      expect(
        ["mont", "check", "pub"].map((id) =>
          formatDateKey(schedule.scheduledTasks.find((t) => t.id === id)!.startDate),
        ),
      ).toEqual(expected.map(day));
    }
  });
  it("offers a feasible day, exact detachment and earlier preparation", () => {
    const input = project([
      task("prep", 11),
      task("mont", 14, { dependencies: [{ predecessorId: "prep", type: "FS", lag: 0 }] }),
    ]);
    const options = previewManualMove(input, { taskId: "mont", day: day(10) });
    expect(options.map((o) => o.action)).toEqual(["nearest", "detach", "prepare"]);
    expect(options.map((o) => o.blocks)).toEqual([[], [], []]);
    expect(options.map((o) => o.dates.find((t) => t.id === "prep")?.day)).toEqual([
      day(11),
      day(11),
      day(10),
    ]);
    expect(options.map((o) => o.dates.find((t) => t.id === "mont")?.day)).toEqual([
      day(11),
      day(10),
      day(10),
    ]);
    const fixed = project([
      { ...input.tasksData[0], constraintType: "MSO", constraintDate: parseDateKey(day(11)) },
      input.tasksData[1],
    ]);
    expect(
      previewManualMove(fixed, { taskId: "mont", day: day(10) }).find((o) => o.action === "prepare")
        ?.blocks[0].taskId,
    ).toBe("prep");
  });
  it("retains individual day intent at zero net availability and ignores preexisting excess", () => {
    const input = project([
      task("moving", 14, { work: 3, remainingHours: 3, plannedDailyHours: { [day(14)]: 3 } }),
    ]);
    input.resources = ["Anna", "Boris"].map(resource);
    input.assignments = [assigned("moving", "Anna"), assigned("moving", "Boris", 50)];
    input.administrativeWorkloadNorms = [
      {
        id: "fixed",
        resourceId: "Anna",
        effectiveDate: parseDateKey(day(16)),
        mode: "hours",
        fixedWeeklyHours: 40,
        capacityPercent: 0,
        dailyHoursPerWorkingDay: 0,
        weeklyCategoryHours: 0,
        otherWeeklyHours: 0,
      },
    ];
    const [moved] = previewManualMove(input, { taskId: "moving", day: day(16) });
    expect(moved.risks).toMatchObject([{ resourceId: "Anna", day: day(16), after: 2, capacity: 0 }]);
    const result = calculateProjectFromSnapshot({ ...input, tasksData: moved.writes }).plannedResourceLoad;
    expect(result.resourceLoadMap.get("Anna")).toEqual({ [day(16)]: 2 });
    expect(result.resourceLoadMap.get("Boris")).toEqual({ [day(16)]: 1 });
  });
  it.each([14, 50])("counts unique active blocks at the project limit %i", (limit) => {
    const tasks = Array.from({ length: limit + 1 }, (_, i) => [
      task("parent-" + i, 16, { isParent: true }),
      task("leaf-" + i, i ? 16 : 14, { parentId: "parent-" + i, level: 1 }),
    ]).flat();
    const input = project(tasks);
    input.resources = [resource("owner")];
    input.assignments = tasks.filter((t) => !t.isParent).map((t) => assigned(t.id, "owner"));
    input.planningPolicy = { ...input.planningPolicy, activeBlockLimitPerResource: limit };
    const [option] = previewManualMove(input, { taskId: "leaf-0", day: day(16) });
    expect(option.warnings.join(" ")).toContain("открытых блоков " + (limit + 1) + " при лимите " + limit);
  });
  it("shows a changed daily risk and an external block takes precedence", () => {
    const moving = task("moving", 14);
    const fixed = task("other", 16, { work: 8, remainingHours: 8, plannedDailyHours: { [day(16)]: 8 } });
    const input = project([moving, fixed]);
    input.resources = [resource("owner")];
    input.assignments = [assigned("moving", "owner"), assigned("other", "owner")];
    const intent = { taskId: "moving", day: day(16) };
    expect(previewManualMove(input, intent)[0].risks[0].after).toBe(10);
    input.tasksData[1] = { ...fixed, work: 12, remainingHours: 12, plannedDailyHours: { [day(16)]: 12 } };
    expect(previewManualMove(input, intent)[0].risks[0].after).toBe(14);
    input.tasksData[0] = { ...moving, constraintType: "SNET", constraintDate: parseDateKey(day(17)) };
    expect(previewManualMove(input, intent)[0].blocks[0].taskId).toBe("moving");
  });
  it("incremental preview matches full scheduling, including dated loads and sibling block intervals", () => {
    const input = project([
      task("epic", 14, { isParent: true }),
      task("a", 14, { parentId: "epic" }),
      task("b", 16, { parentId: "epic" }),
      task("other", 16),
    ]);
    input.resources = [resource("owner")];
    input.assignments = ["a", "b", "other"].map((id) => assigned(id, "owner"));
    const intent = { taskId: "a", day: day(17) };
    const normal = previewManualMove(input, intent)[0];
    const fast = previewManualMove({ ...input, shouldUseLightweightResourceCalcs: true }, intent)[0];
    expect(fast.dates).toEqual(normal.dates);
    expect(fast.loads).toEqual(normal.loads);
    expect(fast.warnings).toEqual(normal.warnings);
    expect(fast.risks).toEqual(normal.risks);
  });
  it("explains zero or unknown remainder and prevents crossing a recorded workday", () => {
    const zero = task("zero", 14, { status: "in-progress", remainingHours: 0 });
    const unknown = task("unknown", 14, {
      status: "in-progress",
      work: undefined,
      remainingHours: undefined,
      plannedDailyHours: undefined,
    });
    const input = project([zero, unknown]);
    expect(previewManualMove(input, { taskId: "zero", day: day(18) })[0].blocks[0].message).toContain(
      "вся работа выполнена",
    );
    expect(previewManualMove(input, { taskId: "unknown", day: day(18) })[0].blocks[0].message).toContain(
      "уточните",
    );
    input.tasksData = [task("fact", 14, { status: "in-progress", work: 4, remainingHours: 2 })];
    input.assignments = [{ ...assigned("fact", "owner"), actualHours: 2, actualDaily: { [day(14)]: 2 } }];
    expect(previewManualMove(input, { taskId: "fact", day: day(14) })[0].blocks[0].message).toContain(
      "после выполненной работы",
    );
  });
  it("checks external limits independently of the choice", () => {
    const input = project([
      task("external", 16, { constraintType: "SNET", constraintDate: parseDateKey(day(16)) }),
    ]);
    expect(previewManualMove(input, { taskId: "external", day: day(15) })[0].blocks.length).toBeGreaterThan(
      0,
    );
    const [ok] = previewManualMove(input, { taskId: "external", day: day(17) });
    expect(ok.blocks).toEqual([]);
    expect(ok.writes[0].constraintDate).toEqual(parseDateKey(day(16)));
    expect(ok.writes[0].manualStartDay).toBe(day(17));
  });
});
