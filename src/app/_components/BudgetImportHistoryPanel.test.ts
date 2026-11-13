import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import BudgetImportHistoryPanel from "@/app/_components/BudgetImportHistoryPanel";
import type { ProjectImportHistoryEntry } from "@/lib/types";

const entry = (overrides: Partial<ProjectImportHistoryEntry>): ProjectImportHistoryEntry => ({
  id: "entry-1",
  kind: "time-doctor",
  importedAt: new Date("2026-07-29T12:00:00.000Z"),
  sourceHash: null,
  sourceFileName: null,
  previewHours: 31,
  actualHours: 30,
  previewAccruedAmount: 310,
  actualAccruedAmount: 300,
  previewPaidAmount: null,
  actualPaidAmount: null,
  appliedRevision: null,
  rollbackAvailable: false,
  ...overrides,
});

const render = (entries: ProjectImportHistoryEntry[]) => renderToStaticMarkup(
  createElement(BudgetImportHistoryPanel, {
    entries,
    formatHours: value => `${value}:00`,
    formatMoney: value => `$${value.toFixed(1)}`,
    onRollbackLatest: () => undefined,
  })
);

describe("BudgetImportHistoryPanel", () => {
  it("renders three columns, one accessible toggle and mismatch details", () => {
    const html = render([entry({})]);
    expect(html).toContain("Последние импорты");
    expect(html).toContain("Часы");
    expect(html).toContain("Бюджет");
    expect(html).toContain("Выплаты");
    expect(html).toContain("Расхождение с превью −1:00");
    expect(html).toContain("ожидалось 31:00");
    expect(html).toContain("15:00");
    expect(html.match(/data-testid="budget-import-history-toggle"/g)).toHaveLength(1);
    expect(html.match(/data-testid="budget-import-history-rollback"/g)).toHaveLength(1);
    expect(html).toContain("Откат недоступен: импорт создан до поддержки безопасного отката");
    expect(html).toContain("aria-expanded=\"true\"");
    expect(html).toContain("aria-controls=\"budget-import-history-content\"");
    expect(html).not.toContain("upload");
  });

  it("enables exactly one rollback action for the global latest reversible import", () => {
    const html = render([
      entry({ id: "older", appliedRevision: 2, rollbackAvailable: true }),
      entry({ id: "latest", appliedRevision: 3, rollbackAvailable: true }),
    ]);
    expect(html.match(/data-testid="budget-import-history-rollback"/g)).toHaveLength(1);
    expect(html).toContain("Удалить последний импорт: Time Doctor");
    expect(html).not.toContain("disabled=\"\"");
  });

  it("omits mismatch DOM for visible equality and limits each metric to two rows", () => {
    const html = render([
      entry({ id: "old", importedAt: new Date("2026-07-27"), previewHours: 1, actualHours: 1, previewAccruedAmount: 10, actualAccruedAmount: 10 }),
      entry({ id: "new-a", importedAt: new Date("2026-07-29"), previewHours: 1, actualHours: 1, previewAccruedAmount: 10, actualAccruedAmount: 10 }),
      entry({ id: "new-b", importedAt: new Date("2026-07-28"), previewHours: 1, actualHours: 1, previewAccruedAmount: 10, actualAccruedAmount: 10 }),
    ]);
    expect(html).not.toContain("budget-import-history-discrepancy");
    expect(html.match(/data-testid="budget-import-history-row"/g)).toHaveLength(4);
  });

  it("hides the entire panel without history", () => {
    expect(render([])).toBe("");
  });

  it("distinguishes Time Tracker removals and signed history from Time Doctor", () => {
    const html = render([entry({ kind: "time-tracker", previewHours: -1, actualHours: -1, rollbackAvailable: true, receiptSummary: {
      sourceRowCount: 1, appliedRowCount: 1, duplicateRowCount: 0, excludedRowCount: 0, blockedRowCount: 0, conflictRowCount: 0,
      sourceSeconds: 0, appliedSeconds: 0, parity: "verified", removedRowCount: 1, deltaSeconds: -3600,
    } })]);
    expect(html).toContain("Удалить последний импорт: Time Tracker");
    expect(html).toContain("1 удалено");
    expect(html).toContain("−1:00");
    expect(html).not.toContain("Time Doctor");
    expect(html).not.toContain("Импорт выплат");
  });

  it("shows Time Doctor receipt provenance without exposing raw CSV", () => {
    const html = render([entry({
      sourceFileName: "td-2026-08.csv",
      sourceHash: "abcdef1234567890",
      rowReceipts: [
        { sourceRowId: "row-1", rowNumber: 1, taskId: "task-1", resourceId: "resource-1", dateKey: "2026-08-01", seconds: 3600, status: "applied", operation: "append" },
        { sourceRowId: "row-2", rowNumber: 2, taskId: "task-1", resourceId: "resource-1", dateKey: "2026-08-01", seconds: 1800, status: "duplicate", operation: "skip" },
      ],
      receiptSummary: {
        sourceRowCount: 2,
        appliedRowCount: 1,
        duplicateRowCount: 1,
        excludedRowCount: 0,
        blockedRowCount: 0,
        conflictRowCount: 0,
        sourceSeconds: 5400,
        appliedSeconds: 3600,
        parity: "verified",
      },
    })]);
    expect(html).toContain("td-2026-08.csv");
    expect(html).toContain("1 применено · 1 дубликатов");
    expect(html).toContain("receipt проверен");
    expect(html).not.toContain("row-1");
  });
});
