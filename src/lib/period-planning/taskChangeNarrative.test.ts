import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { PeriodExplanationTaskChange } from "./explanationEvidence";
import { buildTaskChangeNarrative, formatNarrativeProfile, narrativeDateList, type TaskChangeNarrativeContext } from "./taskChangeNarrative";

const task = (id = "notification", patch: Partial<Task> = {}): Task => ({ id, name: "Уведомление", startDate: parseProjectDateKey("2026-12-14"),
  duration: 2, status: "todo", dependencies: [], groupId: "g", parentId: null, isParent: false,
  isCollapsed: false, level: 0, order: 0, progress: 0, constraintType: "ASAP", ...patch });
const row = (patch: Partial<PeriodExplanationTaskChange> = {}): PeriodExplanationTaskChange => ({ taskId: "notification", name: "Уведомление",
  resourceIds: ["r"], change: "moved", before: { "2026-12-01": 2, "2026-12-09": 3, "2026-12-16": 3 },
  after: { "2026-12-14": 4, "2026-12-15": 4 }, estimateHours: 8, actualHours: 0, remainingHours: 8, periods: [],
  provenance: "existing_task_author_not_recorded", ...patch });
const context = (tasks: Task[] = [task()], patch: Partial<TaskChangeNarrativeContext> = {}): TaskChangeNarrativeContext => ({
  tasks: new Map(tasks.map(value => [value.id, value])), resources: new Map([["r", "Иван"]]), sourceAvailable: true,
  request: { kind: "custom", range: { kind: "custom", id: "q", label: "Q", startDate: "2026-12-10", endDate: "2027-02-04" },
    freezeBoundary: "2026-12-10", freezeMode: "status", budgetRows: [], availabilityDrafts: [] },
  validation: { version: "period-validator-v8", valid: true, violations: [] }, ...patch });

