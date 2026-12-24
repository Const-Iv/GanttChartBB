import type {
  ProjectImportHistoryEntry,
  AdministrativeWorkloadFact,
  TaskAssignment,
  TimeDoctorImportRowReceipt,
  TimeDoctorImportRowReceiptStatus,
  TimeDoctorImportReceiptSummary,
} from "@/lib/types";
import type {
  TimeDoctorImportDecisionItem,
  TimeDoctorImportPreview,
} from "@/lib/import/timeDoctorImportPlanner";

type ReceiptRef = {
  taskId: string | null;
  resourceId: string;
  dateKey: string;
  seconds: number;
};

const indexProvenance = (assignments: readonly TaskAssignment[]) => {
  const index = new Map<string, ReceiptRef>();
  assignments.forEach((assignment) => {
    Object.entries(assignment.actualProvenance ?? {}).forEach(([dateKey, refs]) => {
      refs.forEach((ref) => {
        if (!ref.sourceRowId || index.has(ref.sourceRowId)) return;
        index.set(ref.sourceRowId, {
          taskId: assignment.taskId,
          resourceId: assignment.resourceId,
          dateKey,
          seconds: Math.max(0, Math.round(ref.seconds)),
        });
      });
    });
  });
  return index;
};

const indexAdministrativeProvenance = (
  facts: readonly AdministrativeWorkloadFact[],
  index: Map<string, ReceiptRef>,
) => {
  facts.forEach((fact) => {
    const dateKey = fact.date instanceof Date
      ? `${fact.date.getFullYear()}-${String(fact.date.getMonth() + 1).padStart(2, "0")}-${String(fact.date.getDate()).padStart(2, "0")}`
      : String(fact.date).slice(0, 10);
    (fact.provenance ?? []).forEach((ref) => {
      if (!ref.sourceRowId || index.has(ref.sourceRowId)) return;
      index.set(ref.sourceRowId, {
        taskId: null,
        resourceId: fact.resourceId,
        dateKey,
        seconds: Math.max(0, Math.round(ref.seconds)),
      });
    });
  });
  return index;
};

const getDecisionReason = (decision: TimeDoctorImportDecisionItem) =>
  decision.autoSkipReason || decision.autoSkipKind || "Строка не была применена к назначению";

const getExcludedReceiptStatus = (
  decision: TimeDoctorImportDecisionItem,
  hasExistingProvenance: boolean,
): TimeDoctorImportRowReceiptStatus => {
  if (decision.autoSkipKind === "conflict") return "excluded";
  if (decision.autoSkipKind === "duplicate" && hasExistingProvenance) return "duplicate";
  if (["incomplete-row", "other-project", "invalid-date", "invalid-time"].includes(decision.autoSkipKind ?? "")) {
    return "blocked";
  }
  return "excluded";
};

