import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import TimeDoctorEffectSummaryPanel from "@/app/_components/TimeDoctorEffectSummaryPanel";
import { formatWorkHours } from "@/lib/workHoursFormat";

const summary = {
  totalHours: 12.5,
  totalAmount: 1250,
  employeeCount: 2,
  rows: [
    {
      resourceId: "res-1",
      resourceName: "Анна Иванова",
      hours: 7.5,
      amount: 750,
    },
    {
      resourceId: "res-2",
      resourceName: "Борис Петров",
      hours: 5,
      amount: 500,
    },
  ],
};

const renderPanel = (collapsed: boolean) =>
  renderToStaticMarkup(
    React.createElement(TimeDoctorEffectSummaryPanel, {
      summary,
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
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain("Показать сотрудников");
    expect(markup).toContain("12:30");
    expect(markup).toContain("$1250.0");
    expect(markup).not.toContain('data-testid="time-doctor-effect-row"');
    expect(markup).not.toContain("Анна Иванова");
    expect(markup).not.toContain("Борис Петров");
  });

  it("shows employee rows when expanded and exposes a collapse control", () => {
    const markup = renderPanel(false);

    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain("Свернуть сотрудников");
    expect(markup).toContain('data-testid="time-doctor-effect-row"');
    expect(markup).toContain("Анна Иванова");
    expect(markup).toContain("Борис Петров");
  });
});
