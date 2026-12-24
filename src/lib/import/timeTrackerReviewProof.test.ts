import { describe, expect, it } from "vitest";
import { buildTimeTrackerReviewProof } from "./timeTrackerReviewProof";
import { buildTimeTrackerPreview, createTimeTrackerDraft, type TimeTrackerDomainState } from "./timeTrackerImport";
import type { TimeDoctorCompletedConflict, TimeDoctorImportPreview } from "./timeDoctorImportPlanner";
import type { TimeTrackerReport } from "@/lib/timeTrackerConnection";

const DAY = "2026-11-10";
const attempt = { entryId: "attempt", changeId: "write", createdAt: 1, importedAt: new Date("2026-11-11T10:00:00Z") };
const report = (seconds = 3600): TimeTrackerReport => {
  const startSec = Date.parse(`${DAY}T10:00:00Z`) / 1000;
  return { source: "time-tracker", companyId: "company", companyTimezone: "UTC", projectId: "project", projectName: "Project", from: DAY, to: DAY, countedSeconds: seconds, complete: true, rows: seconds ? [{ projectId: "project", projectName: "Project", memberId: "member", memberName: "Иван Иванов", memberEmail: "ivan@example.org", taskId: "external-task", taskName: "Task", date: DAY, seconds, sources: [{ id: "segment", sourceId: "ledger", startSec, endSec: startSec + seconds, originalStartSec: startSec, originalEndSec: startSec + seconds, seconds, timeSource: "tracked", platformOrigin: "macos" }] }] : [] };
};
const domain = (): TimeTrackerDomainState => ({
  tasks: [{ id: "task", name: "Task", startDate: new Date(`${DAY}T12:00:00Z`), duration: 1, dependencies: [], status: "todo", groupId: "group", parentId: null, isParent: false, isCollapsed: false, level: 0, order: 0, work: 12, progress: 0, assignedResources: ["resource"] }],
  groups: [{ id: "group", name: "Group", color: "#111", order: 0, isCollapsed: false }],
  resources: [{ id: "resource", firstName: "Иван", lastName: "Иванов", hourlyRate: 10, maxUnits: 40, isActive: true, roleId: null, color: "#111" }],
  resourceRates: [], resourceLoads: [], resourceCalendars: [], assignments: [{ taskId: "task", resourceId: "resource", units: 80, actualHours: 0 }], administrativeWorkloadFacts: [],
});
const materialize = (before = domain(), incoming = report()) => {
  const { groups, draft } = createTimeTrackerDraft({ report: incoming, domain: before, attempt });
  for (const group of groups) draft.groups[group.id].targetTaskId = "task";
  return buildTimeTrackerPreview({ report: incoming, domain: before, attempt, draft, sourceHash: "hash" }).domainAfter;
};
const sourceId = 'time-tracker:["company","project","member","external-task","2026-11-10"]';
const preview = (overrides: Record<string, unknown> = {}, incoming = report()): TimeDoctorImportPreview => ({ timeTracker: { report: incoming }, decisions: [{ id: "decision", include: true, resourceId: "temporary", selectedTargetTaskId: "task", collisionPolicy: null, completionAction: "none", sourceRows: [{ sourceRowId: sourceId, rowNumber: 2, dateKey: DAY, hours: incoming.countedSeconds / 3600 }], ...overrides }] } as unknown as TimeDoctorImportPreview);
const run = (before = domain(), after = materialize(before), extra: Partial<Parameters<typeof buildTimeTrackerReviewProof>[0]> = {}) => buildTimeTrackerReviewProof({ preview: preview(), before, after, resourceIdMap: new Map([["temporary", "resource"]]), completedConflicts: [], currentResourceIdByTaskId: new Map(), explicitLifecycleTaskIds: new Set(), ...extra });

