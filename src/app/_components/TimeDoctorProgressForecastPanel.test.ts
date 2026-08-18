import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import TimeDoctorProgressForecastPanel from "@/app/_components/TimeDoctorProgressForecastPanel";

describe("TimeDoctorProgressForecastPanel", () => {
  it("keeps the forecast compact and hides reasons behind an explicit disclosure", () => {
    const markup = renderToStaticMarkup(
      React.createElement(TimeDoctorProgressForecastPanel, {
        forecast: {
          beforePercent: 70,
          afterPercent: 69.74,
          deltaPercent: -0.26,
          newTasks: [{ id: "new-1", name: "Новая задача" }],
          reopenedTasks: [{ id: "old-1", name: "Переоткрытая задача" }],
        },
      })
    );

    expect(markup).toContain("Выполнение после импорта");
    expect(markup).toContain("70% → 69,74%");
    expect(markup).toContain("Δ -0,26 п.п.");
    expect(markup).toContain("Причины (2)");
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain("Новые задачи");
    expect(markup).not.toContain("Переоткрытые задачи");
  });
});