export const buildTimeDoctorImportRowReceipts = ({
  preview,
  assignmentsBefore,
  assignmentsAfter,
  administrativeWorkloadFactsBefore = [],
  administrativeWorkloadFactsAfter = [],
  resourceIdMap,
}: {
  preview: Pick<TimeDoctorImportPreview, "decisions"> & Partial<Pick<TimeDoctorImportPreview,"blocked"|"sourceHash">>;
  assignmentsBefore: readonly TaskAssignment[];
  assignmentsAfter: readonly TaskAssignment[];
  administrativeWorkloadFactsBefore?: readonly AdministrativeWorkloadFact[];
  administrativeWorkloadFactsAfter?: readonly AdministrativeWorkloadFact[];
  resourceIdMap?: ReadonlyMap<string, string>;
}): TimeDoctorImportRowReceipt[] => {
  const before = indexAdministrativeProvenance(
    administrativeWorkloadFactsBefore,
    indexProvenance(assignmentsBefore),
  );
  const after = indexAdministrativeProvenance(
    administrativeWorkloadFactsAfter,
    indexProvenance(assignmentsAfter),
  );
  const receipts: TimeDoctorImportRowReceipt[] = (preview.blocked ?? []).flatMap(item => item.rowNumber ? [{
    sourceRowId: (preview.sourceHash ?? "unverified") + ":row-" + item.rowNumber,
    rowNumber: item.rowNumber, taskId: null, resourceId: null, dateKey: null, seconds: item.seconds ?? 0,
    status: "blocked" as const, operation: "skip" as const,
    reason: [item.resourceName,item.taskName,item.date,item.hours,item.reason].join(" · "),
  }] : []);

  preview.decisions.forEach((decision) => {
    (decision.sourceRows ?? []).forEach((row) => {
      const seconds = Math.max(1, Math.round(row.hours * 3600));
      const beforeRef = before.get(row.sourceRowId);
      const afterRef = after.get(row.sourceRowId);
      const resolvedResourceId = resourceIdMap?.get(decision.resourceId) || decision.resourceId;

      if (!decision.include) {
        const status = getExcludedReceiptStatus(decision, Boolean(beforeRef));
        receipts.push({
          sourceRowId: row.sourceRowId,
          rowNumber: row.rowNumber,
          taskId: beforeRef?.taskId ?? null,
          resourceId: beforeRef?.resourceId ?? resolvedResourceId,
          dateKey: row.dateKey,
          seconds,
          status,
          operation: "skip",
          reason: getDecisionReason(decision),
        });
        return;
      }

      if (!afterRef) {
        receipts.push({
          sourceRowId: row.sourceRowId,
          rowNumber: row.rowNumber,
          taskId: null,
          resourceId: resolvedResourceId || null,
          dateKey: row.dateKey,
          seconds,
          status: "conflict",
          operation: "skip",
          reason: "Включённая строка не обнаружена в итоговой provenance",
        });
        return;
      }

      const duplicate = Boolean(beforeRef);
      receipts.push({
        sourceRowId: row.sourceRowId,
        rowNumber: row.rowNumber,
        taskId: afterRef.taskId,
        resourceId: afterRef.resourceId,
        dateKey: afterRef.dateKey,
        seconds,
        status: duplicate ? "duplicate" : "applied",
        operation: duplicate ? "skip" : decision.collisionPolicy ?? "append",
        reason: duplicate ? "Строка уже была загружена ранее" : null,
      });
    });
  });

  return receipts.sort((left, right) =>
    left.rowNumber - right.rowNumber || left.sourceRowId.localeCompare(right.sourceRowId)
  );
};

export const summarizeTimeDoctorImportReceipts = (
  receipts: readonly TimeDoctorImportRowReceipt[],
  parity: TimeDoctorImportReceiptSummary["parity"] = "verified",
): TimeDoctorImportReceiptSummary => {
  const summary = receipts.reduce<TimeDoctorImportReceiptSummary>(
    (result, receipt) => {
      result.sourceRowCount += 1;
      result.sourceSeconds += receipt.seconds;
      if (receipt.status === "applied") {
        result.appliedRowCount += 1;
        result.appliedSeconds += receipt.seconds;
      } else if (receipt.status === "duplicate") result.duplicateRowCount += 1;
      else if (receipt.status === "excluded") result.excludedRowCount += 1;
      else if (receipt.status === "blocked") result.blockedRowCount += 1;
      else result.conflictRowCount += 1;
      return result;
    },
    {
      sourceRowCount: 0,
      appliedRowCount: 0,
      duplicateRowCount: 0,
      excludedRowCount: 0,
      blockedRowCount: 0,
      conflictRowCount: 0,
      sourceSeconds: 0,
      appliedSeconds: 0,
      parity,
    },
  );
  return summary;
};

export const getTimeDoctorReceiptStatusLabel = (status: TimeDoctorImportRowReceipt["status"]) => {
  if (status === "applied") return "применено";
  if (status === "duplicate") return "дубликат";
  if (status === "excluded") return "исключено";
  if (status === "blocked") return "заблокировано";
  return "конфликт";
};

export const getTimeDoctorImportReceiptHistorySummary = (
  entry: Pick<ProjectImportHistoryEntry, "rowReceipts" | "receiptSummary">,
) => entry.receiptSummary ?? summarizeTimeDoctorImportReceipts(entry.rowReceipts ?? [], "verified");
