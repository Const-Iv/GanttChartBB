import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
const require = createRequire(import.meta.url);
const { TimeTrackerImportError, timeTrackerGroupId, timeTrackerSourceRowId, collectTimeTrackerGroups, reconcileTimeTrackerImport } = require("../backend/src/timeTrackerImport.js");
const { companyDayBounds } = require("../backend/src/timeTrackerApi.js");

const DAY = "2026-11-10";
const sec = (value: string) => Date.parse(value) / 1000;
const roundedHours = (value: number) => Math.round((value / 3600 + Number.EPSILON) * 1e8) / 1e8;
const source = (id = "segment-1", count = 60, start = sec(`${DAY}T12:00:00Z`)) => ({ id, sourceId: `ledger-${id}`, startSec: start, endSec: start + count, originalStartSec: start, originalEndSec: start + count, seconds: count, timeSource: "tracked", platformOrigin: "macos" });
const row = (taskId = "external-task-1", memberId = "external-member-1", date = DAY, sources = [source()]) => ({ projectId: "external-project", projectName: "External project", memberId, memberName: "Иван", memberEmail: "ivan@example.org", taskId, taskName: "Внешняя задача", date, seconds: sources.reduce((total, item) => total + item.seconds, 0), sources });
type Row = ReturnType<typeof row>;
const report = (rows: Row[] = [row()], overrides: Record<string, unknown> = {}) => ({ source: "time-tracker", companyId: "company", companyTimezone: "UTC", projectId: "external-project", projectName: "External project", from: DAY, to: DAY, countedSeconds: rows.reduce((total, item) => total + item.seconds, 0), complete: true, rows, ...overrides });
const mapping = (groupId = timeTrackerGroupId("external-member-1", "external-task-1"), overrides: Record<string, unknown> = {}) => ({ groupId, include: true, resourceId: "local-resource", targetTaskId: "local-task", ...overrides });
const apply = (incoming = report(), assignments: unknown[] = [], extra: Record<string, unknown> = {}) => reconcileTimeTrackerImport({ report: incoming, assignments, administrativeWorkloadFacts: [], mappings: [mapping()], sourceHash: "report-hash", importedAt: "2026-11-11T00:00:00Z", batchId: "batch", taskIds: ["local-task", "other-task"], resourceIds: ["local-resource", "other-resource"], ...extra });
const previous = () => apply().assignments;
const deepFreeze = (value: unknown): void => {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
};

