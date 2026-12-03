import { describe, expect, it } from "vitest";
import type { Task, TaskAssignment, Resource } from "@/lib/types";
import { previewManualMove } from "./manualMove";
import { calculateProjectFromSnapshot, type ProjectCalculationInputSnapshot } from "@/lib/calculation/projectCalculation";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";

const day = (n: number) => "2026-12-" + n;
const task = (id: string, n: number, patch: Partial<Task> = {}): Task => ({
  id, name: id, startDate: parseDateKey(day(n)), work: 2, duration: 1, remainingHours: 2, status: "todo", groupId: "g",
  parentId: null, level: 0, order: 0, isParent: false, isCollapsed: false, progress: 0, dependencies: [],
  constraintType: "ASAP", constraintDate: parseDateKey(day(n)), plannedDailyHours: { [day(n)]: 2 }, ...patch,
});
const project = (tasksData: Task[]): ProjectCalculationInputSnapshot => ({
  tasksData, planningPolicy: normalizeProjectPlanningPolicy(null), projectStartDate: parseDateKey(day(14)),
  groups: [], assignments: [], resources: [], resourceLoads: [], resourceCalendars: [], administrativeWorkloadNorms: [],
  workNorms: [], maxAllocationDays: 180, maxLevelingIterations: 5, shouldUseLightweightResourceCalcs: false,
});
const resource = (id: string): Resource => ({ id, firstName: id, lastName: "", isActive: true, roleId: null,
  maxUnits: 40, hourlyRate: 1, color: "#abcd00" });
const assigned = (taskId: string, resourceId: string, units = 100): TaskAssignment => ({ taskId, resourceId, units, actualHours: 0 });

