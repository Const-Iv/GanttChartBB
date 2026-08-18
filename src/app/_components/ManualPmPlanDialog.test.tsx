import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import ManualPmPlanDialog, {
  restoreManualPmPlanDialogFocus,
} from "@/app/_components/ManualPmPlanDialog";
import type { ManualPmPlanReview } from "@/lib/types";

const createReview = (ready: boolean): ManualPmPlanReview => ({
  formulaVersion: "manual-pm-plan/v1",
  sourceProjectRevision: 7,
  validationHash: "validation-hash",
  ready,
  range: {
    id: "cycle-1",
    kind: "cycle",
    label: "Cycle 1",
    startDate: "2026-04-01",
    endDate: "2026-04-07",
  },
  constraints: {
    activeBlockLimitPerResource: 1,
    absenceInputConfirmed: true,
    availabilityDrafts: [],
    budgetRows: [],
    budgetChecks: [],
  },
  summary: {
    completionTaskCount: 213,
    scheduledTaskCount: 174,
    plannedHours: 155.6,
    employeeCount: 9,
    plannedCost: 1200,
  },
  employees: [
    { resourceId: "res-1", resourceLabel: "Илья Чернышев", taskCount: 61, plannedHours: 51.2 },
  ],
  blockers: ready ? [] : [{
    id: "absence-1",
    kind: "absence_conflict",
    message: "Задача запланирована во время отсутствия.",
    details: {},
  }],
  warnings: [{
    id: "wip-1",
    kind: "wip_exceeded",
    message: "WIP превышен.",
    details: {},
  }],
});

describe("ManualPmPlanDialog", () => {
  it("renders blocker-first summary and disables immutable approval", () => {
    const markup = renderToStaticMarkup(
      <ManualPmPlanDialog
        open
        review={createReview(false)}
        onClose={() => undefined}
        onApprove={() => undefined}
      />
    );

    expect(markup).toContain("Нельзя зафиксировать");
    expect(markup).toContain("Задача запланирована во время отсутствия.");
    expect(markup).toContain("WIP превышен.");
    expect(markup).toContain("К завершению");
    expect(markup).toContain("Сотрудник");
    expect(markup.indexOf("Нельзя зафиксировать")).toBeLessThan(markup.indexOf("К завершению"));
    const approveButton = markup.match(/<button[^>]*data-testid="manual-pm-plan-approve"[^>]*>/)?.[0];
    expect(approveButton).toContain('disabled=""');
  });

  it("shows the four approved metrics and one enabled confirmation", () => {
    const markup = renderToStaticMarkup(
      <ManualPmPlanDialog
        open
        review={createReview(true)}
        onClose={() => undefined}
        onApprove={() => undefined}
      />
    );

    expect(markup).toContain("План готов к фиксации");
    expect(markup).toContain("Период уже выбран в форме");
    expect(markup).toContain("213");
    expect(markup).toContain("174");
    expect(markup).toContain("155,6");
    expect(markup).toContain("Илья Чернышев");
    const approveButton = markup.match(/<button[^>]*data-testid="manual-pm-plan-approve"[^>]*>/)?.[0];
    expect(approveButton).toBeTruthy();
    expect(approveButton).not.toContain('disabled=""');
    expect(markup).toContain("Зафиксировать план");
  });

  it("renders no surface when closed", () => {
    expect(renderToStaticMarkup(
      <ManualPmPlanDialog
        open={false}
        review={createReview(true)}
        onClose={() => undefined}
        onApprove={() => undefined}
      />
    )).toBe("");
  });

  it("restores focus to the explicit trigger after the dialog closes", async () => {
    const focus = vi.fn();
    const trigger = { isConnected: true, focus } as unknown as HTMLElement;

    restoreManualPmPlanDialogFocus(trigger);
    await Promise.resolve();

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("binds the return-focus ref to the manual fixation trigger", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/app/_components/PeriodPlanningPanel.tsx"),
      "utf8",
    );
    const manualTrigger = source.match(
      /<button\s+ref=\{manualApproveButtonRef\}[\s\S]*?data-testid="period-planning-manual-approve"/,
    )?.[0];

    expect(manualTrigger).toBeTruthy();
    expect(manualTrigger).not.toContain("handleAddAvailabilityDraft");
  });

  it("defers initial focus and traps focus that starts outside the dialog", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/app/_components/ManualPmPlanDialog.tsx"),
      "utf8",
    );

    expect(source).toContain("window.requestAnimationFrame(() => closeButtonRef.current?.focus())");
    expect(source).toContain("if (!dialog?.contains(activeElement))");
  });

  it("binds the no-absence declaration and submitted drafts to the exact range", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/app/_components/PeriodPlanningPanel.tsx"),
      "utf8",
    );

    expect(source).toContain("noAbsencesConfirmedRangeKey === currentRangeKey");
    expect(source).toContain("draft.endDate >= currentRange.startDate && draft.startDate <= currentRange.endDate");
    expect(source).toContain("availabilityDrafts: relevantAvailabilityDrafts");
    expect(source).toContain('setNoAbsencesConfirmedRangeKey(event.target.checked ? currentRangeKey : "")');
  });
});
