import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ImportRollbackDialog from "@/app/_components/ImportRollbackDialog";
import type { ProjectImportHistoryEntry } from "@/lib/types";

const entry: ProjectImportHistoryEntry = {
  id: "td-1",
  kind: "time-doctor",
  importedAt: new Date("2026-07-31T08:00:00.000Z"),
  sourceHash: null,
  sourceFileName: null,
  previewHours: 2,
  actualHours: 1.5,
  previewAccruedAmount: 20,
  actualAccruedAmount: 15,
  previewPaidAmount: null,
  actualPaidAmount: null,
  appliedRevision: 7,
  rollbackAvailable: true,
};

const render = (step: 1 | 2, error: string | null = null) => renderToStaticMarkup(
  createElement(ImportRollbackDialog, {
    entry,
    step,
    busy: false,
    error,
    formatHours: value => `${value} ч`,
    formatMoney: value => `$${value}`,
    onStepChange: () => undefined,
    onClose: () => undefined,
    onConfirm: () => undefined,
  })
);

describe("ImportRollbackDialog", () => {
  it("shows the selected import and a non-destructive first confirmation", () => {
    const html = render(1);
    expect(html).toContain("role=\"dialog\"");
    expect(html).toContain("aria-modal=\"true\"");
    expect(html).toContain("Удалить последний импорт?");
    expect(html).toContain("Time Doctor");
    expect(html).toContain("Часы: +1.5 ч");
    expect(html).toContain("Продолжить");
    expect(html).not.toContain("Удалить импорт и откатить");
  });

  it("renders the destructive CTA only on the second confirmation and keeps errors visible", () => {
    const html = render(2, "Данные изменились");
    expect(html).toContain("Подтвердите откат импорта");
    expect(html).toContain("Удалить импорт и откатить");
    expect(html).toContain("role=\"alert\"");
    expect(html).toContain("Данные изменились");
  });
});
