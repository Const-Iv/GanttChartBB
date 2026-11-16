import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type { ActualWorkSourceRef, TaskAssignment } from "@/lib/types";
import type { TimeDoctorImportPreview, TimeDoctorSourceRowRef } from "./timeDoctorImportPlanner";
import { appendTimeTrackerReviewReferences, getTimeTrackerReviewAssignmentHours, getTimeTrackerReviewCellHours, prepareTimeTrackerReviewBase } from "./timeTrackerReviewSource";
const { timeTrackerReviewInternals: { assignmentTotal } } = createRequire(import.meta.url)("../../../backend/src/timeTrackerImportValidation");
const DAY = "2026-11-16";
const h = (seconds: number) => Math.round((seconds / 3600 + Number.EPSILON) * 1e8) / 1e8;
const round = (hours: number) => Math.round((hours + Number.EPSILON) * 1e8) / 1e8;
const reference = (member: string, seconds: number, project = "project", date = DAY): ActualWorkSourceRef => ({ source: "time-tracker", sourceFileName: "Time Tracker API", sourceHash: "hash", batchId: "batch", sourceRowId: `time-tracker:${JSON.stringify(["company", project, member, "external-task", date])}`, importedAt: "2026-11-16T10:00:00Z", operation: "append", seconds, sourceCompanyId: "company", sourceProjectId: project, sourceTimezone: "UTC", sourceMemberId: member, sourceTaskId: "external-task", sourceMemberName: member, sourceTaskName: "Task", sourceSlices: [] });
const td = (seconds = 3600): ActualWorkSourceRef => ({ ...reference("td", seconds), source: "time-doctor", sourceRowId: "td-row" });
const row = (ref: ActualWorkSourceRef, incoming: ActualWorkSourceRef | null = ref): TimeDoctorSourceRowRef => ({ sourceRowId: ref.sourceRowId, rowNumber: 2, dateKey: DAY, hours: incoming ? incoming.seconds / 3600 : 0, timeTracker: { reference: incoming, previous: { taskId: "task", resourceId: "resource", dateKey: DAY, reference: ref } } });
const assignment = (hours: number, refs: ActualWorkSourceRef[]): TaskAssignment => ({ taskId: "task", resourceId: "resource", units: 100, actualHours: hours, actualDaily: { [DAY]: hours }, actualProvenance: { [DAY]: refs } });
const base = (value: TaskAssignment, rows: TimeDoctorSourceRowRef[], included = true) => ({ assignmentsSnapshot: [value], administrativeWorkloadFactsSnapshot: [], timeTracker: {}, decisions: [{ include: included, sourceRows: rows }] } as unknown as TimeDoctorImportPreview);

