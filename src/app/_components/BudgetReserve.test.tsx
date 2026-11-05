import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BudgetReserve from "./BudgetReserve";

describe("budget reserve calculation state", () => {
  it("hides amounts and disables saving until the full calculation is ready", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={15748.45} savedPercent={15}
      complete={false} readOnly={false} saveStatus="saved" onSave={() => undefined} />);
    expect(html).not.toContain("2,362.27");
    expect(html).not.toContain("18,110.72");
    expect(html).toContain("Суммы появятся после завершения расчёта");
    expect(html).toMatch(/<button[^>]*disabled/);
  });
  it("shows cents while explicitly disabling editing for a read-only project", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={15748.45} savedPercent={15}
      complete readOnly saveStatus="saved" onSave={() => undefined} />);
    expect(html).toContain("$2,362.27");
    expect(html).toContain("$18,110.72");
    expect(html).toContain("Только просмотр");
    expect(html).toMatch(/<input[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*disabled/);
  });
});
