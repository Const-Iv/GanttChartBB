import { describe, expect, it } from "vitest";
import type { Task, TaskAssignment } from "@/lib/types";
import {
  buildTimeDoctorDecisionAssessments,
  buildTimeDoctorImportPreview,
  buildTimeDoctorMaterializationPlan,
  deriveTimeDoctorCompletedConflicts,
  getTimeDoctorDecisionBatchKey,
  shouldApplyTimeDoctorRegularTargetDecision,
  type TimeDoctorImportDecisionItem,
  type TimeDoctorImportPreview,
} from "@/lib/import/timeDoctorImportPlanner";

const DATE = "2026-10-05";
const task = (id = "video-1", status: Task["status"] = "done"): Task => ({
  id, name: "6.1.1 Проверка видео", startDate: new Date(`${DATE}T00:00:00Z`),
  duration: 1, dependencies: [], status, groupId: "group", parentId: null,
  isParent: false, isCollapsed: false, level: 0, order: 0, progress: status === "done" ? 100 : 0,
  assignedResources: ["polina", "other"],
});
const decision = (
  rowNumber: number,
  seconds: number,
  overrides: Partial<TimeDoctorImportDecisionItem> = {},
): TimeDoctorImportDecisionItem => ({
  id: `decision-${rowNumber}`, sourceTaskName: "6.1.1 проверка видео 2",
  effectiveTaskName: "6.1.1 Проверка видео", taskRuleMatch: null,
  resourceId: "polina", resourceName: "Polina", sourceProjectName: "MBA RUS",
  isForeignProject: false, incomingDaily: { [DATE]: seconds / 3600 }, dateKeys: [DATE],
  totalHours: seconds / 3600,
  sourceRows: [{ sourceRowId: `mba:row-${rowNumber}`, rowNumber, dateKey: DATE, hours: seconds / 3600 }],
  selectedTargetTaskId: "video-1", selectedCatalogTaskTypeId: null, targetCandidates: [],
  include: true, canOverride: true, autoSkipKind: null, autoSkipReason: null,
  collisionPolicy: null, groupNameHint: "Курс 6", completionAction: "none",
  ...overrides,
});
const preview = (
  decisions: TimeDoctorImportDecisionItem[],
  assignments: TaskAssignment[] = [],
  tasks = [task()],
): TimeDoctorImportPreview => ({
  fileName: "mba.csv", rawCsvText: "", sourceHash: "mba", columnOverrides: {},
  availableColumns: [], columnResolutions: [], columnIssues: [], hasBlockingColumnIssues: false,
  decisions, blocked: [], newResources: [], tasksSnapshot: tasks,
  assignmentsSnapshot: assignments,
  groupsSnapshot: [{ id: "group", name: "Курс 6", color: "#111827", isCollapsed: false, order: 0 }],
  resourcesSnapshot: [], taskPassportsSnapshot: {},
});
const assignment = (resourceId: string, seconds: number): TaskAssignment => ({
  taskId: "video-1", resourceId, units: 100, actualDaily: { [DATE]: seconds / 3600 },
  actualHours: seconds / 3600,
});
const seconds = (hours: number) => Math.round(hours * 3600);
const recordedAssignment = (rowNumber: number, recordedSeconds: number): TaskAssignment => ({
  ...assignment("polina", recordedSeconds),
  actualProvenance: { [DATE]: [{
    source: "time-doctor", sourceFileName: "mba.csv", sourceHash: "mba", batchId: "time-doctor:mba",
    sourceRowId: `mba:row-${rowNumber}`, importedAt: "2026-10-14T00:00:00Z",
    operation: "append", seconds: recordedSeconds,
  }] },
});