describe("task change narration", () => {
  it("explains the actual three-date notification example without cutting pre-boundary todo work", () => {
    const result = buildTaskChangeNarrative(row(), context());
    expect(result.before).toEqual(row().before);
    for (const value of ["Работа «Уведомление» раньше занимала 8 ч", "1, 9 и 16 декабря 2026", "Теперь те же 8 ч размещены 14–15 декабря 2026", "Объём сохранён", "работа начинается позже, но заканчивается раньше"]) expect(result.text).toContain(value);
    expect(result.permission).toContain("Предшественников нет");
    expect(result.permission).toContain("ASAP");
    expect(result.verified).toBe(true);
    expect(result.permission).not.toMatch(/потому что|благодаря/);
    expect(result.resourceNames).toEqual(["Иван"]);
  });

  it("compares 2.9h remaining while preserving 5.1h actual and does not mutate profiles", () => {
    const input = row({ actualHours: 5.1, remainingHours: 2.9, before: { "2026-12-01": 5.1, "2026-12-11": 2.9 }, after: { "2026-12-14": 2.9 } });
    const result = buildTaskChangeNarrative(input, context());
    expect(result.before).toEqual({ "2026-12-11": 2.9 });
    expect(input.before["2026-12-01"]).toBe(5.1);
    expect(result.text).toContain("Остаток работы «Уведомление» раньше занимал 2,9 ч");
    expect(result.text).toContain("Теперь те же 2,9 ч");
    expect(result.text).toContain("Объём сохранён");
    expect(result.text).toContain("Выполненный факт 5,1 ч сохранён");
    expect(result.text).not.toContain("объём изменился");
  });

  it("uses range start when freeze boundary is absent", () => {
    const setup = context();
    setup.request = { ...setup.request, freezeBoundary: "" };
    const input = row({ actualHours: 5.1, remainingHours: 2.9, before: { "2026-12-01": 5.1, "2026-12-11": 2.9 }, after: { "2026-12-14": 2.9 } });
    expect(buildTaskChangeNarrative(input, setup).before).toEqual({ "2026-12-11": 2.9 });
  });

  it("does not mistake a full future plan for the remainder of a started task", () => {
    const input = row({ actualHours: 5.1, remainingHours: 2.9, before: { "2026-12-11": 4, "2026-12-15": 4 }, after: { "2026-12-14": 2.9 } });
    const result = buildTaskChangeNarrative(input, context());
    expect(result.before).toEqual(input.before);
    expect(result.text).toContain("Прежний дневной план работы «Уведомление» содержал 8 ч");
    expect(result.text).toContain("Прежнее распределение остатка по датам не подтверждено");
    expect(result.text).toContain("Теперь остаток 2,9 ч размещён 14 декабря 2026");
    expect(result.text).toContain("Объём остатка сохранён");
    expect(result.text).toContain("Выполненный факт 5,1 ч сохранён");
    expect(result.text).not.toContain("объём изменился");
    expect(result.text).not.toContain("Остаток работы «Уведомление» раньше занимал 8 ч");
    expect(result.verified).toBe(false);
  });

  it("preserves an already saved remainder profile, including pre-boundary allocations", () => {
    const input = row({ actualHours: 5.1, remainingHours: 2.9, before: { "2026-12-01": 1, "2026-12-11": 1.9 }, after: { "2026-12-14": 2.9 } });
    const saved = task("notification", { planningHistory: { version: 1, activeFrom: "2026-12-01" } });
    const result = buildTaskChangeNarrative(input, context([saved]));
    expect(result.before).toEqual(input.before);
    expect(result.text).toContain("Остаток работы «Уведомление» раньше занимал 2,9 ч");
    expect(result.text).toContain("1 и 11 декабря 2026");
    expect(result.text).toContain("Теперь те же 2,9 ч");
    expect(result.issues).toEqual([]);
    expect(result.verified).toBe(true);
  });

  it("does not invent a remaining allocation when the freeze boundary splits the full plan unevenly", () => {
    const input = row({ actualHours: 5.1, remainingHours: 2.9, before: { "2026-12-01": 4, "2026-12-11": 4 }, after: { "2026-12-14": 2.9 } });
    const result = buildTaskChangeNarrative(input, context());
    expect(result.before).toEqual(input.before);
    expect(result.text).toContain("Прежнее распределение остатка по датам не подтверждено");
    expect(result.text).toContain("Объём остатка сохранён");
    expect(result.text).not.toContain("объём изменился");
    expect(result.verified).toBe(false);
  });

  it.each([[-1, "10 декабря 2026"], [0, "11 декабря 2026"], [1, "14 декабря 2026"]])("uses working-day lag %i for all four dependency types", (lag, required) => {
    const predecessors = ["FS", "SS", "FF", "SF"].map(type => task(type, { name: `Предшественник ${type}`, startDate: parseProjectDateKey("2026-12-11"), duration: 1 }));
    const successor = task("notification", { dependencies: predecessors.map(value => ({ predecessorId: value.id, type: value.id as "FS" | "SS" | "FF" | "SF", lag })) });
    const result = buildTaskChangeNarrative(row(), context([...predecessors, successor]));
    for (const type of ["FS", "SS", "FF", "SF"]) {
      expect(result.permission).toContain(`«Предшественник ${type}» (${type}, лаг ${lag >= 0 ? "+" : ""}${lag} ${Math.abs(lag) === 1 ? "рабочий день" : "рабочих дней"})`);
    }
    expect(result.permission).toContain(`не раньше ${required}`);
    expect(result.permission).toContain("начало этой работы зависит от окончания предшественника 11 декабря 2026");
    expect(result.permission).toContain("начало этой работы зависит от начала предшественника 11 декабря 2026");
    expect(result.permission).toContain("окончание этой работы зависит от окончания предшественника 11 декабря 2026");
    expect(result.permission).toContain("окончание этой работы зависит от начала предшественника 11 декабря 2026");
    expect(result.issues).toEqual([]);
  });

  it("checks start vs finish dependency targets separately and catches false valid flags", () => {
    const predecessor = task("p", { startDate: parseProjectDateKey("2026-12-15"), duration: 1 });
    const successor = task("notification", { dependencies: [{ predecessorId: "p", type: "SS", lag: 0 }, { predecessorId: "p", type: "FF", lag: 0 }] });
    const result = buildTaskChangeNarrative(row(), context([predecessor, successor]));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toContain("SS");
    expect(result.permission).not.toContain("Сохранённая проверка подтверждает");
  });

  it("uses actual predecessor start and completed finish instead of current plan dates", () => {
    const predecessor = task("p", { status: "done", actualStart: parseProjectDateKey("2026-12-07"), actualFinish: parseProjectDateKey("2026-12-09") });
    const successor = task("notification", { dependencies: [{ predecessorId: "p", type: "FS", lag: 0 }, { predecessorId: "p", type: "SS", lag: 0 }] });
    const result = buildTaskChangeNarrative(row(), context([predecessor, successor]));
    expect(result.permission).toContain("окончания предшественника 9 декабря 2026");
    expect(result.permission).toContain("начала предшественника 7 декабря 2026");
    expect(result.permission).toContain("не раньше 9 декабря 2026");
    expect(result.permission).toContain("не раньше 7 декабря 2026");
  });

  it("does not use a current task map when source is unavailable", () => {
    const result = buildTaskChangeNarrative(row(), context([task()], { sourceAvailable: false }));
    expect(result.permission).toContain("Исходный снимок расчёта отсутствует");
    expect(result.permission).not.toContain("ASAP");
    expect(result.permission).not.toContain("Предшественников нет");
    expect(result.permission).not.toContain("Сохранённая проверка подтверждает");
  });

  it.each([undefined, new Date(Number.NaN)])("reports a missing predecessor or missing predecessor date", start => {
    const successor = task("notification", { dependencies: [{ predecessorId: "p", type: "FS", lag: 0 }] });
    const tasks = start ? [successor, task("p", { startDate: start })] : [successor];
    const result = buildTaskChangeNarrative(row(), context(tasks));
    expect(result.permission).toContain("граница неизвестна");
    expect(result.permission).not.toContain("Сохранённая проверка подтверждает");
  });

  it.each([ ["SNET", "начало не раньше", "2026-12-14"], ["SNLT", "начало не позже", "2026-12-14"],
    ["MSO", "начало строго", "2026-12-14"], ["FNET", "окончание не раньше", "2026-12-15"],
    ["FNLT", "окончание не позже", "2026-12-15"], ["MFO", "окончание строго", "2026-12-15"] ] as const)("explains exact manual %s bound", (constraintType, phrase, bound) => {
    const result = buildTaskChangeNarrative(row(), context([task("notification", { constraintType, constraintDate: parseProjectDateKey(bound) })]));
    expect(result.permission).toContain(`${constraintType}: ${phrase}`);
    expect(result.verified).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("reports missing or broken manual bounds", () => {
    for (const constraintDate of [null, parseProjectDateKey("2026-12-16")]) {
      const result = buildTaskChangeNarrative(row(), context([task("notification", { constraintType: "MSO", constraintDate })]));
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.permission).not.toContain("Сохранённая проверка подтверждает");
    }
  });

  it("releases a planning anchor and preserves the already actual start rule", () => {
    const planning = buildTaskChangeNarrative(row(), context([task("notification", { constraintType: "MSO", constraintDate: parseProjectDateKey("2026-12-01"),
      constraintMetadata: { version: 1, kind: "planning", origin: "test", reason: "anchor" } })]));
    expect(planning.permission).toContain("Прежняя дата — плановая привязка");
    expect(planning.issues).toEqual([]);
    const started = buildTaskChangeNarrative(row(), context([task("notification", { constraintType: "MSO", constraintDate: parseProjectDateKey("2026-12-01"), actualStart: parseProjectDateKey("2026-12-01") })]));
    expect(started.permission).toContain("Начало уже состоялось 01.12.2026");
    expect(started.permission).toContain("остаток можно перепланировать");
  });

  it("labels within-bound resplits and volume changes honestly", () => {
    const result = buildTaskChangeNarrative(row({ change: "resplit", before: { "2026-12-14": 1, "2026-12-15": 7 } }), context());
    expect(result.text).toContain("часы перераспределены внутри прежних границ");
    expect(buildTaskChangeNarrative(row({ after: { "2026-12-14": 6 } }), context()).text).toContain("6 ч вместо 8 ч; объём изменился");
  });

  it("does not declare legality from invalid saved validation or historical warnings", () => {
    const invalid = context([], { validation: { version: "v", valid: false, violations: [{ taskId: null, code: "resource_overload" }] } });
    expect(buildTaskChangeNarrative(row(), invalid).permission).toContain("Сохранённая проверка варианта выявила нарушения");
    const warned = context([task()], { validation: { version: "v", valid: true, violations: [], warnings: [{ taskId: "notification", code: "historical_start_constraint_violation", severity: "warning" }] } });
    expect(buildTaskChangeNarrative(row(), warned).permission).not.toContain("Сохранённая проверка подтверждает");
  });

  it("formats all profile dates with project date keys", () => {
    expect(narrativeDateList(["2026-12-01", "2026-12-09"])).toBe("1 и 9 декабря 2026");
    expect(formatNarrativeProfile({ "2026-12-15": 2.9, "2026-12-14": 0 })).toBe("15.12.2026: 2,9 ч");
    const setup = context([task("notification", { constraintType: "MSO", constraintDate: new Date("2026-12-13T22:30:00Z") })]);
    expect(buildTaskChangeNarrative(row(), setup).permission).toContain("MSO: начало строго 14.12.2026");
  });

  it("reports mismatched profile bounds and explicitly describes manual working dates and breaks", () => {
    const setup = context([task("notification", { manualWorkingDates: ["2026-12-19"], breakDates: ["2026-12-15"] })]);
    const result = buildTaskChangeNarrative(row({ after: { "2026-12-18": 8 } }), setup);
    expect(result.permission).toContain("Дополнительные рабочие даты вручную: 19 декабря 2026");
    expect(result.calendarEvidence.join(" ")).toContain("Исключённые рабочие даты: 15 декабря 2026");
    expect(result.issues).toContain("Дневные часы не совпадают с рабочими границами задачи в выбранном плане.");
    expect(result.permission).not.toContain("Сохранённая проверка подтверждает");
  });

  it("groups every date across months and years without hiding gaps", () => {
    expect(narrativeDateList(["2027-01-02", "2026-12-31", "2026-12-30", "2027-01-01", "2027-01-04"]))
      .toBe("30–31 декабря 2026 и 1–2 и 4 января 2027");
    expect(narrativeDateList([])).toBe("даты отсутствуют");
  });

  it("normalizes serialized checkpoint task and segment dates without changing the stored task", () => {
    const stored = JSON.parse(JSON.stringify(task("notification", { segments: [{ id: "segment", duration: 2,
      status: "todo", startDate: parseProjectDateKey("2026-12-14") }] }))) as Task;
    const predecessor = JSON.parse(JSON.stringify(task("p", { startDate: parseProjectDateKey("2026-12-11"), duration: 1 }))) as Task;
    stored.dependencies = [{ predecessorId: "p", type: "FS", lag: 1 }];
    const before = JSON.stringify([stored, predecessor]);
    const result = buildTaskChangeNarrative(row(), context([stored, predecessor]));
    expect(result.issues).toEqual([]);
    expect(result.permission).toContain("начать можно не раньше 14 декабря 2026");
    expect(result.verified).toBe(true);
    expect(JSON.stringify([stored, predecessor])).toBe(before);
    expect(typeof stored.startDate).toBe("string");
    expect(typeof stored.segments![0].startDate).toBe("string");
  });

  it("reports a malformed serialized segment date without throwing or claiming legality", () => {
    const stored = JSON.parse(JSON.stringify(task("notification", { segments: [{ id: "segment", duration: 2,
      status: "todo", startDate: new Date(Number.NaN) }] }))) as Task;
    stored.segments![0].startDate = "invalid-date" as unknown as Date;
    const result = buildTaskChangeNarrative(row(), context([stored]));
    expect(result.issues).toContain("Не подтверждены рабочие даты задачи в выбранном плане.");
    expect(result.permission).not.toContain("Сохранённая проверка подтверждает");
  });
});
