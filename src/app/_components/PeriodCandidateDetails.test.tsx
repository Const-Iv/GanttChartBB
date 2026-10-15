import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PeriodCandidateDetails from "./PeriodCandidateDetails";
import PeriodPlanningPreviewDialog from "./PeriodPlanningPreviewDialog";
import { buildTrustworthyReviewExample } from "@/lib/design-review/trustworthyPeriodReview";
import { calculatePeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

describe("period decision explanations from measured results", () => {
  it("uses the original calculation source for narration while retaining the stale-result guard", () => {
    const { source, request } = buildTrustworthyReviewExample();
    const preview = calculatePeriodPlanPreview({ snapshot: source, request });
    const screen = { ...source, resources: source.resources.map(resource => ({ ...resource, firstName: "Новое имя", hourlyRate: resource.hourlyRate + 1 })) };
    const render = (stale: boolean) => renderToStaticMarkup(<PeriodPlanningPreviewDialog open snapshot={screen}
      explanationSourceSnapshot={source} request={request} preview={preview} approvalPreview={null} previewIsStale={stale}
      onClose={() => undefined} onApprove={async () => null} />);
    const fresh = render(false);
    expect(fresh).toContain("Доступность сотрудников: Редактор: отпуск");
    expect(fresh).not.toContain("Нет исходного снимка");
    expect(fresh).not.toContain("Доступность сотрудников: Новое имя");
    expect(render(true)).toContain("Нет исходного снимка");
    expect(render(true)).not.toContain("Доступность сотрудников: Редактор: отпуск");
  });
  it.each(["improved", "later", "zero"] as const)("explains %s without requiring technical evidence inspection", kind => {
    const { source, request } = buildTrustworthyReviewExample();
    request.availabilityDrafts = [];
    if (kind === "improved") source.tasksData = source.tasksData.map(task => ({ ...task, startDate: parseProjectDateKey("2026-09-10") }));
    if (kind === "later") request.availabilityDrafts = source.resources.filter(resource => resource.id === "editor").map(resource => ({
      id: `leave-${resource.id}`, resourceId: resource.id, startDate: "2026-09-07", endDate: "2026-09-07", type: "vacation",
      description: `Отпуск: ${resource.firstName}`,
    }));
    if (kind === "zero") request.availabilityDrafts = [{ id: "unused-day", resourceId: "editor",
      startDate: "2026-09-12", endDate: "2026-09-12", type: "vacation", description: "Отпуск в нерабочий день" }];
    const preview = calculatePeriodPlanPreview({ snapshot: source, request });
    const receipt = preview.optimizationReceipt!;
    const candidateId = preview.optimizationCandidateId!;
    const explanation = receipt.periodExplanations!.explanations[receipt.periodExplanations!.candidates[candidateId]];
    expect(explanation.status).toBe("ready");
    const delta = explanation.reconciliation.total.calendarDays!;
    if (kind === "improved") expect(delta).toBeLessThan(0);
    else if (kind === "later") expect(delta).toBeGreaterThan(0);
    else expect(delta).toBe(0);
    const markup = renderToStaticMarkup(<PeriodCandidateDetails receipt={receipt} candidateId={candidateId} source={source} />);
    expect(markup).toContain("Все изменения работ");
    expect(markup).not.toContain("Сумма сверена");
    expect(markup).toContain("Полная стоимость");
    expect(markup).toContain("Выполненные");
    expect(markup).toContain("Технические проверки и источники");
    expect(markup).toContain("Доступность сотрудников");
    expect(markup).not.toContain("Арифметика итогов");
    if (kind === "later") expect(markup).toContain("Подготовить материалы");
    expect(markup).not.toContain("С условием:");
    expect(markup).not.toContain("Без него:");
  });
  it("distinguishes old schedule differences from saved causal evidence", () => {
    const { source, request } = buildTrustworthyReviewExample();
    const preview = calculatePeriodPlanPreview({ snapshot: source, request });
    const receipt = preview.optimizationReceipt!;
    const candidateId = preview.optimizationCandidateId!;
    const explanation = receipt.periodExplanations!.explanations[receipt.periodExplanations!.candidates[candidateId]];
    Reflect.deleteProperty(explanation, "concreteEvidence");
    const markup = renderToStaticMarkup(<PeriodCandidateDetails receipt={receipt} candidateId={candidateId} source={source} />);
    expect(markup).toContain("В старом расчёте подробные доказательства причин не сохранены");
    expect(markup).not.toContain("Пересборка прежней очереди");
    expect(markup).not.toContain("Сумма сверена");
  });
  it("keeps a conflict visible and prohibits applying an unverified result", () => {
    const { source, request } = buildTrustworthyReviewExample();
    source.tasksData = source.tasksData.map(task => task.id === "prepare" ? {
      ...task, constraintType: "FNLT", constraintDate: parseProjectDateKey("2026-09-07"),
    } : task);
    const preview = calculatePeriodPlanPreview({ snapshot: source, request });
    expect(preview.applyAllowed).toBe(false);
    const markup = renderToStaticMarkup(<PeriodPlanningPreviewDialog open snapshot={source} request={request} preview={preview} approvalPreview={null}
      onClose={() => undefined} onApprove={async () => null} />);
    expect(markup).toContain("Нельзя применить");
    expect(markup).not.toContain("Найдено улучшение");
  });
});
