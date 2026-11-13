import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { buildTimeTrackerPreview, createTimeTrackerDraft, buildTimeTrackerSourceHash, type TimeTrackerDomainState, type TimeTrackerAttempt } from "./timeTrackerImport";
import type { TimeTrackerReport } from "@/lib/timeTrackerConnection";
const { validateTimeTrackerImportTransition } = createRequire(import.meta.url)("../../../backend/src/timeTrackerImportValidation");
const DAY = "2026-11-10";
const attempt: TimeTrackerAttempt = { entryId: "attempt", changeId: "write-attempt", createdAt: Date.parse("2026-11-11T10:00:00Z"), importedAt: new Date("2026-11-11T10:00:00Z") };
const makeReport = (date = DAY, count = 60): TimeTrackerReport => {
  const startSec = Date.parse(`${date}T10:00:00Z`) / 1000;
  return { source: "time-tracker", companyId: "c", companyTimezone: "UTC", projectId: "p", projectName: "Project", from: date, to: date, countedSeconds: count, complete: true, rows: count ? [{ projectId: "p", projectName: "Project", memberId: "m", memberName: "Иван Иванов", memberEmail: "ivan@example.org", taskId: "t", taskName: "Разработка — Иван Иванов", date, seconds: count, sources: [{ id: `segment-${date}`, sourceId: `source-${date}`, startSec, endSec: startSec + count, originalStartSec: startSec, originalEndSec: startSec + count, seconds: count, timeSource: "tracked", platformOrigin: "macos" }] }] : [] };
};
const domain = (): TimeTrackerDomainState => ({
  tasks: [{ id: "local-task", name: "Разработка", startDate: new Date(`${DAY}T12:00:00Z`), duration: 3, dependencies: [], status: "todo", groupId: "g", parentId: null, isParent: false, isCollapsed: false, level: 0, order: 0, work: 12, progress: 0, assignedResources: ["r"] }],
  groups: [{ id: "g", name: "Group", color: "#111", order: 0, isCollapsed: false }],
  resources: [{ id: "r", firstName: "Иван", lastName: "Иванов", hourlyRate: 60, maxUnits: 40, isActive: true, roleId: null, color: "#111" }],
  resourceRates: [], resourceLoads: [], resourceCalendars: [], assignments: [{ taskId: "local-task", resourceId: "r", units: 80, actualHours: 0 }], administrativeWorkloadFacts: [],
});
const preview = (report = makeReport(), state = domain()) => {
  const { draft } = createTimeTrackerDraft({ report, domain: state, attempt });
  return buildTimeTrackerPreview({ report, domain: state, attempt, draft, sourceHash: "hash" });
};
const assertProof = (before: TimeTrackerDomainState, result: ReturnType<typeof preview>) => {
  expect(result.entry).not.toBeNull();
  expect(() => validateTimeTrackerImportTransition({ entry: result.entry, beforeState: { ...before, tasksData: before.tasks }, afterState: { ...result.domainAfter, tasksData: result.domainAfter.tasks } })).not.toThrow();
};

