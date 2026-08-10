import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(
    process.cwd(),
    "src/app/design-review/group-delete-layer/page.tsx",
  ),
  "utf8",
);

describe("group delete layer design-review page contracts", () => {
  it("renders a faithful current-to-two-variants decision with opt-in", () => {
    expect(source).toContain("Сейчас → 2 варианта");
    expect(source).toContain("group-delete-layer-option");
    expect(source).toContain("item.options.map");
    expect(source).toContain("<LayerPreview variantId={option.id} />");
    expect(source).toContain("native-dialog-top-layer");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Компромисс:");
    expect(source).toContain("Затронутый scope:");
    expect(source).toContain("Evidence:");
  });

  it("persists selection and preserves the full-selection copy fallback", () => {
    expect(source).toContain("GROUP_DELETE_LAYER_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain(
      "textarea.setSelectionRange(0, textarea.value.length)",
    );
    expect(source).toContain("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Cmd/Ctrl+C");
  });

  it("keeps canonical prompt labels and narrow-safe readable styles", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("max-w-full");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-[14px] leading-6 text-black");
  });
});