describe("Time Tracker review exact seconds and protected sources", () => {
  it("treats vanished rows as withdrawal even if a stale replacement choice was supplied", () => {
    const own = reference("gone", 3600);
    const foreign = td();
    const result = appendTimeTrackerReviewReferences({ assignment: assignment(2, [own, foreign]), rows: [row(own, null)], policy: "replace" });
    expect(result).toEqual({ [DAY]: [foreign] });
  });

  it("withdraws one of three seconds without inventing negative manual residue", () => {
    const one = reference("one", 1);
    const two = reference("two", 2);
    const source = assignment(h(3), [one, two]);
    const result = prepareTimeTrackerReviewBase(base(source, [row(one, null)]));
    expect(result.assignmentsSnapshot[0].actualDaily![DAY]).toBe(h(2));
    expect(result.assignmentsSnapshot[0].actualHours).toBe(h(2));
    expect(result.assignmentsSnapshot[0].actualProvenance![DAY]).toEqual([two]);
    expect(source.actualDaily![DAY]).toBe(h(3));
    const withoutBoth = prepareTimeTrackerReviewBase(base(result.assignmentsSnapshot[0], [row(two, null)]));
    expect(withoutBoth.assignmentsSnapshot[0].actualHours).toBe(0);
    expect(withoutBoth.assignmentsSnapshot[0].actualDaily).toEqual({});
  });
  it("keeps manual/TD residue and every excluded or foreign Time Tracker ref while stripping selected own", () => {
    const selected = reference("selected", 1);
    const excluded = reference("excluded", 2);
    const foreign = reference("foreign", 4, "other-project");
    const doctor = td();
    const source = assignment(round(1.25 + h(7)), [doctor, selected, excluded, foreign]);
    const result = prepareTimeTrackerReviewBase(base(source, [row(selected, null)]));
    const after = result.assignmentsSnapshot[0];
    expect(after.actualDaily![DAY]).toBe(round(1.25 + h(6)));
    expect(after.actualProvenance![DAY]).toEqual([doctor, excluded, foreign]);
    expect(after.actualProvenance![DAY][2]).toBe(foreign);
    const untouched = prepareTimeTrackerReviewBase(base(source, [row(selected, null)], false));
    expect(untouched.assignmentsSnapshot[0]).toBe(source);
  });
  it("recomputes assignment totals across rounded one-second days from exact provenance", () => {
    const first = reference("one", 1);
    const second = reference("two", 1, "project", "2026-11-17");
    const third = reference("three", 1, "project", "2026-11-18");
    const source: TaskAssignment = { ...assignment(h(3), [first]), actualDaily: { [DAY]: h(1), "2026-11-17": h(1), "2026-11-18": h(1) }, actualProvenance: { [DAY]: [first], "2026-11-17": [second], "2026-11-18": [third] } };
    expect(getTimeTrackerReviewAssignmentHours(source)).toBe(h(3));
    const result = prepareTimeTrackerReviewBase(base(source, [row(first, null)]));
    expect(result.assignmentsSnapshot[0].actualHours).toBe(h(2));
  });
  it("preserves existing undated actual hours during in-memory preparation", () => {
    const one = reference("one", 1);
    const source = assignment(round(2 + h(1)), [one]);
    source.actualDaily![DAY] = h(1);
    expect(prepareTimeTrackerReviewBase(base(source, [row(one, null)])).assignmentsSnapshot[0].actualHours).toBe(2);
  });
  it("rebuilds exact seconds for sum, replace and own corrections without rounded subtraction", () => {
    const own = reference("own", 1);
    const corrected = { ...own, seconds: 2 };
    const foreign = reference("foreign", 2, "foreign");
    const excluded = reference("excluded", 3);
    const refs = [own, foreign, excluded, td()];
    const existingHours = round(1.12345678 + h(6));
    expect(getTimeTrackerReviewCellHours(existingHours, refs, [row(own, corrected)], "sum")).toBe(round(1.12345678 + h(7)));
    expect(getTimeTrackerReviewCellHours(existingHours, refs, [row(own, corrected)], null)).toBe(round(1.12345678 + h(7)));
    expect(getTimeTrackerReviewCellHours(existingHours, refs, [row(own, corrected)], "replace")).toBe(h(7));
    expect(getTimeTrackerReviewCellHours(h(3), [own, foreign], [row(own, null)], null)).toBe(h(2));
  });
  it("replace drops TD refs while preserving excluded own and every foreign TT ref", () => {
    const own = reference("own", 1);
    const excluded = reference("excluded", 2);
    const foreign = reference("foreign", 3, "foreign");
    const updated = { ...own, seconds: 4 };
    const source = assignment(round(1 + h(6)), [td(), own, excluded, foreign]);
    const result = appendTimeTrackerReviewReferences({ assignment: source, rows: [row(own, updated)], policy: "replace" })![DAY];
    expect(result).toEqual([excluded, foreign, { ...updated, operation: "replace" }]);
    expect(result[0]).toBe(excluded);
    expect(result[1]).toBe(foreign);
  });
  it("removal rows remove only their own reference and keep other TT metadata intact", () => {
    const own = reference("own", 1);
    const foreign = reference("foreign", 2, "foreign");
    const source = assignment(h(3), [own, foreign]);
    expect(appendTimeTrackerReviewReferences({ assignment: source, rows: [row(own, null)], policy: null })![DAY]).toEqual([foreign]);
    expect(appendTimeTrackerReviewReferences({ assignment: source, rows: [row(own, null)], policy: "replace" })![DAY]).toEqual([foreign]);
  });
  it("reuses unchanged canonical provenance byte-for-byte, including administrative calls without assignment", () => {
    const own = reference("own", 1);
    const incoming = { ...own, sourceHash: "new-hash", batchId: "new-batch", importedAt: "2026-11-17T10:00:00Z" };
    const result = appendTimeTrackerReviewReferences({ assignment: assignment(h(1), [own]), rows: [row(own, incoming)], policy: null })![DAY];
    expect(result[0]).toBe(own);
    const admin = row(own, incoming);
    admin.timeTracker!.previous!.taskId = null;
    expect(appendTimeTrackerReviewReferences({ rows: [admin], policy: "sum", destination: { taskId: null, resourceId: "resource" } })![DAY][0]).toBe(own);
  });
  it("matches backend assignment totals for explained TT/TD and manual cells", () => {
    const one = reference("own", 1);
    const two = reference("foreign", 2, "foreign");
    for (const value of [assignment(h(3), [one, two]), assignment(round(1.2 + h(3)), [one, two, td()]), assignment(2, []), { taskId: "task", resourceId: "resource", units: 100, actualHours: 5 }]) {
      expect(getTimeTrackerReviewAssignmentHours(value)).toBe(assignmentTotal(value));
    }
  });
  it("fails closed on cell hours smaller than the existing TT contribution", () => {
    const own = reference("own", 2);
    expect(() => getTimeTrackerReviewCellHours(h(1), [own], [row(own, null)], null)).toThrow();
    expect(() => prepareTimeTrackerReviewBase(base(assignment(h(1), [own]), [row(own, null)]))).toThrow();
  });
});