describe("manual task move", () => {
  it("keeps the selected day through 18 → 21 → 18 and an automatic neighbor through 17 → 16", () => {
    const input = project([task("text", 14), task("layout", 16), task("publish", 17, {
      constraintDate: null, dependencies: [{predecessorId:"text", type:"FS", lag:1},{predecessorId:"layout", type:"FS", lag:1}],
    })]);
    const [one, chain] = previewManualMove(input, {taskId:"text",day:day(15)});
    expect(one.blocks).toEqual([]); expect(chain.blocks).toEqual([]);
    expect(one.writes.map(t=>t.id)).toEqual(["text"]);
    expect(chain.writes.map(t=>t.id)).toEqual(["text","publish"]);
    const scheduled = (writes: Task[], layout: number) => {
      const result = calculateProjectFromSnapshot({ ...input, tasksData: input.tasksData.map(t => t.id === "layout"
        ? task("layout", layout) : writes.find(w=>w.id===t.id) ?? t) });
      return formatDateKey(result.schedule.scheduledTasks.find(t=>t.id==="publish")!.startDate);
    };
    expect([scheduled(one.writes,16),scheduled(one.writes,15)]).toEqual([day(17),day(16)]);
    expect([scheduled(chain.writes,16),scheduled(chain.writes,18),scheduled(chain.writes,15)]).toEqual([day(18),day(21),day(18)]);
  });
  it("retains individual day intent at zero net availability and ignores preexisting excess", () => {
    const input = project([task("moving",14,{work:3,remainingHours:3,plannedDailyHours:{[day(14)]:3}})]);
    input.resources = ["Anna","Boris"].map(resource);
    input.assignments = [assigned("moving","Anna"), assigned("moving","Boris",50)];
    input.administrativeWorkloadNorms = [{ id:"fixed",resourceId:"Anna",effectiveDate:parseDateKey(day(16)),mode:"hours",fixedWeeklyHours:40,
      capacityPercent:0, dailyHoursPerWorkingDay:0, weeklyCategoryHours:0, otherWeeklyHours:0 }];
    const [moved] = previewManualMove(input,{taskId:"moving",day:day(16)});
    expect(moved.risks).toMatchObject([{ resourceId:"Anna", day:day(16), after:2, capacity:0 }]);
    const result = calculateProjectFromSnapshot({...input, tasksData:moved.writes}).plannedResourceLoad;
    expect(result.resourceLoadMap.get("Anna")).toEqual({[day(16)]:2});
    expect(result.resourceLoadMap.get("Boris")).toEqual({[day(16)]:1});
  });
  it.each([14, 50])("counts unique active blocks at the project limit %i", limit => {
    const tasks = Array.from({length:limit+1}, (_,i) => [
      task("parent-" + i, 16, {isParent:true}),
      task("leaf-" + i, i ? 16 : 14, {parentId:"parent-" + i,level:1}),
    ]).flat();
    const input = project(tasks);
    input.resources = [resource("owner")];
    input.assignments = tasks.filter(t=>!t.isParent).map(t=>assigned(t.id,"owner"));
    input.planningPolicy = { ...input.planningPolicy, activeBlockLimitPerResource:limit };
    const [option] = previewManualMove(input, {taskId:"leaf-0",day:day(16)});
    expect(option.warnings.join(" ")).toContain("открытых блоков " + (limit+1) + " при лимите " + limit);
  });
  it("shows a changed daily risk and an external block takes precedence", () => {
    const moving = task("moving",14);
    const fixed = task("other",16,{work:8,remainingHours:8,plannedDailyHours:{[day(16)]:8}});
    const input = project([moving,fixed]);
    input.resources = [resource("owner")];
    input.assignments = [assigned("moving","owner"),assigned("other","owner")];
    const intent = {taskId:"moving",day:day(16)};
    expect(previewManualMove(input,intent)[0].risks[0].after).toBe(10);
    input.tasksData[1] = {...fixed,work:12,remainingHours:12,plannedDailyHours:{[day(16)]:12}};
    expect(previewManualMove(input,intent)[0].risks[0].after).toBe(14);
    input.tasksData[0] = {...moving,constraintType:"SNET",constraintDate:parseDateKey(day(17))};
    expect(previewManualMove(input,intent)[0].blocks[0].taskId).toBe("moving");
  });
  it("incremental preview matches full scheduling, including dated loads and sibling block intervals", () => {
    const input = project([task("epic",14,{isParent:true}),task("a",14,{parentId:"epic"}),task("b",16,{parentId:"epic"}),
      task("other",16)]);
    input.resources = [resource("owner")];
    input.assignments = ["a","b","other"].map(id=>assigned(id,"owner"));
    const intent = {taskId:"a",day:day(17)};
    const normal = previewManualMove(input,intent)[0];
    const fast = previewManualMove({...input,shouldUseLightweightResourceCalcs:true},intent)[0];
    expect(fast.dates).toEqual(normal.dates);
    expect(fast.loads).toEqual(normal.loads);
    expect(fast.warnings).toEqual(normal.warnings);
    expect(fast.risks).toEqual(normal.risks);
  });
  it("explains zero or unknown remainder and prevents crossing a recorded workday", () => {
    const zero = task("zero",14,{status:"in-progress",remainingHours:0});
    const unknown = task("unknown",14,{status:"in-progress",work:undefined,remainingHours:undefined,plannedDailyHours:undefined});
    const input = project([zero,unknown]);
    expect(previewManualMove(input,{taskId:"zero",day:day(18)})[0].blocks[0].message).toContain("вся работа выполнена");
    expect(previewManualMove(input,{taskId:"unknown",day:day(18)})[0].blocks[0].message).toContain("уточните");
    input.tasksData = [task("fact",14,{status:"in-progress",work:4,remainingHours:2})];
    input.assignments = [{...assigned("fact","owner"),actualHours:2,actualDaily:{[day(14)]:2}}];
    expect(previewManualMove(input,{taskId:"fact",day:day(14)})[0].blocks[0].message).toContain("после выполненной работы");
  });
  it("checks external limits independently of the choice", () => {
    const input = project([task("external",16,{constraintType:"SNET"})]);
    expect(previewManualMove(input,{taskId:"external",day:day(15)})[0].blocks.length).toBeGreaterThan(0);
    const [ok] = previewManualMove(input,{taskId:"external",day:day(17)});
    expect(ok.blocks).toEqual([]); expect(ok.writes[0].constraintDate).toEqual(parseDateKey(day(16)));
    expect(ok.writes[0].manualStartDay).toBe(day(17));
  });
});
