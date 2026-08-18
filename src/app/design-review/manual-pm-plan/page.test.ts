import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const pageSource = () =>
  readFileSync(
    resolve(process.cwd(), "src/app/design-review/manual-pm-plan/page.tsx"),
    "utf8",
  );

describe("manual PM plan design review page", () => {
  it("shows real current-state evidence and rendered variants for every decision", () => {
    const source = pageSource();

    expect(source).toContain("manualPmPlanReviewItems.map");
    expect(source).toContain("CurrentEntrySurface");
    expect(source).toContain("ExistingLifecycle");
    expect(source).toContain("CurrentCoverage");
    expect(source).toContain("OptionVisual");
    expect(source).toContain("Зафиксировать ручной план");
    expect(source).toContain("155,6");
    expect(source).toContain("Период уже выбран в форме");
    expect(source).toContain("нельзя зафиксировать · 2 блокера");
    expect(source).toContain("когда исполнитель в отпуске");
    expect(source).toContain("превышает заданный PM лимит бюджета");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца к решению");
  });

  it("persists decisions and implements the canonical prompt copy fallback", () => {
    const source = pageSource();

    expect(source).toContain("MANUAL_PM_PLAN_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("promptRef.current.focus()");
    expect(source).toContain("promptRef.current.select()");
    expect(source).toContain("Cmd/Ctrl+C");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-sm leading-6 text-black");
    expect(source).toContain("overflow-x-clip");
  });
});
