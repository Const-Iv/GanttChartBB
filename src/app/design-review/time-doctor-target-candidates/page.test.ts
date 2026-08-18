import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(
    process.cwd(),
    "src/app/design-review/time-doctor-target-candidates/page.tsx",
  ),
  "utf8",
);

describe("Time Doctor target candidates design-review page contract", () => {
  it("renders the real current state and all five concrete variants", () => {
    expect(source).toContain('variantId === "current" && itemId === "candidate-identification"');
    expect(source).toContain('variantId === "enriched-native-select"');
    expect(source).toContain('variantId === "candidate-passport-listbox"');
    expect(source).toContain('variantId === "candidate-list-with-detail"');
    expect(source).toContain('variantId === "block-and-refresh-candidates"');
    expect(source).toContain('variantId === "revalidate-on-apply"');
    expect(source).toContain("6.1 · Курс №6.1 (в проекте)");
    expect(source).toContain("Рекомендация:");
  });

  it("keeps independent opt-ins, one radio per option group and owner comments", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain('type="radio"');
    expect(source).toContain('name={`time-doctor-target-${item.id}`}');
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("maxLength={2000}");
  });

  it("persists and resets preferences without mutating application data", () => {
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("createDefaultTimeDoctorTargetCandidatesReviewSelection()");
    expect(source).toContain("Данные не меняются");
  });

  it("uses canonical prompt labels and readable narrow-safe styles", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source.match(/Prompt для реализации/g)?.length).toBeGreaterThanOrEqual(2);
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
  });

  it("uses the canonical public logo under the configured base path", () => {
    expect(source).toContain('src={`${basePath}/logo-bb.png`}');
  });

  it("selects the entire prompt before copy and keeps selection on success or fallback", () => {
    const snapshotIndex = source.indexOf("const promptSnapshot = textarea.value");
    const clipboardIndex = source.indexOf("navigator.clipboard.writeText(promptSnapshot)");
    const successIndex = source.indexOf("Prompt скопирован и оставлен выделенным целиком.");
    const fallbackIndex = source.indexOf("Prompt выделен целиком. Нажмите Cmd/Ctrl+C");

    expect(source).toContain("textarea.focus()");
    expect(source).toContain("textarea.select()");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(snapshotIndex).toBeGreaterThanOrEqual(0);
    expect(clipboardIndex).toBeGreaterThan(snapshotIndex);
    expect(successIndex).toBeGreaterThan(clipboardIndex);
    expect(fallbackIndex).toBeGreaterThan(successIndex);
    expect(source.match(/selectEntirePrompt\(\)/g)?.length).toBeGreaterThanOrEqual(4);
  });
});
