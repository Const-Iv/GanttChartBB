import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import TimeDoctorEffectSummaryPanel from "@/app/_components/TimeDoctorEffectSummaryPanel";
import { formatWorkHours } from "@/lib/workHoursFormat";

const summary = {
  totalHours: -2.5,
  totalAmount: -250,
  incomingHours: 12.5,
  incomingAmount: 1250,
  existingHours: 15,
  existingAmount: 1500,
  resultingHours: 12.5,
  resultingAmount: 1250,
  employeeCount: 2,
  decisionEffects: [],
  rows: [
    {
      resourceId: "res-1",
      resourceName: "Анна Иванова",
      hours: -1.5,
      amount: -150,
      incomingHours: 7.5,
      incomingAmount: 750,
      existingHours: 9,
      existingAmount: 900,
      resultingHours: 7.5,
      resultingAmount: 750,
    },
    {
      resourceId: "res-2",
      resourceName: "Борис Петров",
      hours: -1,
      amount: -100,
      incomingHours: 5,
      incomingAmount: 500,
      existingHours: 6,
      existingAmount: 600,
      resultingHours: 5,
      resultingAmount: 500,
    },
  ],
};

const renderPanel = (collapsed: boolean) =>
  renderToStaticMarkup(
    React.createElement(TimeDoctorEffectSummaryPanel, {
      summary,
      includedCount: 2,
      skippedCount: 1,
      collapsed,
      onToggleCollapsed: () => undefined,
      formatHoursValue: formatWorkHours,
      formatMoney: value => `$${value.toFixed(1)}`,
    })
  );

describe("TimeDoctorEffectSummaryPanel", () => {
  it("hides employee rows when collapsed while keeping import totals visible", () => {
    const markup = renderPanel(true);

    expect(markup).toContain('data-testid="time-doctor-effect-summary"');
    expect(markup).toContain('data-testid="time-doctor-effect-summary-header"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-label="Показать сотрудников"');
    expect(markup).toContain("−2:30 ч");
    expect(markup).toContain("−$250.0");
    expect(markup).toContain("В файле");
    expect(markup).toContain("Сейчас на затронутых датах");
    expect(markup).toContain("Станет на затронутых датах");
    expect(markup).not.toContain('data-testid="time-doctor-effect-row"');
    expect(markup).not.toContain("Анна Иванова");
    expect(markup).not.toContain("Борис Петров");
  });

  it("shows net change first and keeps absolute file/result metrics separate", () => {
    const markup = renderPanel(true);
    const headerStart = markup.indexOf('data-testid="time-doctor-effect-summary-header"');
    const headerEnd = markup.indexOf("</button>", headerStart);
    const headerMarkup = markup.slice(headerStart, headerEnd);

    expect(headerStart).toBeGreaterThanOrEqual(0);
    expect(headerMarkup).toContain("Изменение проекта");
    expect(headerMarkup).toContain("В файле");
    expect(headerMarkup).toContain("Сейчас на затронутых датах");
    expect(headerMarkup).toContain("Станет на затронутых датах");
    expect(headerMarkup).toContain("В работу:");
    expect(headerMarkup).toContain("Пропущено:");
    expect(headerMarkup).toContain('aria-label="Показать сотрудников"');
  });

  it("shows employee rows when expanded and exposes a collapse control", () => {
    const markup = renderPanel(false);

    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('aria-label="Свернуть сотрудников"');
    expect(markup).toContain('data-testid="time-doctor-effect-row"');
    expect(markup).toContain("Анна Иванова");
    expect(markup).toContain("Борис Петров");
    expect(markup).toContain("Сейчас");
    expect(markup).toContain("Станет");
    expect(markup).toContain("Изменение");
    expect(markup).toContain("9:00 ч · $900.0");
    expect(markup).toContain("7:30 ч · $750.0");
  });
});
