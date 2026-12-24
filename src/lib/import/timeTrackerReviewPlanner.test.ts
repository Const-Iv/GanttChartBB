import { assignTeams, emptyAnswers, reviewIssues, matchesHoursReview, type HoursProposal } from "./hoursReview";
import { hoursDraft, restoreAnswers } from "./hoursDraft";
import { describe, expect, it } from "vitest";
import type { TimeTrackerReport, TimeTrackerRow } from "@/lib/timeTrackerConnection";
import type { ActualWorkSourceRef, AdministrativeWorkloadFact } from "@/lib/types";
import { buildTimeTrackerReviewPreview } from "./timeTrackerReview";
import { buildTimeTrackerPreview, createTimeTrackerDraft, type TimeTrackerDomainState, type TimeTrackerSnapshot } from "./timeTrackerImport";
import {
  assessTimeDoctorDecision,
  buildTimeDoctorDecisionAssessments,
  buildTimeDoctorImportEffectSummary,
  buildTimeDoctorImportPreview,
  buildTimeDoctorMaterializationPlan,
  getTimeDoctorEffectiveTargetIdentityKey,
} from "./timeDoctorImportPlanner";
import { prepareTimeTrackerReviewBase } from "./timeTrackerReviewSource";

const DAY = "2026-11-12";
type MutableDomain = { [K in keyof TimeTrackerDomainState]: TimeTrackerDomainState[K] extends readonly (infer Item)[] ? Item[] : TimeTrackerDomainState[K] };
const attempt: TimeTrackerSnapshot["attempt"] = { entryId: "review", changeId: "change-review", createdAt: Date.parse("2026-11-16T10:00:00Z"), importedAt: new Date("2026-11-16T10:00:00Z") };
const row = (seconds = 3600, patch: Partial<TimeTrackerRow> = {}): TimeTrackerRow => {
  const memberId = patch.memberId ?? "member";
  const taskId = patch.taskId ?? "external-task";
  const date = patch.date ?? DAY;
  const startSec = Date.parse(`${date}T10:00:00Z`) / 1000;
  return { projectId: "project", projectName: "Project", memberId, memberName: "Иван Иванов", memberEmail: `${memberId}@example.org`, taskId, taskName: "Разработка", date, seconds,
    sources: [{ id: `${memberId}:${taskId}:${date}`, sourceId: `${memberId}:${taskId}:${date}`, startSec, endSec: startSec + seconds, originalStartSec: startSec, originalEndSec: startSec + seconds, seconds, timeSource: "tracked", platformOrigin: "macos" }], ...patch };
};
const report = (rows = [row()]): TimeTrackerReport => ({ source: "time-tracker", companyId: "company", companyTimezone: "UTC", projectId: "project", projectName: "Project", from: DAY, to: DAY, countedSeconds: rows.reduce((sum, item) => sum + item.seconds, 0), complete: true, rows });
const domain = (): MutableDomain => ({
  tasks: [{ id: "task", name: "Разработка", startDate: new Date(`${DAY}T12:00:00Z`), duration: 1, dependencies: [], status: "todo", groupId: "group", parentId: null, isParent: false, isCollapsed: false, level: 0, order: 0, work: 8, progress: 0, assignedResources: ["resource"] }],
  groups: [{ id: "group", name: "Group", color: "#111", order: 0, isCollapsed: false }],
  resources: [{ id: "resource", firstName: "Иван", lastName: "Иванов", hourlyRate: 60, maxUnits: 40, isActive: true, roleId: null, color: "#111" }],
  resourceRates: [], resourceLoads: [], resourceCalendars: [], assignments: [{ taskId: "task", resourceId: "resource", units: 100, actualHours: 0 }], administrativeWorkloadFacts: [],
});
const review = (input = report(), state = domain()) => buildTimeTrackerReviewPreview({ report: input, snapshot: { domain: state, attempt, projectRevision: 1 }, sourceHash: "review-hash", getMappedGroupName: () => null });
const imported = (input = report(), state = domain()): MutableDomain => {
  const { draft } = createTimeTrackerDraft({ report: input, domain: state, attempt });
  const result = buildTimeTrackerPreview({ report: input, domain: state, attempt, draft, sourceHash: "initial" }).domainAfter;
  return { ...result, tasks: [...result.tasks], groups: [...result.groups], resources: [...result.resources], assignments: [...result.assignments], administrativeWorkloadFacts: [...result.administrativeWorkloadFacts], resourceRates: [...result.resourceRates], resourceLoads: [...result.resourceLoads], resourceCalendars: [...result.resourceCalendars] };
};
const summary = (preview: ReturnType<typeof review>) => buildTimeDoctorImportEffectSummary({ preview, resources: preview.resourcesSnapshot, resourceRates: [] });
const manualRef = (seconds: number): ActualWorkSourceRef => ({ source: "time-doctor", sourceFileName: "previous.csv", sourceHash: "td-hash", sourceRowId: "td-row", batchId: "td-batch", importedAt: "2026-11-10T10:00:00Z", operation: "append", seconds });