describe("Time Doctor sequential batch parity", () => {
  it("keeps all four MBA source rows with independent cumulative video totals", () => {
    const rows = [decision(15, 1823), decision(16, 128),
      decision(17, 1576, { selectedTargetTaskId: "video-2" }),
      decision(18, 251, { selectedTargetTaskId: "video-2" })];
    const input = preview(rows, [], [task(), task("video-2")]);
    const conflicts = deriveTimeDoctorCompletedConflicts(input);
    expect(conflicts.map(item => item.decisionId)).toEqual(rows.map(row => row.id));
    expect(conflicts.flatMap(item => item.appliedSourceRows.map(row => row.rowNumber))).toEqual([15, 16, 17, 18]);
    expect(conflicts.map(item => seconds(item.mergedDaily[DATE]))).toEqual([1823, 1951, 1576, 1827]);
    const assessments = buildTimeDoctorDecisionAssessments({ preview: input });
    conflicts.forEach(item => expect(item.mergedDaily).toEqual(assessments.get(item.decisionId!)?.mergedDaily));
    expect(conflicts.map(item => item.key)).toEqual(rows.map(row => `${row.selectedTargetTaskId}|polina|${row.id}`));
    const resolved = deriveTimeDoctorCompletedConflicts(input, { [conflicts[1].key]: "keep-done" });
    expect(resolved[1].resolution).toBe("keep-done");
    expect(resolved[0].resolution).toBe("reopen");
  });

  it("parses the actual MBA video titles and seconds without coalescing their source identities", () => {
    const input = buildTimeDoctorImportPreview({
      csvText: ["Project,Task,User,Date,Time",
        "MBA RUS,6.1.1 проверка видео 2,Polina,2026-10-05,00:30:23",
        "MBA RUS,6.1.1 проверка видео 3,Polina,2026-10-05,00:02:08",
        "MBA RUS,6.1.2 проверка видео 2,Polina,2026-10-05,00:26:16",
        "MBA RUS,6.1.2 проверка видео 3,Polina,2026-10-05,00:04:11"].join("\n"),
      fileName: "mba.csv", sourceHash: "mba", tasks: [task(), { ...task("video-2"), name: "6.1.2 Проверка видео" }],
      assignments: [], groups: preview([]).groupsSnapshot,
      resources: [{ id: "polina", firstName: "Polina", lastName: "", roleId: null, color: "#111827",
        maxUnits: 40, hourlyRate: 10, isActive: true }],
      timeDoctorProjectName: "MBA RUS", importGroupLabel: "TD", getMappedGroupName: () => null,
    });
    input.decisions = input.decisions.map((row, index) => ({
      ...row, include: true, selectedTargetTaskId: index < 2 ? "video-1" : "video-2",
    }));
    const conflicts = deriveTimeDoctorCompletedConflicts(input);
    expect(conflicts).toHaveLength(4);
    expect(conflicts.flatMap(item => item.appliedSourceRows.map(row => seconds(row.hours)))).toEqual([1823, 128, 1576, 251]);
    expect(new Set(conflicts.flatMap(item => item.appliedSourceRows.map(row => row.sourceRowId))).size).toBe(4);
  });

  it.each([
    { durations: [600, 600] }, { durations: [600, 600, 600] },
    { durations: [600, 1, 12] }, { durations: [1, 1, 1] },
  ])(
    "preserves equal and sub-36-second new rows: $durations", ({ durations }) => {
      const input = preview(durations.map((value, index) => decision(index + 2, value)));
      const conflicts = deriveTimeDoctorCompletedConflicts(input);
      expect(conflicts).toHaveLength(durations.length);
      expect(seconds(conflicts.at(-1)!.mergedDaily[DATE])).toBe(durations.reduce((sum, value) => sum + value, 0));
      expect(buildTimeDoctorMaterializationPlan(input).decisions).toHaveLength(durations.length);
    },
  );

  it.each(["sum", "replace"] as const)("applies persisted daily %s once, then appends new source rows", policy => {
    const input = preview([decision(2, 600, { collisionPolicy: policy }),
      decision(3, 600, { collisionPolicy: policy }), decision(4, 12, { collisionPolicy: policy })],
    [assignment("polina", 7200)]);
    const conflicts = deriveTimeDoctorCompletedConflicts(input);
    expect(conflicts).toHaveLength(3);
    expect(seconds(conflicts.at(-1)!.mergedDaily[DATE])).toBe((policy === "sum" ? 7200 : 0) + 1212);
  });

  it("keeps seconds when summing a short first row into persisted daily work", () => {
    const input = preview([decision(2, 12, { collisionPolicy: "sum" })], [assignment("polina", 7200)]);
    expect(seconds(deriveTimeDoctorCompletedConflicts(input)[0].mergedDaily[DATE])).toBe(7212);
  });

  it("keeps missing policy blocking for a different employee on the same target and date", () => {
    const first = decision(2, 600);
    const second = decision(3, 600, { resourceId: "other" });
    const input = preview([first, second], [assignment("other", 7200)]);
    expect(getTimeDoctorDecisionBatchKey(first)).not.toBe(getTimeDoctorDecisionBatchKey(second));
    const assessments = buildTimeDoctorDecisionAssessments({ preview: input });
    expect(assessments.get(second.id)?.hasBlockingCollisionPolicy).toBe(true);
    expect(buildTimeDoctorMaterializationPlan(input).decisionIds.has(second.id)).toBe(false);
    expect(deriveTimeDoctorCompletedConflicts(input).map(item => item.decisionId)).toEqual([first.id]);
  });

  it("keeps independently selected replace policies separate for two employees", () => {
    const input = preview([decision(2, 600, { collisionPolicy: "replace" }),
      decision(3, 900, { resourceId: "other", collisionPolicy: "replace" })],
    [assignment("polina", 7200), assignment("other", 10800)]);
    expect(deriveTimeDoctorCompletedConflicts(input).map(item => seconds(item.mergedDaily[DATE]))).toEqual([600, 900]);
    expect(Array.from(buildTimeDoctorDecisionAssessments({ preview: input }).values())
      .map(item => seconds(item.mergedDaily[DATE]))).toEqual([600, 900]);
  });

  it("uses the remapped employee to continue one daily batch", () => {
    const first = decision(2, 600, { resourceId: "alias-a", collisionPolicy: "replace" });
    const second = decision(3, 12, { resourceId: "alias-b" });
    const input = preview([first, second], [assignment("polina", 7200)]);
    const conflicts = deriveTimeDoctorCompletedConflicts(input, undefined, () => "polina");
    expect(getTimeDoctorDecisionBatchKey(first, "polina")).toBe(getTimeDoctorDecisionBatchKey(second, "polina"));
    expect(conflicts.map(item => item.resourceId)).toEqual(["polina", "polina"]);
    expect(seconds(conflicts.at(-1)!.mergedDaily[DATE])).toBe(612);
  });

  it("does not accrue an already recorded exact file again", () => {
    const input = preview([decision(2, 600), decision(3, 900)], [{
      ...assignment("polina", 1500), actualProvenance: { [DATE]: [
        ...recordedAssignment(2, 600).actualProvenance![DATE],
        ...recordedAssignment(3, 900).actualProvenance![DATE],
      ] },
    }]);
    expect(deriveTimeDoctorCompletedConflicts(input)).toEqual([]);
    expect(buildTimeDoctorMaterializationPlan(input).decisions).toEqual([]);
  });

  it("preserves persisted provenance when new rows precede known rows", () => {
    const input = preview([decision(2, 300, { collisionPolicy: "sum" }),
      decision(3, 7200), decision(4, 500)], [recordedAssignment(3, 7200)]);
    const conflicts = deriveTimeDoctorCompletedConflicts(input);
    expect(conflicts.map(item => item.decisionId)).toEqual(["decision-2", "decision-4"]);
    expect(seconds(conflicts.at(-1)!.mergedDaily[DATE])).toBe(8000);
    const plan = buildTimeDoctorMaterializationPlan(input);
    expect(plan.decisions.map(item => item.id)).toEqual(["decision-2", "decision-4"]);
  });

  it("does not transfer a daily policy to another date", () => {
    const nextDate = "2026-10-06";
    const second = decision(3, 900, { incomingDaily: { [nextDate]: 0.25 }, dateKeys: [nextDate],
      sourceRows: [{ sourceRowId: "mba:row-3", rowNumber: 3, dateKey: nextDate, hours: 0.25 }] });
    const input = preview([decision(2, 600), second], [{
      ...assignment("polina", 7200), actualDaily: { [nextDate]: 2 },
    }]);
    expect(buildTimeDoctorDecisionAssessments({ preview: input }).get(second.id)?.hasBlockingCollisionPolicy).toBe(true);
    expect(deriveTimeDoctorCompletedConflicts(input)).toHaveLength(1);
  });

  it("keeps missing policy blocking on the first persisted daily collision", () => {
    const input = preview([decision(2, 600), decision(3, 900)], [assignment("polina", 7200)]);
    expect(deriveTimeDoctorCompletedConflicts(input)).toEqual([]);
    expect(buildTimeDoctorMaterializationPlan(input).decisions).toEqual([]);
  });

  it("keeps newly created and same-run completed targets on the regular path", () => {
    const input = preview([decision(2, 600, { selectedTargetTaskId: null, createNewTaskConfirmed: true,
      completionAction: "mark-done" }), decision(3, 12, { selectedTargetTaskId: null,
      createNewTaskConfirmed: true, completionAction: "mark-done" })], [], []);
    expect(buildTimeDoctorMaterializationPlan(input).decisions).toHaveLength(2);
    expect(deriveTimeDoctorCompletedConflicts(input)).toEqual([]);
    expect(shouldApplyTimeDoctorRegularTargetDecision({ initialTargetStatus: "todo",
      currentTargetStatus: "done" })).toBe(true);
  });
});
