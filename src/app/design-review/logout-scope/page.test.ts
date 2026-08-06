import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/logout-scope/page.tsx"),
  "utf8",
);

describe("logout-scope design-review page contracts", () => {
  it("shows the real current/proposed route behavior and one opt-in variant", () => {
    expect(source).toContain("Сейчас → вариант 1");
    expect(source).toContain('kind="project" showLogout');
    expect(source).toContain('kind="project" showLogout={false}');
    expect(source.match(/kind="projects" showLogout/g)).toHaveLength(2);
    expect(source).toContain("Взять в работу");
    expect(source).toContain("LOGOUT_SCOPE_OPTION_ID");
    expect(source).toContain("Комментарий владельца");
  });

  it("persists selection and preserves the copy fallback", () => {
    expect(source).toContain("LOGOUT_SCOPE_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Cmd/Ctrl+C");
  });

  it("keeps the canonical labels and readable narrow-safe prompt", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("max-w-full");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-[14px] leading-6 text-black");
  });
});