describe("Time Tracker frontend import model", () => {
  it("uses exact person/title identity and preserves existing plan fields", () => {
    const before = domain();
    const report = makeReport();
    const { groups, draft } = createTimeTrackerDraft({ report, domain: before, attempt });
    expect(draft.members.m.resourceId).toBe("r");
    expect(draft.groups[groups[0].id].targetTaskId).toBe("local-task");
    expect(draft.groups[groups[0].id].newTaskName).toBe("Разработка");
    const result = buildTimeTrackerPreview({ report, domain: before, attempt, draft, sourceHash: "hash" });
    expect(result).toMatchObject({ changed: true, newTaskCount: 0, newResourceCount: 0, deltaSeconds: 60, deltaAmount: 1 });
    expect(result.domainAfter.tasks[0]).toBe(before.tasks[0]);
    expect(result.domainAfter.assignments[0].units).toBe(80);
    assertProof(before, result);
  });

  it("reuses all-date external ID mappings tomorrow despite renamed person/task", () => {
    const first = preview();
    const next = makeReport("2026-11-11");
    next.rows[0].memberName = "Новое имя";
    next.rows[0].memberEmail = "new@example.org";
    next.rows[0].taskName = "Совсем другое название";
    const current = { ...first.domainAfter, tasks: first.domainAfter.tasks.map(task => ({ ...task, name: "Переименовано в Gantt" })) };
    const { groups, draft } = createTimeTrackerDraft({ report: next, domain: current, attempt });
    expect(draft.members.m.resourceId).toBe("r");
    expect(draft.groups[groups[0].id].targetTaskId).toBe("local-task");
    const result = buildTimeTrackerPreview({ report: next, domain: current, attempt, draft, sourceHash: "next" });
    expect(result.newTaskCount).toBe(0);
    expect(result.newResourceCount).toBe(0);
    assertProof(current, result);
  });

  it("keeps ambiguous people/tasks manual and prefers unique resource-scoped tasks", () => {
    const state = domain();
    const ambiguous = { ...state, resources: [...state.resources, { ...state.resources[0], id: "r2" }], tasks: [...state.tasks, { ...state.tasks[0], id: "task2" }] };
    const report = makeReport();
    const first = createTimeTrackerDraft({ report, domain: ambiguous, attempt });
    expect(first.draft.members.m.resourceId).toBe("");
    expect(first.draft.groups[first.groups[0].id].targetTaskId).toBe("");
    const uniquePerson = { ...ambiguous, resources: state.resources, tasks: [state.tasks[0], { ...state.tasks[0], id: "task2", assignedResources: ["another-person"] }] };
    const scoped = createTimeTrackerDraft({ report, domain: uniquePerson, attempt });
    expect(scoped.draft.groups[scoped.groups[0].id].targetTaskId).toBe("local-task");
  });

  it("matches exact aliases/email and strips only clear exact assignee suffixes", () => {
    const state = domain();
    const renamed = { ...state, resources: [{ ...state.resources[0], firstName: "Пётр", aliases: ["ivan@example.org"] }] };
    expect(createTimeTrackerDraft({ report: makeReport(), domain: renamed, attempt }).draft.members.m.resourceId).toBe("r");
    const report = makeReport(); report.rows[0].taskName = "Разработка Иванов";
    const result = createTimeTrackerDraft({ report, domain: state, attempt });
    expect(result.draft.groups[result.groups[0].id].newTaskName).toBe("Разработка Иванов");
    expect(result.draft.groups[result.groups[0].id].targetTaskId).toBe("new");
  });

  it("materializes one new employee with rate/load/calendar and new leaf tasks using stable attempt IDs", () => {
    const state = { ...domain(), tasks: [], resources: [], groups: [], assignments: [] };
    const report = makeReport();
    report.rows.push({ ...report.rows[0], taskId: "t2", taskName: "Другая работа", sources: [{ ...report.rows[0].sources[0], id: "second", sourceId: "second" }] });
    report.countedSeconds = 120;
    const { draft } = createTimeTrackerDraft({ report, domain: state, attempt });
    draft.members.m.hourlyRate = 120;
    const result = buildTimeTrackerPreview({ report, domain: state, attempt, draft, sourceHash: "hash" });
    expect(result).toMatchObject({ changed: true, newResourceCount: 1, newTaskCount: 2, deltaSeconds: 120, deltaAmount: 4 });
    expect(result.domainAfter.resourceCalendars[0]).toMatchObject({ workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8 });
    expect(result.domainAfter.resourceRates[0].effectiveDate.toISOString().slice(0, 10)).toBe(DAY);
    expect(result.domainAfter.resourceLoads[0].maxUnits).toBe(40);
    expect(result.domainAfter.resources[0].aliases).toContain("ivan@example.org");
    expect(result.domainAfter.tasks.every(task => task.work === 0 && task.status === "in-progress" && !task.isParent)).toBe(true);
    expect(result.domainAfter.assignments.every(assignment => assignment.units === 0)).toBe(true);
    expect(result.domainAfter.groups).toHaveLength(1);
    const rebuilt = buildTimeTrackerPreview({ report: { ...report, rows: [...report.rows].reverse() }, domain: state, attempt, draft, sourceHash: "different-hash" });
    expect(rebuilt.domainAfter.resources[0].id).toBe(result.domainAfter.resources[0].id);
    expect(new Set(rebuilt.domainAfter.tasks.map(task => task.id))).toEqual(new Set(result.domainAfter.tasks.map(task => task.id)));
    assertProof(state, result);
  });

  it("replays as no-op and produces signed removal history for an empty complete report", () => {
    const first = preview();
    const repeated = preview(makeReport(), first.domainAfter);
    expect(repeated).toMatchObject({ changed: false, deltaSeconds: 0, entry: null });
    expect(repeated.domainAfter).toBe(first.domainAfter);
    const empty = makeReport(DAY, 0);
    const removed = preview(empty, first.domainAfter);
    expect(removed).toMatchObject({ changed: true, deltaSeconds: -60, deltaAmount: -1, newTaskCount: 0, newResourceCount: 0 });
    expect(removed.entry).toMatchObject({ kind: "time-tracker", actualHours: -0.0167, previewHours: -0.0167, actualAccruedAmount: -1, previewAccruedAmount: -1 });
    expect(removed.receiptSummary.removedRowCount).toBe(1);
    assertProof(first.domainAfter, removed);
  });

  it("supports administrative facts and never creates ghosts for excluded or removal-only groups", () => {
    const report = makeReport(); report.rows[0].taskName = "Daily";
    const before = domain();
    const { groups, draft } = createTimeTrackerDraft({ report, domain: before, attempt });
    expect(draft.groups[groups[0].id].administrativeCategory).toBe("daily");
    const admin = buildTimeTrackerPreview({ report, domain: before, attempt, draft, sourceHash: "h" });
    expect(admin.domainAfter.administrativeWorkloadFacts).toHaveLength(1);
    expect(admin.newTaskCount).toBe(0);
    assertProof(before, admin);
    const emptyState = { ...before, resources: [], tasks: [], groups: [], assignments: [] };
    const excluded = createTimeTrackerDraft({ report, domain: emptyState, attempt });
    excluded.draft.groups[excluded.groups[0].id].include = false;
    const skipped = buildTimeTrackerPreview({ report, domain: emptyState, attempt, draft: excluded.draft, sourceHash: "h" });
    expect(skipped.domainAfter).toBe(emptyState);
    expect(skipped.newResourceCount).toBe(0);
    const emptyReport = makeReport(DAY, 0);
    const removal = createTimeTrackerDraft({ report: emptyReport, domain: admin.domainAfter, attempt });
    removal.draft.members.m.resourceId = "new";
    const invalid = buildTimeTrackerPreview({ report: emptyReport, domain: admin.domainAfter, attempt, draft: removal.draft, sourceHash: "h" });
    expect(invalid.changed).toBe(false);
    expect(invalid.newResourceCount).toBe(0);
  });

  it("blocks mixed facts and invalid new choices without mutating domain or draft", () => {
    const state = domain();
    const before = structuredClone(state);
    const report = makeReport();
    const { draft } = createTimeTrackerDraft({ report, domain: state, attempt });
    const draftBefore = structuredClone(draft);
    const result = buildTimeTrackerPreview({ report, domain: state, attempt, draft, sourceHash: "hash" });
    expect(state).toEqual(before);
    expect(draft).toEqual(draftBefore);
    const assignments = result.domainAfter.assignments.map(item => ({ ...item, actualDaily: { [DAY]: 1 + item.actualDaily![DAY] }, actualHours: 1 + item.actualHours }));
    const mixed = { ...result.domainAfter, assignments };
    expect(preview(makeReport(DAY, 61), mixed).changed).toBe(false);
    const empty = { ...state, resources: [], tasks: [], assignments: [], groups: [] };
    const invalid = createTimeTrackerDraft({ report, domain: empty, attempt });
    invalid.draft.members.m.hourlyRate = -1;
    const blocked = buildTimeTrackerPreview({ report, domain: empty, attempt, draft: invalid.draft, sourceHash: "h" });
    expect(blocked.changed).toBe(false);
    expect(blocked.domainAfter).toBe(empty);
    expect(blocked.groups[0].conflicts.length).toBeGreaterThan(0);
  });

  it("keeps source hash separate from native source identity", async () => {
    const report = makeReport();
    expect(await buildTimeTrackerSourceHash(report)).toHaveLength(64);
    const first = preview(report);
    const { draft } = createTimeTrackerDraft({ report, domain: first.domainAfter, attempt });
    expect(buildTimeTrackerPreview({ report, domain: first.domainAfter, attempt, draft, sourceHash: "another-hash" }).changed).toBe(false);
  });
});
