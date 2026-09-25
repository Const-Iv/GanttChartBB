import { PeriodReplanClientError, type PeriodReplanOperationResult } from "@/lib/api";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { getPeriodPlanSnapshotHash } from "./certificate";

export const periodApplyOperationId = (idempotencyKey: string): string =>
  `period-replan-approval-${buildSemanticHash(idempotencyKey).replace(/^sha256:/, "").slice(0, 24)}`;

type PendingPeriodOperation = { projectId: string; replanId: string; operation: "apply" | "rollback"; idempotencyKey: string };
export const verifyPeriodOperationReadback = (result: PeriodReplanOperationResult, expected: PendingPeriodOperation): void => {
  if (result.projectId !== expected.projectId || result.replanId !== expected.replanId ||
    result.terminalReceipt.operation !== expected.operation || result.terminalReceipt.idempotencyKey !== expected.idempotencyKey) {
    throw new Error("Ответ сервера относится к другой операции. Проект в интерфейсе не заменён.");
  }
  if (result.projectRevision !== result.terminalReceipt.resultingProjectRevision ||
    getPeriodPlanSnapshotHash(result.snapshot) !== result.terminalReceipt.resultingSnapshotHash) {
    throw new Error("Ответ сервера не совпадает с сохранённым результатом. Проект в интерфейсе не заменён.");
  }
};
const storageKey = (projectId: string) => `ganttbb:pending-period-operation:${projectId}`;
export const readPendingPeriodOperation = (projectId: string): PendingPeriodOperation | null => {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(storageKey(projectId));
    if (!value) return null;
    const pending = JSON.parse(value) as PendingPeriodOperation | null;
    if (!pending || pending.projectId !== projectId || typeof pending.replanId !== "string" || !pending.replanId ||
      typeof pending.idempotencyKey !== "string" || !pending.idempotencyKey || !["apply", "rollback"].includes(pending.operation)) {
      throw new Error("Invalid pending operation");
    }
    return pending;
  } catch {
    throw new Error("Не удалось прочитать запись незавершённой операции. Нельзя отправить новую операцию до проверки результата.");
  }
};
export const clearPendingPeriodOperation = (pending: PendingPeriodOperation) => {
  if (typeof window !== "undefined" && readPendingPeriodOperation(pending.projectId)?.idempotencyKey === pending.idempotencyKey) {
    window.localStorage.removeItem(storageKey(pending.projectId));
  }
};

// An uncertain write is never dispatched again. Subsequent attempts only read
// the same operation, including when the first response was lost in transit.
export const createPeriodOperationAttempt = ({ write, read, projectId, replanId, operation, idempotencyKey }: {
  write: () => Promise<unknown>;
  read: () => Promise<PeriodReplanOperationResult>;
  projectId: string; replanId: string; operation: "apply" | "rollback"; idempotencyKey: string;
}) => {
  let dispatched = false;
  let pending: Promise<PeriodReplanOperationResult> | null = null;
  let writeError: unknown;
  const run = (): Promise<PeriodReplanOperationResult> => {
    if (pending) return pending;
    pending = (async () => {
      if (!dispatched) {
        const existing = readPendingPeriodOperation(projectId);
        if (existing && (existing.idempotencyKey !== idempotencyKey || existing.operation !== operation || existing.replanId !== replanId)) {
          throw new Error("Результат предыдущей операции не подтверждён. Обновите историю: новая запись заблокирована до проверки результата.");
        }
        if (typeof window !== "undefined") window.localStorage.setItem(storageKey(projectId), JSON.stringify({ projectId, replanId, operation, idempotencyKey }));
        dispatched = true;
        if (!existing) try { await write(); } catch (error) {
          writeError = error;
          if (error instanceof PeriodReplanClientError && error.status >= 400 && error.status < 500) {
            clearPendingPeriodOperation({ projectId, replanId, operation, idempotencyKey });
            throw error;
          }
        }
      }
      let result: PeriodReplanOperationResult;
      try { result = await read(); } catch {
        const detail = writeError instanceof Error ? ` ${writeError.message}` : "";
        throw new Error(`Результат операции пока не подтверждён. Повторное нажатие только проверит её статус; повторной записи не будет.${detail}`);
      }
      verifyPeriodOperationReadback(result, { projectId, replanId, operation, idempotencyKey });
      clearPendingPeriodOperation({ projectId, replanId, operation, idempotencyKey });
      return result;
    })().finally(() => { pending = null; });
    return pending;
  };
  return { run };
};
