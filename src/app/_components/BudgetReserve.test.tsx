import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BudgetReserve from "./BudgetReserve";

describe("budget reserve calculation state", () => {
  it("excludes administration in the visible reserve while retaining it in the total", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={300} administrativeCost={100} savedPercent={15}
      complete readOnly={false} saveStatus="saved" onSave={() => undefined} />);
    expect(html).toContain("$30.00");
    expect(html).toContain("$330.00");
    expect(html).toContain("Администрирование исключено");
  });

  it("hides amounts and disables saving until the full calculation is ready", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={15748.45} savedPercent={15}
      complete={false} readOnly={false} saveStatus="saved" onSave={() => undefined} />);
    expect(html).not.toContain("2,362.27");
    expect(html).not.toContain("18,110.72");
    expect(html).toContain("Суммы появятся после завершения расчёта");
    expect(html).toMatch(/<button[^>]* disabled=""/);
  });
  it("shows cents while explicitly disabling editing for a read-only project", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={15748.45} savedPercent={15}
      complete readOnly saveStatus="saved" onSave={() => undefined} />);
    expect(html).toContain("$2,362.27");
    expect(html).toContain("$18,110.72");
    expect(html).toContain("Только просмотр");
    expect(html).toMatch(/<input[^>]* disabled=""/);
    expect(html).toMatch(/<button[^>]* disabled=""/);
  });

  it("locks both write controls for an access-restricted viewer while keeping totals readable", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={15748.45} savedPercent={15}
      complete readOnly={false} accessReadOnly saveStatus="saved" onSave={() => undefined} />);
    expect(html.match(/data-testid="locked-control"/g)).toHaveLength(2);
    expect(html).toContain("Резерв бюджета: нет доступа");
    expect(html).toContain("Сохранить резерв: нет доступа");
    expect(html).toContain("У вас доступ только для просмотра.");
    expect(html).toMatch(/<input[^>]* disabled=""/);
    expect(html).toContain("$2,362.27");
    expect(html).toContain("$18,110.72");
  });

  it("keeps the existing owner controls without access locks", () => {
    const html = renderToStaticMarkup(<BudgetReserve base={1000} savedPercent={15}
      complete readOnly={false} saveStatus="saved" onSave={() => undefined} />);
    expect(html).not.toContain('data-testid="locked-control"');
    expect(html).not.toMatch(/<input[^>]* disabled=""/);
    expect(html).toContain("$150.00");
  });
});
