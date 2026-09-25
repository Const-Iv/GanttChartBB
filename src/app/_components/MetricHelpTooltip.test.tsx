import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import MetricHelpTooltip, {
  planningCounterHelpItems,
} from "@/app/_components/MetricHelpTooltip";

describe("MetricHelpTooltip", () => {
  it("keeps the four approved labels, names and explanations", () => {
    expect(planningCounterHelpItems).toEqual([
      expect.objectContaining({
        label: "Проверено вариантов",
        accessibleName: "Что означает «Проверено вариантов»",
        text: "Сколько разных настроек плана система уже рассчитала и сравнила.",
      }),
      expect.objectContaining({
        label: "Попытки перестроения",
        accessibleName: "Что означает «Попытки перестроения»",
      }),
      expect.objectContaining({
        label: "Проходы уплотнения",
        accessibleName: "Что означает «Проходы уплотнения»",
      }),
      expect.objectContaining({
        label: "Продолжения расчёта",
        accessibleName: "Что означает «Продолжения расчёта»",
      }),
    ]);
  });

  it("renders a native named trigger and keeps Escape ahead of the workspace handler", () => {
    const html = renderToStaticMarkup(
      <MetricHelpTooltip
        item={planningCounterHelpItems[0]}
        open={false}
        onOpen={() => undefined}
        onClose={() => undefined}
      />,
    );
    const source = readFileSync(
      path.resolve(process.cwd(), "src/app/_components/MetricHelpTooltip.tsx"),
      "utf8",
    );

    expect(html).toContain("<button");
    expect(html).toContain('aria-label="Что означает «Проверено вариантов»"');
    expect(source).toContain('role="tooltip"');
    expect(source).toContain('document.addEventListener("keydown", handleEscape, true)');
    expect(source).toContain("event.stopPropagation()");
    expect(source).not.toContain("triggerRef.current?.focus()");
    expect(source).toContain('maxWidth: "min(18rem, calc(100vw - 2rem))"');
  });
});