describe("Time Tracker with the shared import planner", () => {
  it("uses the previous rate for withdrawals and the new rate for the corrected time",()=>{
    const p=review(report([row(1800)]),imported());
    const amount=buildTimeDoctorImportEffectSummary({preview:p,resources:p.resourcesSnapshot,originalRates:[],
      resourceRates:[{id:"rate",resourceId:"resource",effectiveDate:new Date(DAY+"T12:00:00Z"),hourlyRate:90}]});
    expect(amount.existingAmount).toBe(60);
    expect(amount.resultingAmount).toBe(45);
    expect(amount.totalAmount).toBe(-15);
  });
  it("detects reductions and removals and keeps excluded contributions intact",()=>{
    const state=imported();
    for(const incoming of [report([]),report([row(1801)])]){
      const p=review(incoming,state);
      const result=reviewIssues(p,emptyAnswers(),[],new Map(),new Set());
      expect(result.blocked).toBe(true);
      expect(result.cuts.get(p.decisions[0].id)).toBe(3600-incoming.countedSeconds);
      p.decisions[0].include=false;
      expect(reviewIssues(p,emptyAnswers(),[],new Map(),new Set()).blocked).toBe(false);
      expect(prepareTimeTrackerReviewBase(p).assignmentsSnapshot).toEqual(p.assignmentsSnapshot);
    }
  });
  it("separates the planned team from source authors, resolves aliases and permits explicit zero",()=>{
    const p=review(report([row(),row(600,{memberId:"other",memberName:"Another Member"})]));
    p.decisions.forEach(d=>{d.selectedTargetTaskId="task";d.include=true;});
    const a=emptyAnswers();
    const issues=()=>reviewIssues(p,a,[],new Map(),new Set());
    expect(issues().questions.has("task")).toBe(true);
    a.teams.task=["resource"];
    expect(issues().blocked).toBe(true);
    a.zero.push(p.newResources[0].id);
    expect(issues().blocked).toBe(false);
    p.newResources[0].matchedResourceId="resource";
    expect(issues().members.get("task")?.size).toBe(1);
    const assignments=["a","b","c","historical"].map(resourceId=>({taskId:"task",resourceId,units:100,actualHours:2}));
    const result=assignTeams(p.tasksSnapshot,assignments,new Map([["task",["a","b","c"]]]));
    expect(result.assignments.map(a=>a.units)).toEqual([34,33,33,0]);
    expect(result.assignments.map(a=>a.actualHours)).toEqual([2,2,2,2]);
  });
  it("invalidates answers after rate or task changes without dropping unrelated answers",()=>{
    const p=review();
    const draft=hoursDraft(p,1,emptyAnswers(),"tasks",new Set([p.decisions[0].id]),{},[],null);
    expect(restoreAnswers(review(),draft,[]).pinned.size).toBe(1);
    const changed=domain();
    changed.resources[0].hourlyRate=12;
    expect(restoreAnswers(review(report(),changed),draft,[]).invalidated).toBe(1);
  });
  it("fails independent readback on any field even when totals and revision agree",()=>{
    const after={tasksData:domain().tasks,importHistory:[{id:"entry",appliedRevision:2,importedAt:new Date()}]};
    const proposal={revision:2,after,entry:{id:"entry"}} as unknown as HoursProposal;
    const saved=structuredClone(proposal.after);
    saved.importHistory![0].importedAt=new Date(1);
    expect(matchesHoursReview(proposal,saved,2)).toBe(true);
    expect(matchesHoursReview(proposal,saved,3)).toBe(false);
    saved.tasksData[0].duration++;
    expect(matchesHoursReview(proposal,saved,2)).toBe(false);
  });
  it("keeps equal employee names and equal task names distinct by external identity", () => {
    const state = { ...domain(), tasks: [], assignments: [], resources: [] };
    const preview = review(report([row(), row(3600, { memberId: "another-member" }), row(3600, { taskId: "another-task" })]), state);
    expect(preview.blocked).toEqual([]);
    expect(preview.decisions).toHaveLength(3);
    expect(preview.newResources).toHaveLength(2);
    expect(new Set(preview.decisions.map(item => item.targetIdentityKey)).size).toBe(3);
    expect(new Set(preview.decisions.map(item => getTimeDoctorEffectiveTargetIdentityKey(item))).size).toBe(3);
    expect(preview.decisions[0].resourceId).toBe(preview.decisions[2].resourceId);
    expect(preview.decisions[0].resourceId).not.toBe(preview.decisions[1].resourceId);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(3);
  });

  it("withdraws selected previous own facts transiently and reports original-to-result delta", () => {
    const state = imported();
    const before = structuredClone(state);
    const preview = review(report([row(7200)]), state);
    const prepared = prepareTimeTrackerReviewBase(preview);
    expect(prepared.assignmentsSnapshot[0].actualHours).toBe(0);
    expect(preview.assignmentsSnapshot[0].actualHours).toBe(1);
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.mergedActualHours).toBe(2);
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 2, totalHours: 1, totalAmount: 60 });
    expect(summary(preview).decisionEffects[0]).toMatchObject({ existingHours: 1, resultingHours: 2, deltaHours: 1 });
    expect(state).toEqual(before);
    expect(prepareTimeTrackerReviewBase(prepared)).toBe(prepared);
  });

  it("accepts zero-hour removal only with an explicit provider source-row override", () => {
    const state = imported();
    const preview = review(report([]), state);
    expect(preview.blocked).toEqual([]);
    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0].sourceRows?.[0]).toMatchObject({ hours: 0, timeTracker: { reference: null, previous: { taskId: "task" } } });
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(1);
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 0, totalHours: -1, totalAmount: -60 });
    const ordinary = buildTimeDoctorImportPreview({ csvText: `Project,User,Task,Date,Time Tracked (Digital)\nProject,Иван Иванов,Разработка,11/12/2026,0:00:00`, fileName: "ordinary.csv", tasks: state.tasks, assignments: state.assignments, groups: state.groups, resources: state.resources, timeDoctorProjectName: "Project", importGroupLabel: "Import", getMappedGroupName: () => null });
    expect(ordinary.decisions).toHaveLength(0);
    expect(ordinary.blocked[0].skipKind).toBe("invalid-time");
  });

  it("keeps excluded and unchanged own records intact", () => {
    const state = imported();
    const duplicate = review(report(), state);
    expect(duplicate.decisions[0]).toMatchObject({ include: false, autoSkipKind: "duplicate" });
    expect(prepareTimeTrackerReviewBase(duplicate).assignmentsSnapshot).toBe(duplicate.assignmentsSnapshot);
    expect(summary(duplicate).totalHours).toBe(0);
    const changed = review(report([row(7200)]), state);
    changed.decisions[0].include = false;
    expect(prepareTimeTrackerReviewBase(changed).assignmentsSnapshot).toBe(changed.assignmentsSnapshot);
    expect(buildTimeDoctorMaterializationPlan(changed).decisions).toEqual([]);
    expect(summary(changed).totalHours).toBe(0);
  });

  it("adds a second own source row of equal duration instead of treating equal hours as a duplicate", () => {
    const state = imported();
    const preview = review(report([row(), row(3600, { taskId: "another-task" })]), state);
    const incoming = preview.decisions.find(item => item.sourceRows?.[0].timeTracker?.reference?.sourceTaskId === "another-task")!;
    expect(incoming.include).toBe(true);
    const assessment = buildTimeDoctorDecisionAssessments({ preview }).get(incoming.id)!;
    expect(assessment.duplicateDateKeys).toEqual([]);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.mergedActualHours).toBe(2);
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 2, totalHours: 1 });
  });

  it.each(["sum", "replace"] as const)("requires an explicit %s choice for mixed provider/manual facts", policy => {
    const state = imported();
    state.assignments[0] = { ...state.assignments[0], actualHours: 2, actualDaily: { [DAY]: 2 }, actualProvenance: { [DAY]: [...state.assignments[0].actualProvenance![DAY], manualRef(3600)] } };
    const preview = review(report([row(7200)]), state);
    expect(assessTimeDoctorDecision(preview.decisions[0], preview).hasBlockingCollisionPolicy).toBe(true);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toEqual([]);
    preview.decisions[0].collisionPolicy = policy;
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.mergedActualHours).toBe(policy === "sum" ? 3 : 2);
    expect(summary(preview)).toMatchObject({ existingHours: 2, resultingHours: policy === "sum" ? 3 : 2, totalHours: policy === "sum" ? 1 : 0 });
  });

  it("requires a choice for equal foreign hours and preserves them when only own records disappear", () => {
    const state = domain();
    state.assignments[0] = { ...state.assignments[0], actualHours: 1, actualDaily: { [DAY]: 1 }, actualProvenance: { [DAY]: [manualRef(3600)] } };
    const incoming = review(report(), state);
    expect(assessTimeDoctorDecision(incoming.decisions[0], incoming).hasBlockingCollisionPolicy).toBe(true);
    const previous = imported();
    previous.assignments[0] = { ...previous.assignments[0], actualHours: 2, actualDaily: { [DAY]: 2 }, actualProvenance: { [DAY]: [...previous.assignments[0].actualProvenance![DAY], manualRef(3600)] } };
    const removal = review(report([]), previous);
    const assessment = assessTimeDoctorDecision(removal.decisions[0], removal);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.mergedActualHours).toBe(1);
    expect(summary(removal)).toMatchObject({ existingHours: 2, resultingHours: 1, totalHours: -1 });
  });

  it.each([7200, 0])("shows correct administrative withdrawal before adding %i seconds", seconds => {
    const source = report([row(3600, { taskName: "Daily" })]);
    const state = imported(source);
    const current = seconds ? report([row(seconds, { taskName: "Daily" })]) : report([]);
    const preview = review(current, state);
    expect(preview.decisions[0].administrativeCategory).toBe("daily");
    expect(prepareTimeTrackerReviewBase(preview).administrativeWorkloadFactsSnapshot).toEqual([]);
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: seconds / 3600, totalHours: seconds / 3600 - 1 });
  });

  it("automatically sums administrative contributions from the same source scope", () => {
    const state = imported(report([row(3600, { taskName: "Daily" })]));
    const preview = review(report([row(3600, { taskName: "Daily" }), row(3600, { taskId: "another-daily", taskName: "Daily" })]), state);
    const incoming = preview.decisions.find(item => item.include)!;
    const assessment = assessTimeDoctorDecision(incoming, preview);
    expect(assessment.duplicateDateKeys).toEqual([]);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.mergedActualHours).toBe(2);
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 2, totalHours: 1 });
  });

  it.each(["sum", "replace"] as const)("requires and applies explicit %s for positive mixed administrative hours", policy => {
    const state = imported(report([row(3600, { taskName: "Daily" })]));
    state.administrativeWorkloadFacts[0] = { ...state.administrativeWorkloadFacts[0], hours: 2, provenance: [...state.administrativeWorkloadFacts[0].provenance!, manualRef(3600)] };
    const before = structuredClone(state);
    const preview = review(report([row(7200, { taskName: "Daily" })]), state);
    const blocked = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(blocked.conflictDateKeys).toEqual([DAY]);
    expect(blocked.hasBlockingCollisionPolicy).toBe(true);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toEqual([]);
    preview.decisions[0].collisionPolicy = policy;
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.mergedActualHours).toBe(policy === "sum" ? 3 : 2);
    expect(summary(preview)).toMatchObject({ existingHours: 2, resultingHours: policy === "sum" ? 3 : 2, totalHours: policy === "sum" ? 1 : 0, totalAmount: policy === "sum" ? 60 : 0 });
    expect(state).toEqual(before);
  });

  it("requires a choice for equal manual administrative hours, but safely removes only own missing hours", () => {
    const state = domain();
    state.administrativeWorkloadFacts = [{ id: "manual-daily", resourceId: "resource", date: new Date(`${DAY}T12:00:00Z`), category: "daily", hours: 1 }];
    const incoming = review(report([row(3600, { taskName: "Daily" })]), state);
    expect(assessTimeDoctorDecision(incoming.decisions[0], incoming).hasBlockingCollisionPolicy).toBe(true);
    const previous = imported(report([row(3600, { taskName: "Daily" })]));
    previous.administrativeWorkloadFacts[0] = { ...previous.administrativeWorkloadFacts[0], hours: 2, provenance: [...previous.administrativeWorkloadFacts[0].provenance!, manualRef(3600)] };
    const removal = review(report([]), previous);
    expect(assessTimeDoctorDecision(removal.decisions[0], removal).hasBlockingCollisionPolicy).toBe(false);
    expect(summary(removal)).toMatchObject({ existingHours: 2, resultingHours: 1, totalHours: -1, totalAmount: -60 });
  });

  it("replaces a mixed administrative cell once and then appends subsequent rows from the current report", () => {
    const state = domain();
    state.administrativeWorkloadFacts = [{ id: "manual-daily", resourceId: "resource", date: new Date(`${DAY}T12:00:00Z`), category: "daily", hours: 1, provenance: [manualRef(3600)] }];
    const preview = review(report([row(7200, { taskName: "Daily" }), row(10800, { taskId: "another-daily", taskName: "Daily" })]), state);
    preview.decisions.forEach(item => { item.collisionPolicy = "replace"; });
    const assessments = [...buildTimeDoctorDecisionAssessments({ preview }).values()];
    expect(assessments.map(item => item.mergedActualHours)).toEqual([2, 5]);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(2);
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 5, totalHours: 4 });
  });

  it("counts both the withdrawal at the old target and the addition at a newly chosen target", () => {
    const state = imported();
    state.tasks.push({ ...state.tasks[0], id: "other-task", name: "Другая работа" });
    state.assignments.push({ taskId: "other-task", resourceId: "resource", units: 100, actualHours: 0 });
    const preview = review(report([row(7200)]), state);
    preview.decisions[0].selectedTargetTaskId = "other-task";
    expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 2, totalHours: 1 });
  });

  it("counts several selected withdrawals from the same target cell exactly once", () => {
    const state = imported(report([row(), row(3600, { taskId: "another-task" })]));
    const preview = review(report([row(7200), row(10800, { taskId: "another-task" })]), state);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(2);
    expect(summary(preview)).toMatchObject({ existingHours: 2, resultingHours: 5, totalHours: 3, totalAmount: 180 });
    expect(summary(preview).decisionEffects.reduce((sum, effect) => sum + effect.deltaHours, 0)).toBe(3);
  });

  it.each(["Pacific/Kiritimati", "America/Los_Angeles"])("keeps administrative company-day keys in browser timezone %s", browserTimeZone => {
    const previousTimezone = process.env.TZ;
    process.env.TZ = browserTimeZone;
    try {
      const state = imported(report([row(3600, { taskName: "Daily" })]));
      const preview = review(report([row(7200, { taskName: "Daily" })]), state);
      expect(summary(preview)).toMatchObject({ existingHours: 1, resultingHours: 2, totalHours: 1 });
    } finally {
      if (previousTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = previousTimezone;
    }
  });

  it("retains unrelated administrative facts when preparing a selected replacement", () => {
    const state = imported(report([row(3600, { taskName: "Daily" })]));
    const unrelated: AdministrativeWorkloadFact = { id: "manual-admin", date: new Date(`${DAY}T12:00:00Z`), category: "weekly", resourceId: "resource", hours: 2 };
    state.administrativeWorkloadFacts.push(unrelated);
    const preview = review(report([row(7200, { taskName: "Daily" })]), state);
    expect(prepareTimeTrackerReviewBase(preview).administrativeWorkloadFactsSnapshot).toEqual([unrelated]);
    expect(summary(preview).totalHours).toBe(1);
  });

  it("materializes an equal-hour explicit replacement because the source provenance changes", () => {
    const state = domain();
    state.assignments[0] = { ...state.assignments[0], actualHours: 1, actualDaily: { [DAY]: 1 }, actualProvenance: { [DAY]: [manualRef(3600)] } };
    const preview = review(report(), state);
    preview.decisions[0].collisionPolicy = "replace";
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(assessment.hasBlockingCollisionPolicy).toBe(false);
    expect(assessment.appliedSourceRows).toHaveLength(1);
    expect(buildTimeDoctorMaterializationPlan(preview).decisions).toHaveLength(1);
    expect(summary(preview).totalHours).toBe(0);
  });

  it.each(["regular", "administrative"])("preserves excluded Time Tracker contributions during %s replacement", kind => {
    const taskName = kind === "administrative" ? "Daily" : "Разработка";
    const state = imported(report([row(3600, { taskName }), row(3600, { taskId: "protected", taskName })]));
    if (kind === "administrative") state.administrativeWorkloadFacts[0] = { ...state.administrativeWorkloadFacts[0], hours: 3, provenance: [...state.administrativeWorkloadFacts[0].provenance!, manualRef(3600)] };
    else state.assignments[0] = { ...state.assignments[0], actualHours: 3, actualDaily: { [DAY]: 3 }, actualProvenance: { [DAY]: [...state.assignments[0].actualProvenance![DAY], manualRef(3600)] } };
    const preview = review(report([row(7200, { taskName })]), state);
    const selected = preview.decisions.find(item => item.sourceRows?.[0].timeTracker?.reference)!;
    preview.decisions.filter(item => item !== selected).forEach(item => { item.include = false; });
    selected.collisionPolicy = "replace";
    const assessment = assessTimeDoctorDecision(selected, preview);
    expect(assessment.mergedActualHours).toBe(3);
    expect(summary(preview)).toMatchObject({ existingHours: 3, resultingHours: 3, totalHours: 0, totalAmount: 0 });
  });

  it.each(["regular", "administrative"])("keeps exact remaining seconds after a %s one-second removal", kind => {
    const taskName = kind === "administrative" ? "Daily" : "Разработка";
    const state = imported(report([row(1, { taskName }), row(2, { taskId: "protected", taskName })]));
    const preview = review(report([row(2, { taskId: "protected", taskName })]), state);
    const removal = preview.decisions.find(item => item.sourceRows?.[0].timeTracker?.reference === null)!;
    expect(assessTimeDoctorDecision(removal, preview).mergedActualHours).toBeCloseTo(2 / 3600, 8);
    expect(summary(preview).totalHours).toBe(-0.0003);
  });

  it("rounds money once after aggregating one-second contributions across days", () => {
    const state = domain(); state.resources[0].hourlyRate = 10;
    const input = report([row(1), row(1, { date: "2026-11-13" })]); input.to = "2026-11-13";
    const result = summary(review(input, state));
    expect(result).toMatchObject({ totalAmount: 0.01, incomingAmount: 0.01, resultingAmount: 0.01 });
    expect(result.rows[0].amount).toBe(0.01);
  });

  it("aggregates raw costs across employees before rounding the grand total", () => {
    const state = domain(); state.resources[0].hourlyRate = 10;
    state.resources.push({ ...state.resources[0], id: "second-resource", firstName: "Пётр", lastName: "Петров" });
    state.tasks[0].assignedResources = ["resource", "second-resource"];
    state.assignments.push({ taskId: "task", resourceId: "second-resource", units: 100, actualHours: 0 });
    const preview = review(report([row(1), row(1, { memberId: "second-member", memberName: "Пётр Петров" })]), state);
    const result = summary(preview);
    expect(result.rows).toHaveLength(2);
    expect(result.rows.map(item => item.amount)).toEqual([0, 0]);
    expect(result.totalAmount).toBe(0.01);
  });

  it("aggregates exact source seconds when sequential days materialize the same assignment", () => {
    const input = report([row(1), row(2, { date: "2026-11-13" })]); input.to = "2026-11-13";
    const preview = review(input);
    const assessments = [...buildTimeDoctorDecisionAssessments({ preview }).values()];
    expect(assessments[1].mergedActualHours).toBe(0.00083333);
    expect(assessments[1].targetAssignment?.actualProvenance?.[DAY]?.[0].seconds).toBe(1);
    expect(summary(preview).totalHours).toBe(0.0008);
  });

  it("does not turn daily display rounding into legacy undated work", () => {
    const input = report([row(3), row(3, { date: "2026-11-13" }), row(3, { date: "2026-11-14" })]); input.to = "2026-11-14";
    const assessments = [...buildTimeDoctorDecisionAssessments({ preview: review(input) }).values()];
    expect(assessments[2].legacyUndatedHours).toBe(0);
    expect(assessments[2].appliedDaily).not.toHaveProperty(DAY);
    expect(assessments[2].mergedActualHours).toBe(0.0025);
  });

  it("preserves old Time Doctor days when their rounded sum differs from exact seconds", () => {
    const state = domain();
    const oldDay = "2026-09-02";
    const otherDay = "2026-09-03";
    state.tasks[0].startDate = new Date(`${oldDay}T12:00:00Z`);
    const actualDaily = { [oldDay]: 0.48666667, [otherDay]: 0.00027778 };
    state.assignments[0] = {
      ...state.assignments[0],
      actualHours: 0.48694445,
      actualDaily,
      actualProvenance: {
        [oldDay]: [manualRef(1752)],
        [otherDay]: [{ ...manualRef(1), sourceRowId: "td-other-day" }],
      },
    };
    const preview = review(report([row(874)]), state);
    const assessment = assessTimeDoctorDecision(preview.decisions[0], preview);
    expect(assessment.legacyUndatedHours).toBe(0);
    expect(assessment.mergedDaily).toEqual({ ...actualDaily, [DAY]: 0.24277778 });
    expect(assessment.mergedActualHours).toBe(0.72972222);
  });

  it.each(["regular", "administrative"])("preserves a foreign Time Tracker reference during %s replacement", kind => {
    const taskName = kind === "administrative" ? "Daily" : "Разработка";
    const state = imported(report([row(1, { taskName }), row(2, { taskId: "protected", taskName })]));
    const refs = kind === "administrative" ? state.administrativeWorkloadFacts[0].provenance! : state.assignments[0].actualProvenance![DAY];
    const protectedRef = refs.find(ref => ref.sourceTaskId === "protected")!;
    protectedRef.sourceCompanyId = "foreign-company";
    protectedRef.sourceRowId = `time-tracker:${JSON.stringify(["foreign-company", "project", "member", "protected", DAY])}`;
    const preview = review(report([row(2, { taskName })]), state);
    preview.decisions[0].collisionPolicy = "replace";
    expect(assessTimeDoctorDecision(preview.decisions[0], preview).mergedActualHours).toBe(0.00111111);
    expect(summary(preview).totalHours).toBe(0.0003);
  });
});
