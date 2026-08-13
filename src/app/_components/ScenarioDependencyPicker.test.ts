import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const componentSource = readFileSync(
  path.resolve(process.cwd(), "src/app/_components/ScenarioDependencyPicker.tsx"),
  "utf8"
);
const pageSource = readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");

describe("ScenarioDependencyPicker component contract", () => {
  it("uses the shared model and a portal so the table cannot clip the picker", () => {
    expect(componentSource).toContain("buildScenarioDependencyPickerModel");
    expect(componentSource).toContain("createPortal(");
    expect(componentSource).toContain("document.body");
  });

  it("keeps search, disclosure, focus restoration, and visible context accessibility seams", () => {
    expect(componentSource).toContain('aria-label="Выбор предшествующей задачи"');
    expect(componentSource).toContain('placeholder="Найти задачу, эпик или курс…"');
    expect(componentSource).toContain('aria-label="Другие курсы"');
    expect(componentSource).toContain('event.key !== "Escape"');
    expect(componentSource).toContain("triggerRef.current?.focus()");
    expect(componentSource).toContain("selected?.fullLabel");
    expect(componentSource).toContain('setOtherCoursesOpen(false)');
    expect(componentSource).not.toContain("setOtherCoursesOpen(selected?.isExternal");
    expect(componentSource).toContain("hasSearchQuery || otherCoursesOpen");
  });

  it("keeps one picker open, follows the visual viewport, and supports full keyboard traversal", () => {
    expect(componentSource).toContain("PICKER_OPEN_EVENT");
    expect(componentSource).toContain("window.visualViewport");
    expect(componentSource).toContain('event.key === "ArrowDown"');
    expect(componentSource).toContain('event.key === "Home"');
    expect(componentSource).toContain('event.key !== "Tab"');
    expect(componentSource).toContain('transform: popupPosition.translateAbove ? "translateY(-100%)"');
  });

  it("is the single shared picker seam used by both scenario table branches", () => {
    expect(pageSource.match(/<ScenarioDependencyPicker/g)).toHaveLength(2);
    expect(pageSource).not.toContain("scenarioLines\n                                  .filter(other => other.id !== line.id)");
    expect(pageSource.match(/const dependencyLag = dependency\?\.lag \?\? 0;/g)).toHaveLength(2);
    expect(pageSource).not.toContain("Scenario lag is not editable and must always be 0.");
  });
});