describe("Time Tracker provenance and reconciliation", () => {
  it("uses namespaced JSON IDs without ambiguous separators", () => {
    expect(timeTrackerGroupId("a:b", "c")).not.toBe(timeTrackerGroupId("a", "b:c"));
    expect(timeTrackerSourceRowId({ companyId: "c", projectId: "p", memberId: "m", taskId: "t", date: DAY })).toBe(`time-tracker:["c","p","m","t","${DAY}"]`);
  });

  it("appends exact seconds with provenance and units zero for an actual-only assignment", () => {
    const result = apply(report([row("external-task-1", "external-member-1", DAY, [source("one", 1)])]));
    expect(result).toMatchObject({ changed: true, deltaSeconds: 1 });
    expect(result.assignments[0]).toMatchObject({ taskId: "local-task", resourceId: "local-resource", units: 0, actualHours: roundedHours(1), actualDaily: { [DAY]: roundedHours(1) } });
    expect(result.assignments[0].actualProvenance[DAY][0]).toMatchObject({ source: "time-tracker", sourceCompanyId: "company", sourceProjectId: "external-project", sourceTimezone: "UTC", sourceMemberId: "external-member-1", sourceTaskId: "external-task-1", seconds: 1 });
    expect(result.receipts[0]).toMatchObject({ status: "applied", operation: "append", previousSeconds: 0, seconds: 1, deltaSeconds: 1 });
    expect(result.receiptSummary).toMatchObject({ sourceRowCount: 1, sourceSeconds: 1, appliedSeconds: 1, deltaSeconds: 1, parity: "verified", timeTrackerScope: { companyId: "company", projectId: "external-project", from: DAY, to: DAY, timezone: "UTC" } });
  });

  it("collects, plans and revalidates timedoctor slices without changing their provider or seconds", () => {
    const incoming = report([row("external-task-1", "external-member-1", DAY, [{ ...source("timedoctor-segment", 61), platformOrigin: "timedoctor" }])]);
    expect(collectTimeTrackerGroups({ report: incoming, assignments: [], administrativeWorkloadFacts: [] })[0].currentSeconds).toBe(61);
    const result = apply(incoming);
    expect(result).toMatchObject({ changed: true, deltaSeconds: 61 });
    expect(result.assignments[0].actualProvenance[DAY][0]).toMatchObject({ source: "time-tracker", seconds: 61, sourceSlices: [{ platformOrigin: "timedoctor", seconds: 61 }] });
    expect(result.receiptSummary).toMatchObject({ sourceSeconds: 61, appliedSeconds: 61, parity: "verified" });
    expect(apply(incoming, result.assignments).changed).toBe(false);
  });

  it("rejects unknown segment origins in both collection and planning", () => {
    const incoming = report([row("external-task-1", "external-member-1", DAY, [{ ...source(), platformOrigin: "unknown" }])]);
    expect(() => collectTimeTrackerGroups({ report: incoming, assignments: [], administrativeWorkloadFacts: [] })).toThrow(TimeTrackerImportError);
    expect(() => apply(incoming)).toThrow(TimeTrackerImportError);
  });

  it("replays and reorders as a true no-op, preserving objects and old provenance", () => {
    const incoming = report([row("external-task-1", "external-member-1", DAY, [source("a", 12), source("b", 1, sec(`${DAY}T13:00:00Z`))])]);
    const first = apply(incoming);
    const ref = first.assignments[0].actualProvenance[DAY][0];
    const reordered = report([{ ...incoming.rows[0], memberName: "Новое имя", taskName: "Новое название", sources: [...incoming.rows[0].sources].reverse() }]);
    const second = apply(reordered, first.assignments, { sourceHash: "another-hash", importedAt: "2026-11-12T00:00:00Z" });
    expect(second.changed).toBe(false);
    expect(second.assignments).toBe(first.assignments);
    expect(second.assignments[0].actualProvenance[DAY][0]).toBe(ref);
    expect(second.receipts[0]).toMatchObject({ status: "duplicate", operation: "skip", deltaSeconds: 0 });
    expect(second.receiptSummary).toMatchObject({ appliedSeconds: 0, duplicateRowCount: 1, deltaSeconds: 0 });
  });

  it("replaces a corrected own row and preserves planned units and untouched assignment identity", () => {
    const assignments = previous();
    assignments[0].units = 75;
    const untouched = { taskId: "other-task", resourceId: "other-resource", units: 100, actualHours: 0 };
    assignments.push(untouched);
    const result = apply(report([row("external-task-1", "external-member-1", DAY, [source("segment-1", 61)])]), assignments);
    expect(result.assignments[0].units).toBe(75);
    expect(result.assignments[1]).toBe(untouched);
    expect(result.assignments[0].actualHours).toBe(roundedHours(61));
    expect(result.receipts[0]).toMatchObject({ operation: "replace", seconds: 61, previousSeconds: 60, deltaSeconds: 1, previous: { taskId: "local-task", resourceId: "local-resource", dateKey: DAY } });
    expect(assignments[0].actualDaily[DAY]).toBe(roundedHours(60));
  });

  it("includes vanished groups and removes only own facts from a complete empty report", () => {
    const assignments = previous();
    const empty = report([]);
    const groups = collectTimeTrackerGroups({ report: empty, assignments, administrativeWorkloadFacts: [] });
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ memberId: "external-member-1", taskId: "external-task-1", currentSeconds: 0, previousSeconds: 60, rows: [], existingLocations: [{ taskId: "local-task", resourceId: "local-resource", dateKey: DAY, seconds: 60 }] });
    const result = apply(empty, assignments);
    expect(result).toMatchObject({ changed: true, deltaSeconds: -60 });
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0]).toMatchObject({ units: 0, actualHours: 0, actualDaily: {}, actualProvenance: {} });
    expect(result.receipts[0]).toMatchObject({ status: "applied", operation: "remove", seconds: 0, previousSeconds: 60, deltaSeconds: -60 });
    expect(result.receiptSummary).toMatchObject({ sourceRowCount: 1, sourceSeconds: 0, appliedSeconds: 0, removedRowCount: 1, deltaSeconds: -60 });
  });

  it("supports explicit remapping with zero total delta and exact previous destination", () => {
    const assignments = previous();
    const result = apply(report(), assignments, { mappings: [mapping(undefined, { resourceId: "other-resource", targetTaskId: "other-task" })] });
    expect(result.changed).toBe(true);
    expect(result.deltaSeconds).toBe(0);
    expect(result.assignments[0].actualHours).toBe(0);
    expect(result.assignments[1]).toMatchObject({ taskId: "other-task", resourceId: "other-resource", units: 0, actualHours: roundedHours(60) });
    expect(result.receipts[0]).toMatchObject({ operation: "replace", taskId: "other-task", resourceId: "other-resource", deltaSeconds: 0, previous: { taskId: "local-task", resourceId: "local-resource" } });
  });

  it.each([[], [mapping(undefined, { resourceId: "missing" })], [mapping(undefined, { targetTaskId: "missing" })], [mapping(undefined, { targetTaskId: null })], [mapping(), mapping()]].map(mappings => ({ mappings })))("blocks missing or invalid mappings without changing arrays: %j", ({ mappings }) => {
    const assignments: unknown[] = [];
    const admin: unknown[] = [];
    const result = apply(report(), assignments, { mappings, administrativeWorkloadFacts: admin });
    expect(result.changed).toBe(false);
    expect(result.assignments).toBe(assignments);
    expect(result.administrativeWorkloadFacts).toBe(admin);
    expect(result.groups[0].conflicts.length).toBeGreaterThan(0);
    expect(result.receipts[0].status).toBe("conflict");
  });

  it("excludes incoming rows explicitly while keeping source receipt parity", () => {
    const result = apply(report(), [], { mappings: [mapping(undefined, { include: false })] });
    expect(result.changed).toBe(false);
    expect(result.receipts[0]).toMatchObject({ seconds: 60, status: "excluded", operation: "skip", deltaSeconds: 0 });
    expect(result.receiptSummary).toMatchObject({ sourceSeconds: 60, appliedSeconds: 0, excludedRowCount: 1 });
  });

  it("collects all deltas in a shared cell once and makes all included groups atomic", () => {
    const incoming = report([row(), row("external-task-2", "external-member-1", DAY, [source("second", 1)])]);
    const maps = [mapping(), mapping(timeTrackerGroupId("external-member-1", "external-task-2"))];
    const first = apply(incoming, [], { mappings: maps });
    expect(first.assignments).toHaveLength(1);
    expect(first.assignments[0].actualHours).toBe(roundedHours(61));
    expect(first.assignments[0].actualProvenance[DAY]).toHaveLength(2);
    const repeat = apply(report([...incoming.rows].reverse()), first.assignments, { mappings: [...maps].reverse() });
    expect(repeat.changed).toBe(false);
    const blocked = apply(incoming, [], { mappings: [mapping(), mapping(maps[1].groupId, { resourceId: "missing" })] });
    expect(blocked.assignments).toEqual([]);
    expect(blocked.changed).toBe(false);
    expect(blocked.deltaSeconds).toBe(0);
    expect(blocked.receipts.every((receipt: { status: string }) => receipt.status === "conflict")).toBe(true);
  });

  it.each(["time-doctor", "manual", "unknown", "foreign-company", "foreign-project", "foreign-timezone"])("blocks a changed mixed cell containing %s", kind => {
    const assignments = previous();
    const refs = assignments[0].actualProvenance[DAY];
    if (kind.startsWith("foreign")) {
      const foreign = structuredClone(refs[0]);
      foreign.sourceMemberId = "other-external-member";
      foreign.sourceSlices[0].id = "foreign-segment";
      if (kind === "foreign-company") foreign.sourceCompanyId = "other-company";
      if (kind === "foreign-project") foreign.sourceProjectId = "other-project";
      if (kind === "foreign-timezone") foreign.sourceTimezone = "Etc/UTC";
      foreign.sourceRowId = timeTrackerSourceRowId({ companyId: foreign.sourceCompanyId, projectId: foreign.sourceProjectId, memberId: foreign.sourceMemberId, taskId: foreign.sourceTaskId, date: DAY });
      refs.push(foreign);
    } else if (kind !== "manual") refs.push({ source: kind, sourceRowId: "foreign-row", seconds: 60 });
    assignments[0].actualDaily[DAY] = roundedHours(120);
    assignments[0].actualHours = roundedHours(120);
    const incoming = report([row("external-task-1", "external-member-1", DAY, [source("segment-1", 61)])]);
    const result = apply(incoming, assignments, { mappings: [mapping(), ...(kind === "foreign-timezone" ? [mapping(timeTrackerGroupId("other-external-member", "external-task-1"), { include: false })] : [])] });
    expect(result.changed).toBe(false);
    expect(result.assignments).toBe(assignments);
    expect(result.groups[0].conflicts.length).toBeGreaterThan(0);
  });

  it("allows unchanged duplicates in mixed cells but blocks equal-second remapping", () => {
    const assignments = previous();
    assignments[0].actualProvenance[DAY].push({ source: "time-doctor", sourceRowId: "td", seconds: 60 });
    assignments[0].actualDaily[DAY] = roundedHours(120);
    assignments[0].actualHours = roundedHours(120);
    expect(apply(report(), assignments).changed).toBe(false);
    expect(apply(report(), assignments).receipts[0].status).toBe("duplicate");
    expect(apply(report(), assignments, { mappings: [mapping(undefined, { targetTaskId: "other-task" })] }).groups[0].conflicts.length).toBeGreaterThan(0);
  });

  it.each(["time-doctor", "manual", "unknown"])("blocks an equal-hour existing %s fact rather than claiming it as TT", kind => {
    const assignments = [{ taskId: "local-task", resourceId: "local-resource", units: 100, actualHours: roundedHours(60), actualDaily: { [DAY]: roundedHours(60) }, actualProvenance: kind === "manual" ? {} : { [DAY]: [{ source: kind, sourceRowId: "other-row", seconds: 60 }] } }];
    const result = apply(report(), assignments);
    expect(result.changed).toBe(false);
    expect(result.assignments).toBe(assignments);
    expect(result.receipts[0].status).toBe("conflict");
  });

  it("blocks undated actualHours and preserves a dated manual value on another day", () => {
    const undated = previous();
    undated[0].actualHours += 1;
    expect(apply(report([]), undated).groups[0].conflicts[0]).toContain("распределения по датам");
    const dated = previous();
    dated[0].actualDaily["2026-11-09"] = 1;
    dated[0].actualHours = 1 + roundedHours(60);
    const result = apply(report([row("external-task-1", "external-member-1", DAY, [source("segment-1", 61)])]), dated);
    expect(result.changed).toBe(true);
    expect(result.assignments[0].actualHours).toBe(Math.round((1 + roundedHours(61) + Number.EPSILON) * 1e8) / 1e8);
    expect(result.assignments[0].actualDaily["2026-11-09"]).toBe(1);
  });

  it("adds, updates and removes administrative own facts without changing unrelated facts", () => {
    const adminMap = mapping(undefined, { targetTaskId: null, administrativeCategory: "weekly" });
    const untouched = { id: "manual", resourceId: "other-resource", date: new Date(`${DAY}T12:00:00Z`), category: "daily", hours: 1 };
    const first = apply(report(), [], { mappings: [adminMap], administrativeWorkloadFacts: [untouched] });
    expect(first.assignments).toEqual([]);
    expect(first.administrativeWorkloadFacts[0]).toBe(untouched);
    expect(first.administrativeWorkloadFacts[1]).toMatchObject({ id: `admin-fact:local-resource:${DAY}:weekly`, resourceId: "local-resource", category: "weekly", hours: roundedHours(60) });
    const second = apply(report([row("external-task-1", "external-member-1", DAY, [source("segment-1", 61)])]), [], { mappings: [adminMap], administrativeWorkloadFacts: first.administrativeWorkloadFacts });
    expect(second.administrativeWorkloadFacts[1].hours).toBe(roundedHours(61));
    const removed = apply(report([]), [], { mappings: [adminMap], administrativeWorkloadFacts: second.administrativeWorkloadFacts });
    expect(removed.administrativeWorkloadFacts).toEqual([untouched]);
    expect(removed.receipts[0]).toMatchObject({ operation: "remove", previous: { taskId: null, resourceId: "local-resource", dateKey: DAY, category: "weekly" } });
  });

  it("clones only affected collections and blocks foreign administrative facts", () => {
    const assignments: unknown[] = [];
    const facts: unknown[] = [];
    const taskResult = apply(report(), assignments, { administrativeWorkloadFacts: facts });
    expect(taskResult.administrativeWorkloadFacts).toBe(facts);
    const adminMap = mapping(undefined, { targetTaskId: null, administrativeCategory: "daily" });
    const adminResult = apply(report(), assignments, { mappings: [adminMap], administrativeWorkloadFacts: facts });
    expect(adminResult.assignments).toBe(assignments);
    expect(apply(report(), assignments, { mappings: [adminMap], administrativeWorkloadFacts: adminResult.administrativeWorkloadFacts }).administrativeWorkloadFacts).toBe(adminResult.administrativeWorkloadFacts);
    const fact = adminResult.administrativeWorkloadFacts[0];
    fact.provenance.push({ source: "time-doctor", sourceRowId: "td", seconds: 60 });
    fact.hours = roundedHours(120);
    const changed = apply(report([]), assignments, { mappings: [adminMap], administrativeWorkloadFacts: adminResult.administrativeWorkloadFacts });
    expect(changed.changed).toBe(false);
    expect(changed.administrativeWorkloadFacts).toBe(adminResult.administrativeWorkloadFacts);
  });

  it.each([
    { complete: false }, { source: "time-doctor" }, { countedSeconds: 59 }, { countedSeconds: 60.5 },
    { rows: [{ ...row(), seconds: 61 }] }, { rows: [{ ...row(), sources: [] }] }, { rows: [row(), row()], countedSeconds: 120 },
    { rows: [{ ...row(), sources: [source(), source()], seconds: 120 }], countedSeconds: 120 },
    { rows: [{ ...row(), sources: [{ ...source(), originalStartSec: source().startSec + 1 }] }] },
    { rows: [{ ...row(), sources: [{ ...source(), startSec: source().startSec + 1, seconds: 59 }], seconds: 59 }], countedSeconds: 59 },
  ])("rejects a partial or malformed report: %j", patch => {
    expect(() => apply(report(undefined, patch))).toThrow(TimeTrackerImportError);
  });

  it.each(["source", "sourceCompanyId", "sourceTimezone", "sourceSlices", "sourceHash"])("rejects corrupt or missing old metadata globally: %s", key => {
    const assignments = previous();
    delete assignments[0].actualProvenance[DAY][0][key];
    expect(() => apply(report(), assignments)).toThrow(TimeTrackerImportError);
  });

  it("rejects duplicate aggregate IDs across assignment/admin and overlapping segment slices globally", () => {
    const assignments = previous();
    const duplicate = structuredClone(assignments[0].actualProvenance[DAY][0]);
    expect(() => apply(report(), assignments, { administrativeWorkloadFacts: [{ id: "duplicate", resourceId: "local-resource", date: DAY, category: "daily", hours: roundedHours(60), provenance: [duplicate] }] })).toThrow(TimeTrackerImportError);
    const broken = structuredClone(assignments[0]);
    broken.resourceId = "other-resource";
    broken.actualProvenance[DAY][0].sourceMemberId = "different-member";
    broken.actualProvenance[DAY][0].sourceRowId = timeTrackerSourceRowId({ companyId: "company", projectId: "external-project", memberId: "different-member", taskId: "external-task-1", date: DAY });
    expect(() => apply(report(), [...assignments, broken])).toThrow(TimeTrackerImportError);
  });

  it("keeps identical segment IDs independent across companies and other providers", () => {
    const foreignReport = report(undefined, { companyId: "other-company" });
    const foreign = apply(foreignReport, [], { mappings: [mapping(undefined, { resourceId: "other-resource", targetTaskId: "other-task" })] });
    const result = apply(report(), foreign.assignments);
    expect(result.changed).toBe(true);
    expect(result.assignments).toHaveLength(2);
    expect(result.assignments[0]).toBe(foreign.assignments[0]);
  });

  it("does not collapse different segment IDs that share one sourceId", () => {
    const incoming = report([row("external-task-1", "external-member-1", DAY, [source("a", 60), { ...source("b", 60), sourceId: "ledger-a" }])]);
    expect(apply(incoming).assignments[0].actualHours).toBe(roundedHours(120));
  });

  it("permits a midnight span and overlapping period replay with the same original envelope", () => {
    const originalStartSec = sec(`${DAY}T23:59:30Z`);
    const originalEndSec = sec("2026-11-11T00:00:30Z");
    const firstSlice = { ...source(), originalStartSec, originalEndSec, startSec: originalStartSec, endSec: sec("2026-11-11T00:00:00Z"), seconds: 30 };
    const secondSlice = { ...firstSlice, startSec: firstSlice.endSec, endSec: originalEndSec };
    const first = apply(report([row("external-task-1", "external-member-1", DAY, [firstSlice])]));
    const secondReport = report([row("external-task-1", "external-member-1", "2026-11-11", [secondSlice])], { from: "2026-11-11", to: "2026-11-11" });
    const second = apply(secondReport, first.assignments);
    expect(second.changed).toBe(true);
    expect(second.assignments[0].actualHours).toBe(roundedHours(60));
    const full = report([row("external-task-1", "external-member-1", DAY, [firstSlice]), row("external-task-1", "external-member-1", "2026-11-11", [secondSlice])], { to: "2026-11-11" });
    expect(apply(full, second.assignments).changed).toBe(false);
    expect(apply(report([], { to: "2026-11-11" }), second.assignments).deltaSeconds).toBe(-60);
    const removedPartial = apply(report([]), second.assignments);
    expect(removedPartial.changed).toBe(false);
    expect(removedPartial.groups[0].conflicts[0]).toContain("вне выбранного периода");
  });

  it("blocks a moved interval outside the old range or in an unselected old group", () => {
    const assignments = previous();
    const moved = report([row("external-task-1", "external-member-1", "2026-11-11", [source("segment-1", 60, sec("2026-11-11T12:00:00Z"))])], { from: "2026-11-11", to: "2026-11-11" });
    expect(apply(moved, assignments).groups[0].conflicts[0]).toContain("границами");
    const changedGroup = report([row("external-task-2")]);
    const result = apply(changedGroup, assignments, { mappings: [mapping(undefined, { include: false }), mapping(timeTrackerGroupId("external-member-1", "external-task-2"))] });
    expect(result.changed).toBe(false);
    expect(result.groups.find((group: { taskId: string }) => group.taskId === "external-task-2").conflicts[0]).toContain("границами");
    const foreignProject = report([row()], { projectId: "moved-project", rows: [{ ...row(), projectId: "moved-project" }] });
    expect(apply(foreignProject, assignments).changed).toBe(false);
  });

  it("validates company-day slicing on a 25-hour New York day", () => {
    const day = "2026-11-01";
    const bounds = companyDayBounds({ from: day, to: day, timezone: "America/New_York" });
    const slice = source("dst", bounds.endSec - bounds.startSec, bounds.startSec);
    const incoming = report([row("external-task-1", "external-member-1", day, [slice])], { companyTimezone: "America/New_York", from: day, to: day });
    expect(apply(incoming).deltaSeconds).toBe(90000);
  });

  it("does not mutate deeply frozen input and recomputes total hours from exact provenance seconds", () => {
    const rows = Array.from({ length: 8 }, (_, index) => row(`task-${index}`, "external-member-1", DAY, [source(`s-${index}`, 1, sec(`${DAY}T12:00:00Z`) + index)]));
    const incoming = report(rows);
    const maps = rows.map(item => mapping(timeTrackerGroupId(item.memberId, item.taskId)));
    const assignments = [{ taskId: "local-task", resourceId: "local-resource", units: 90, actualHours: 0, actualDaily: {}, actualProvenance: {} }];
    deepFreeze(incoming); deepFreeze(assignments); deepFreeze(maps);
    const result = apply(incoming, assignments, { mappings: maps });
    expect(result.assignments[0].actualHours).toBe(roundedHours(8));
    expect(assignments[0].actualHours).toBe(0);
    expect(result.assignments[0].units).toBe(90);
  });
});
