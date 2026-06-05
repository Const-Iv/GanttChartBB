import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const pageSource = () => readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");

describe("Gantt task name readability contracts", () => {
  it("renders a full-name popover for clipped Gantt labels", () => {
    const source = pageSource();

    expect(source).toContain('"data-gantt-full-name-trigger": "true"');
    expect(source).toContain('data-testid="gantt-full-name-popover"');
    expect(source).toContain("openGanttFullNamePopover");
  });

  it("lets users resize the sticky task-name column and persists the width in view state", () => {
    const source = pageSource();

    expect(source).toContain('data-testid="gantt-name-width-resize-handle"');
    expect(source).toContain('updateWorkspaceViewField("ganttTaskNameWidth"');
    expect(source).toContain("ganttTaskNameWidthPx");
  });
});
