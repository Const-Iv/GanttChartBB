import reviewCore from "../../../backend/src/timeTrackerReviewProof";
import type { AdministrativeWorkloadCategory, ProjectImportHistoryEntry } from "@/lib/types";
import type { TimeTrackerReport } from "@/lib/timeTrackerConnection";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { TimeTrackerDomainState, TimeTrackerReceipt, TimeTrackerReceiptSummary } from "./timeTrackerImport";
import type { TimeDoctorCompletedConflict, TimeDoctorImportPreview } from "./timeDoctorImportPlanner";

type CellDecision = { taskId: string | null; resourceId: string; dateKey: string; category?: AdministrativeWorkloadCategory; policy: "sum" | "replace" };
type TaskDecision = { taskId: string; action: "hours-only" | "mark-done" | "reopen" | "keep-done"; adjustActualWindow?: boolean; currentResourceIds?: string[]; currentResourceId?: string };
type SourceLocation = Omit<CellDecision, "policy">;
export type TimeTrackerReviewProof = {
  rowReceipts: TimeTrackerReceipt[] & NonNullable<ProjectImportHistoryEntry["rowReceipts"]>;
  receiptSummary: TimeTrackerReceiptSummary & { foreignDeltaHours: number; timeTrackerReview: { version: 1; cellDecisions: CellDecision[]; taskDecisions: TaskDecision[]; resourceDecisions: Array<{ resourceId: string; rates?: TimeTrackerDomainState["resourceRates"] }> } };
  deltaHours: number;
  deltaAmount: number;
  changed: boolean;
};

type Input = {
  preview: TimeDoctorImportPreview;
  before: TimeTrackerDomainState;
  after: TimeTrackerDomainState;
  resourceIdMap: Map<string, string>;
  completedConflicts: TimeDoctorCompletedConflict[];
  teams?: Map<string, string[]>;
  currentResourceIdByTaskId: Map<string, string>;
  explicitLifecycleTaskIds: Set<string>;
};
const invalid = () => new Error("Решения импорта Time Tracker расходятся с результатом. Обновите проверку импорта.");
const sourceLocations = (domain: TimeTrackerDomainState) => {
  const locations = new Map<string, SourceLocation>();
  for (const assignment of domain.assignments) for (const [dateKey, refs] of Object.entries(assignment.actualProvenance ?? {})) {
    for (const ref of refs) if (ref.source === "time-tracker") locations.set(ref.sourceRowId, { taskId: assignment.taskId, resourceId: assignment.resourceId, dateKey });
  }
  for (const fact of domain.administrativeWorkloadFacts) for (const ref of fact.provenance ?? []) {
    if (ref.source === "time-tracker") locations.set(ref.sourceRowId, { taskId: null, resourceId: fact.resourceId, dateKey: formatProjectDateKey(fact.date), category: fact.category });
  }
  return locations;
};

export function buildTimeTrackerReviewProof({ preview, before, after, resourceIdMap, completedConflicts, teams, currentResourceIdByTaskId, explicitLifecycleTaskIds }: Input): TimeTrackerReviewProof {
  const report = (preview as TimeDoctorImportPreview & { timeTracker?: { report: TimeTrackerReport } }).timeTracker?.report;
  if (!report) throw invalid();
  const oldLocations = sourceLocations(before);
  const nextLocations = sourceLocations(after);
  const includedSourceRowIds = new Set<string>();
  const cellDecisions = new Map<string, CellDecision>();
  const taskActions = new Map<string, TaskDecision["action"]>();
  const conflicts = new Map<string, TimeDoctorCompletedConflict["resolution"]>();
  for (const conflict of completedConflicts) {
    if (conflicts.has(conflict.taskId) && conflicts.get(conflict.taskId) !== conflict.resolution) throw invalid();
    conflicts.set(conflict.taskId, conflict.resolution);
  }
  for (const decision of preview.decisions) {
    if (!decision.include) continue;
    const resolvedResourceId = resourceIdMap.get(decision.resourceId) ?? decision.resourceId;
    for (const row of decision.sourceRows ?? []) {
      includedSourceRowIds.add(row.sourceRowId);
      const previous = oldLocations.get(row.sourceRowId);
      const target = nextLocations.get(row.sourceRowId) ?? previous;
      if (!target) throw invalid();
      // Resolve newly created task IDs from the actual provider provenance.
      if (nextLocations.has(row.sourceRowId) && target.resourceId !== resolvedResourceId) throw invalid();
      if (decision.collisionPolicy && row.hours > 0) {
        const choice = { ...target, policy: decision.collisionPolicy };
        const key = JSON.stringify([target.taskId, target.resourceId, target.dateKey, target.category ?? null]);
        if (cellDecisions.has(key) && cellDecisions.get(key)!.policy !== choice.policy) throw invalid();
        cellDecisions.set(key, choice);
      }
      if (previous?.taskId && previous.taskId !== target.taskId && !taskActions.has(previous.taskId)) taskActions.set(previous.taskId, "hours-only");
      if (target.taskId) {
        const action = conflicts.get(target.taskId) ?? (decision.completionAction === "mark-done" ? "mark-done" : "hours-only");
        const existing = taskActions.get(target.taskId);
        if (existing && existing !== "hours-only" && action !== "hours-only" && existing !== action) throw invalid();
        if (!existing || action !== "hours-only") taskActions.set(target.taskId, action);
      }
    }
  }
  const taskDecisions = [...taskActions].map(([taskId, action]): TaskDecision => ({
    taskId, action,
    ...(explicitLifecycleTaskIds.has(taskId) ? { adjustActualWindow: true } : {}),
    ...(teams?.has(taskId) ? { currentResourceIds: teams.get(taskId) } : currentResourceIdByTaskId.has(taskId) ? { currentResourceId: currentResourceIdByTaskId.get(taskId)! } : {}),
  }));
  const oldResources = new Map(before.resources.map(resource => [resource.id, resource]));
  const oldRates = new Map(before.resourceRates.map(rate => [rate.id, rate]));
  const changedRates = after.resourceRates.filter(rate => JSON.stringify(oldRates.get(rate.id)) !== JSON.stringify(rate));
  const resourceDecisions = after.resources.flatMap(resource => {
    const previous = oldResources.get(resource.id);
    if (!previous) return [];
    const rates = changedRates.filter(rate => rate.resourceId === resource.id);
    return rates.length || previous.nickname !== resource.nickname || JSON.stringify(previous.aliases ?? []) !== JSON.stringify(resource.aliases ?? [])
      ? [{ resourceId: resource.id, ...(rates.length ? { rates } : {}) }] : [];
  });
  const build = reviewCore.buildTimeTrackerReviewProof as unknown as (input: {
    report: TimeTrackerReport; beforeState: unknown; afterState: unknown; includedSourceRowIds: string[];
    cellDecisions: CellDecision[]; taskDecisions: TaskDecision[]; resourceDecisions: Array<{ resourceId: string }>;
  }) => TimeTrackerReviewProof;
  return build({ report, beforeState: { ...before, tasksData: before.tasks }, afterState: { ...after, tasksData: after.tasks }, includedSourceRowIds: [...includedSourceRowIds], cellDecisions: [...cellDecisions.values()], taskDecisions, resourceDecisions });
}
