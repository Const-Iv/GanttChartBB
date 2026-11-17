import trackerCore from "../../../backend/src/timeTrackerImport";
import type { ActualWorkSourceRef } from "@/lib/types";
import type { TimeTrackerReport } from "@/lib/timeTrackerConnection";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { buildTimeDoctorImportPreview, refreshTimeDoctorTargetCandidates, type TimeDoctorImportPreview } from "./timeDoctorImportPlanner";
import { createTimeTrackerDraft, type TimeTrackerSnapshot } from "./timeTrackerImport";
import { sameTimeTrackerReviewReference, type TimeTrackerReviewPrevious, type TimeTrackerReviewRowIdentity } from "./timeTrackerReviewSource";

const csvCell = (value: string) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const duration = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export function buildTimeTrackerReviewPreview({ report, snapshot, sourceHash, getMappedGroupName, columnOverrides }: {
  report: TimeTrackerReport;
  snapshot: TimeTrackerSnapshot;
  sourceHash: string;
  columnOverrides?: Parameters<typeof buildTimeDoctorImportPreview>[0]["columnOverrides"];
  getMappedGroupName: (name: string) => string | null;
}): TimeDoctorImportPreview {
  const { domain, attempt } = snapshot;
  // Reuse the strict provider validator and the existing ID-based saved mappings.
  const { draft } = createTimeTrackerDraft({ report, domain, attempt });
  const previous = new Map<string, TimeTrackerReviewPrevious>();
  const add = (ref: ActualWorkSourceRef, location: Omit<TimeTrackerReviewPrevious, "reference">) => {
    if (ref.source === "time-tracker" && ref.sourceCompanyId === report.companyId && ref.sourceProjectId === report.projectId
      && ref.sourceTimezone === report.companyTimezone && location.dateKey >= report.from && location.dateKey <= report.to) previous.set(ref.sourceRowId, { ...location, reference: ref });
  };
  for (const assignment of domain.assignments) for (const [dateKey, refs] of Object.entries(assignment.actualProvenance ?? {})) for (const ref of refs) add(ref, { taskId: assignment.taskId, resourceId: assignment.resourceId, dateKey });
  for (const fact of domain.administrativeWorkloadFacts) for (const ref of fact.provenance ?? []) add(ref, { taskId: null, resourceId: fact.resourceId, dateKey: formatProjectDateKey(fact.date), category: fact.category });
  const records: Array<{ memberId: string; taskId: string; memberName: string; taskName: string; date: string; seconds: number; reference: ActualWorkSourceRef | null; previous?: TimeTrackerReviewPrevious }> = [];
  const present = new Set<string>();
  for (const row of report.rows) {
    const sourceRowId = trackerCore.timeTrackerSourceRowId({ companyId: report.companyId, projectId: report.projectId, memberId: row.memberId, taskId: row.taskId, date: row.date }) as string;
    present.add(sourceRowId);
    const reference: ActualWorkSourceRef = {
      source: "time-tracker", sourceFileName: "Time Tracker API", sourceHash, batchId: `time-tracker:${attempt.entryId}`,
      importedAt: attempt.importedAt.toISOString(), operation: "append", sourceRowId, seconds: row.seconds,
      sourceCompanyId: report.companyId, sourceProjectId: report.projectId, sourceTimezone: report.companyTimezone,
      sourceMemberId: row.memberId, sourceTaskId: row.taskId, sourceMemberName: row.memberName, sourceTaskName: row.taskName,
      sourceSlices: row.sources,
    };
    records.push({ ...row, reference, previous: previous.get(sourceRowId) });
  }
  for (const [id, old] of previous) if (!present.has(id)) records.push({ memberId: old.reference.sourceMemberId!, taskId: old.reference.sourceTaskId!, memberName: old.reference.sourceMemberName!, taskName: old.reference.sourceTaskName!, date: old.dateKey, seconds: 0, reference: null, previous: old });
  const identities: TimeTrackerReviewRowIdentity[] = records.map((row, index) => {
    const member = draft.members[row.memberId];
    const resourceId = member?.resourceId && member.resourceId !== "new" ? member.resourceId : undefined;
    return {
      rowNumber: index + 2,
      resourceIdentityKey: row.memberId,
      targetIdentityKey: JSON.stringify([report.companyId, report.projectId, row.memberId, row.taskId]),
      resourceId,
      sourceRow: { sourceRowId: row.reference?.sourceRowId ?? row.previous!.reference.sourceRowId, rowNumber: index + 2, dateKey: row.date, hours: row.seconds / 3600, timeTracker: { reference: row.reference, previous: row.previous } },
    };
  });
  const csvText = ["Project,User,Task,Date,Time Tracked (Digital)", ...records.map(row => {
    const [year, month, day] = row.date.split("-");
    return [report.projectName, row.memberName, row.taskName, `${month}/${day}/${year}`, duration(row.seconds)].map(csvCell).join(",");
  })].join("\n");
  let preview = buildTimeDoctorImportPreview({
    csvText, fileName: `time-tracker-api_${report.from}_${report.to}.csv`, sourceHash, columnOverrides,
    tasks: [...domain.tasks], assignments: [...domain.assignments], administrativeWorkloadFacts: [...domain.administrativeWorkloadFacts],
    groups: [...domain.groups], resources: [...domain.resources], timeDoctorProjectName: report.projectName,
    importGroupLabel: `Time Tracker — ${report.projectName}`, getMappedGroupName, sourceRowIdentities: identities,
  });
  preview = { ...preview, timeTracker: { report, snapshot }, decisions: preview.decisions.map(decision => {
    const row = decision.sourceRows?.[0];
    if (!row?.timeTracker) return decision;
    const record = records[row.rowNumber - 2];
    const saved = draft.groups[trackerCore.timeTrackerGroupId(record.memberId, record.taskId) as string];
    const old = row.timeTracker.previous;
    const selectedTargetTaskId = old?.taskId ?? (saved?.targetTaskId && saved.targetTaskId !== "new" ? saved.targetTaskId : decision.selectedTargetTaskId);
    const administrativeCategory = old?.taskId === null ? old.category : saved?.administrativeCategory ?? decision.administrativeCategory;
    const duplicate = row.timeTracker.reference && old && sameTimeTrackerReviewReference(old.reference, row.timeTracker.reference);
    return { ...decision, selectedTargetTaskId, administrativeCategory, include: !duplicate, canOverride: true,
      autoSkipKind: duplicate ? "duplicate" : null, autoSkipReason: duplicate ? "Запись Time Tracker уже совпадает с источником." : null,
      createNewTaskConfirmed: record.seconds > 0 && !selectedTargetTaskId && !administrativeCategory && decision.createNewTaskConfirmed,
    };
  }) };
  const refreshed = refreshTimeDoctorTargetCandidates({ preview, tasks: [...domain.tasks], assignments: [...domain.assignments], groups: [...domain.groups], resources: [...domain.resources], staleDecisionIds: new Set() });
  // Keep the exact persisted field shapes; the legacy planner's clones are intended for its looser source contract.
  return { ...refreshed, tasksSnapshot: [...domain.tasks], assignmentsSnapshot: [...domain.assignments],
    administrativeWorkloadFactsSnapshot: [...domain.administrativeWorkloadFacts], groupsSnapshot: [...domain.groups], resourcesSnapshot: [...domain.resources] };
}