describe("Time Tracker wizard decision proof adapter", () => {
  it("keeps duplicate hours while pricing an approved rate-only replay", () => {
    const before = materialize();
    const after = {
      ...before,
      resources: [{ ...before.resources[0], hourlyRate: 15 }],
      resourceRates: [{ id: "rate", resourceId: "resource", effectiveDate: new Date(DAY), hourlyRate: 15 }],
    };
    const result = run(before, after);
    expect(result).toMatchObject({ changed: true, deltaHours: 0, deltaAmount: 5,
      receiptSummary: { appliedRowCount: 0, duplicateRowCount: 1, deltaSeconds: 0 },
    });
    expect(result.receiptSummary.timeTrackerReview.resourceDecisions).toEqual([{ resourceId: "resource", rates: after.resourceRates }]);
    expect(run(after, structuredClone(after))).toMatchObject({ changed: false, deltaHours: 0, deltaAmount: 0 });
  });
  it("resolves temporary employees, includes source rows and preserves true provider receipts", () => {
    const result = run();
    expect(result).toMatchObject({ deltaHours: 1, deltaAmount: 10, changed: true });
    expect(result.rowReceipts[0]).toMatchObject({ sourceRowId: sourceId, resourceId: "resource", taskId: "task", previousSeconds: 0 });
    expect(result.receiptSummary.timeTrackerReview.taskDecisions).toEqual([{ taskId: "task", action: "hours-only" }]);
    expect(result.receiptSummary.timeTrackerReview.cellDecisions).toEqual([]);
  });
  it("does not invent sum permission for manual cells", () => {
    const before = domain();
    before.assignments = before.assignments.map(assignment => ({ ...assignment, actualHours: 2, actualDaily: { [DAY]: 2 } }));
    const after = materialize(domain());
    after.assignments[0].actualDaily![DAY] = after.assignments[0].actualHours = 3;
    expect(() => run(before, after)).toThrow();
    const result = run(before, after, { preview: preview({ collisionPolicy: "sum" }) });
    expect(result.deltaHours).toBe(1);
    expect(result.receiptSummary.timeTrackerReview.cellDecisions).toEqual([{ taskId: "task", resourceId: "resource", dateKey: DAY, policy: "sum" }]);
    after.assignments[0].actualDaily![DAY] = after.assignments[0].actualHours = 1;
    expect(run(before, after, { preview: preview({ collisionPolicy: "replace" }) }).deltaHours).toBe(-1);
  });
  it("excludes unchecked rows and includes explicit source deletions", () => {
    const before = domain();
    expect(run(before, structuredClone(before), { preview: preview({ include: false }) })).toMatchObject({ changed: false, receiptSummary: { excludedRowCount: 1 } });
    const imported = materialize(before);
    const removed = materialize(imported, report(0));
    expect(run(imported, removed, { preview: preview({}, report(0)) })).toMatchObject({ deltaHours: -1, receiptSummary: { removedRowCount: 1 } });
  });
  it("takes completed task decisions before normal mark-done and hours-only", () => {
    for (const resolution of ["reopen", "keep-done"] as const) {
      const before = domain();
      before.tasks = before.tasks.map(task => ({ ...task, status: "done", progress: 100 }));
      const after = materialize(before);
      after.tasks = after.tasks.map(task => ({ ...task, status: resolution === "reopen" ? "in-progress" : "done", progress: resolution === "reopen" ? 50 : 100 }));
      const result = run(before, after, { completedConflicts: [{ taskId: "task", resolution } as TimeDoctorCompletedConflict] });
      expect(result.receiptSummary.timeTrackerReview.taskDecisions[0].action).toBe(resolution);
    }
    const before = domain();
    const after = materialize(before);
    after.tasks = after.tasks.map(task => ({ ...task, status: "done", progress: 100 }));
    expect(run(before, after, { preview: preview({ completionAction: "mark-done" }) }).receiptSummary.timeTrackerReview.taskDecisions[0].action).toBe("mark-done");
  });
  it("records explicit actual window and current assignee decisions only when requested", () => {
    const before = domain();
    const after = materialize(before);
    after.tasks = after.tasks.map(task => ({ ...task, duration: 2 }));
    expect(() => run(before, after)).toThrow();
    const result = run(before, after, { explicitLifecycleTaskIds: new Set(["task"]), currentResourceIdByTaskId: new Map([["task", "resource"]]) });
    expect(result.receiptSummary.timeTrackerReview.taskDecisions).toEqual([{ taskId: "task", action: "hours-only", adjustActualWindow: true, currentResourceId: "resource" }]);
  });
  it("discovers a created task from persisted source provenance", () => {
    const before = domain();
    const after = materialize(before);
    after.tasks = [...after.tasks, { ...after.tasks[0], id: "created", name: "Created" }];
    after.assignments = [{ ...after.assignments[0], taskId: "created", units: 100 }, before.assignments[0]];
    const result = run(before, after, { preview: preview({ selectedTargetTaskId: null }) });
    expect(result.rowReceipts[0].taskId).toBe("created");
    expect(result.receiptSummary.timeTrackerReview.taskDecisions).toEqual([{ taskId: "created", action: "hours-only" }]);
  });
  it("records changed aliases for existing employees and rejects unrelated resource edits", () => {
    const before = domain();
    const after = materialize(before);
    after.resources = after.resources.map(resource => ({ ...resource, nickname: "ivan", aliases: ["ivan@example.org"] }));
    expect(run(before, after).receiptSummary.timeTrackerReview.resourceDecisions).toEqual([{ resourceId: "resource" }]);
    after.resources = after.resources.map(resource => ({ ...resource, hourlyRate: 99 }));
    expect(() => run(before, after)).toThrow();
  });
  it("deduplicates one explicit cell and rejects incompatible decisions for that cell", () => {
    const before = domain();
    const after = materialize(before);
    const selected = preview({ collisionPolicy: "sum" });
    selected.decisions.push({ ...selected.decisions[0], id: "second" });
    expect(run(before, after, { preview: selected }).receiptSummary.timeTrackerReview.cellDecisions).toHaveLength(1);
    selected.decisions[1].collisionPolicy = "replace";
    expect(() => run(before, after, { preview: selected })).toThrow();
  });
  it("uses the actual administrative category and avoids a task lifecycle decision", () => {
    const before = domain();
    const own = materialize(before).assignments[0].actualProvenance![DAY];
    const after = { ...before, administrativeWorkloadFacts: [{ id: "admin", resourceId: "resource", date: new Date(`${DAY}T12:00:00Z`), category: "daily" as const, hours: 1, provenance: own }] };
    const result = run(before, after, { preview: preview({ selectedTargetTaskId: null, administrativeCategory: "daily", collisionPolicy: "sum" }) });
    expect(result.rowReceipts[0].taskId).toBeNull();
    expect(result.receiptSummary.timeTrackerReview.taskDecisions).toEqual([]);
    expect(result.receiptSummary.timeTrackerReview.cellDecisions).toEqual([{ taskId: null, resourceId: "resource", dateKey: DAY, category: "daily", policy: "sum" }]);
  });
  it("rejects missing provider report, incorrect employee mapping and contradictory completed choices", () => {
    expect(() => run(undefined, undefined, { preview: { decisions: [] } as unknown as TimeDoctorImportPreview })).toThrow();
    expect(() => run(undefined, undefined, { resourceIdMap: new Map([["temporary", "wrong"]]) })).toThrow();
    expect(() => run(undefined, undefined, { completedConflicts: [{ taskId: "task", resolution: "reopen" }, { taskId: "task", resolution: "keep-done" }] as TimeDoctorCompletedConflict[] })).toThrow();
  });
});
