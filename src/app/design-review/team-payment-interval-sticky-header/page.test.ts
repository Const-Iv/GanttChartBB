import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(
    process.cwd(),
    "src/app/design-review/team-payment-interval-sticky-header/page.tsx",
  ),
  "utf8",
);

describe("team payment interval design-review page contracts", () => {
  it("renders all three current-to-variant decisions with explicit opt-in", () => {
    expect(source).toContain("Сейчас →");
    expect(source).toContain("project-start-through-today");
    expect(source).toContain("deletion-payment-total");
    expect(source).toContain("team-table-sticky-header");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Компромисс:");
    expect(source).toContain("Затронутый scope:");
    expect(source).toContain("Evidence:");
  });

  it("persists selection and preserves full-selection copy fallback", () => {
    expect(source).toContain("TEAM_PAYMENT_INTERVAL_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Cmd/Ctrl+C");
  });

  it("keeps the canonical prompt labels and narrow-safe readable styles", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("max-w-full");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-[14px] leading-6 text-black");
  });
});
