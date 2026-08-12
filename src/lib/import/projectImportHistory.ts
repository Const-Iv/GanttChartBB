import { roundMoneyForDisplay } from "@/lib/budget/money";
import { compareProjectImportHistoryEntriesDesc } from "@/lib/import/projectImportRollback";
import type {
  ProjectImportHistoryEntry,
  ResourcePayment,
  TimeDoctorImportRowReceipt,
  TimeDoctorImportReceiptSummary,
} from "@/lib/types";

const roundValue = (value: number, digits: number) => {
  const scale = 10 ** digits;
  return Math.round((value + Number.EPSILON) * scale) / scale;
};

export const createTimeDoctorImportHistoryEntry = (params: {
  id: string;
  importedAt: Date;
  sourceHash?: string | null;
  sourceFileName?: string | null;
  previewHours: number;
  actualHours: number;
  previewAccruedAmount: number;
  actualAccruedAmount: number;
  rowReceipts?: TimeDoctorImportRowReceipt[];
  receiptSummary?: TimeDoctorImportReceiptSummary;
}): ProjectImportHistoryEntry => ({
  id: params.id,
  kind: "time-doctor",
  importedAt: params.importedAt,
  sourceHash: params.sourceHash ?? null,
  sourceFileName: params.sourceFileName ?? null,
  previewHours: roundValue(params.previewHours, 4),
  actualHours: roundValue(params.actualHours, 4),
  previewAccruedAmount: roundValue(params.previewAccruedAmount, 2),
  actualAccruedAmount: roundValue(params.actualAccruedAmount, 2),
  previewPaidAmount: null,
  actualPaidAmount: null,
  appliedRevision: null,
  rollbackAvailable: false,
  rowReceipts: params.rowReceipts,
  receiptSummary: params.receiptSummary,
});

export const createPaymentImportHistoryEntry = (params: {
  id: string;
  importedAt: Date;
  sourceHash?: string | null;
  sourceFileName?: string | null;
  previewPaidAmount: number;
  actualPaidAmount: number;
}): ProjectImportHistoryEntry => ({
  id: params.id,
  kind: "payment-csv",
  importedAt: params.importedAt,
  sourceHash: params.sourceHash ?? null,
  sourceFileName: params.sourceFileName ?? null,
  previewHours: null,
  actualHours: null,
  previewAccruedAmount: null,
  actualAccruedAmount: null,
  previewPaidAmount: roundValue(params.previewPaidAmount, 2),
  actualPaidAmount: roundValue(params.actualPaidAmount, 2),
  appliedRevision: null,
  rollbackAvailable: false,
});

export const sumResourcePayments = (payments: readonly ResourcePayment[]) =>
  payments.reduce((total, payment) => total + payment.amount, 0);

export const getVisibleHoursDiscrepancy = (preview: number, actual: number) => {
  const deltaMinutes = Math.round(actual * 60) - Math.round(preview * 60);
  return deltaMinutes === 0 ? null : deltaMinutes / 60;
};

export const getVisibleMoneyDiscrepancy = (preview: number, actual: number) => {
  const delta = roundMoneyForDisplay(actual, 1) - roundMoneyForDisplay(preview, 1);
  return Math.abs(delta) < 0.05 ? null : roundMoneyForDisplay(delta, 1);
};

export const selectLatestImportHistoryEntries = (
  entries: readonly ProjectImportHistoryEntry[],
  metric: "hours" | "accrued" | "paid",
  limit = 2,
) => entries
  .filter(entry => {
    if (metric === "hours") return entry.previewHours !== null && entry.actualHours !== null;
    if (metric === "accrued") {
      return entry.previewAccruedAmount !== null && entry.actualAccruedAmount !== null;
    }
    return entry.previewPaidAmount !== null && entry.actualPaidAmount !== null;
  })
  .sort(compareProjectImportHistoryEntriesDesc)
  .slice(0, limit);
