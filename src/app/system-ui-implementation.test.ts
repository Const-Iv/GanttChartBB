import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = (file: string) => readFileSync(path.resolve(process.cwd(), file), "utf8");

describe("selected system UI direction", () => {
  it("keeps the project shell semantic and the active tab visible", () => {
    const page = source("src/app/page.tsx");
    expect(page).toContain('<header');
    expect(page).toContain('<main');
    expect(page).toContain('ref={projectTabsRef}');
    expect(page).toContain('window.matchMedia("(prefers-reduced-motion: reduce)").matches');
    expect(page).toContain('scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest", inline: "center" })');
  });

  it("adds the Gantt mini-map and narrow inspector without replacing the canvas", () => {
    const page = source("src/app/page.tsx");
    expect(page).toContain('data-testid="gantt-mini-map"');
    expect(page).toContain('data-testid="gantt-mobile-inspector"');
    expect(page).toContain('data-gantt-scroll-container="true"');
    expect(page).toContain('scrollToDayIndex(deadlineDayIndex)');
  });

  it("orders analytics as summary then expandable evidence", () => {
    const page = source("src/app/page.tsx");
    expect(page.indexOf('data-testid="analytics-decision-summary"')).toBeLessThan(
      page.indexOf('data-testid="analytics-evidence-layer"'),
    );
    expect(page).toContain('Полные данные ключевых метрик');
  });

  it("expresses planning as four steps with a sticky preview/apply rail", () => {
    const planning = source("src/app/_components/PeriodPlanningPanel.tsx");
    expect(planning).toContain('data-testid="period-planning-steps"');
    expect(planning).toContain('label: "1 Период"');
    expect(planning).toContain('label: "4 Применение"');
    expect(planning).toContain('data-planning-section="preview-apply"');
    expect(planning).toContain('data-testid="period-planning-action-rail"');
    expect(planning).toContain('md:grid-cols-[minmax(0,1fr)_280px]');
    expect(planning).toContain('md:bottom-auto md:top-0');
  });
});
