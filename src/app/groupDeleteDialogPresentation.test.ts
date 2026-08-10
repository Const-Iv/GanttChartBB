import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readPageSource = () =>
  readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");

const sliceBetween = (source: string, startMarker: string, endMarker: string) => {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};

describe("group deletion dialog presentation contract", () => {
  it("uses the shared Gantt modal layer and preserves every destructive-flow choice", () => {
    const dialog = sliceBetween(
      readPageSource(),
      "{groupDeletePrompt && (() => {",
      "{/* Popup блокировки переноса */}"
    );

    expect(dialog).toContain("zIndex: GANTT_LAYER_MODAL");
    expect(dialog).not.toContain("z-50");
    expect(dialog).toContain("Удалить группу и задачи");
    expect(dialog).toContain("Вынести из группы (создать новую)");
    expect(dialog).toContain("Переместить в другую группу");
  });
});

