import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (filePath: string) => readFileSync(path.resolve(process.cwd(), filePath), "utf8");

describe("Projects list UI contracts", () => {
  it("uses the compact depth scale and the two-layer keyboard focus treatment", () => {
    const css = readSource("src/app/globals.css");

    expect(css).toContain("--radius-control: 6px");
    expect(css).toContain("--radius-panel: 8px");
    expect(css).toContain("--radius-modal: 10px");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("outline: 1px solid var(--brand-black)");
    expect(css).toContain("box-shadow: 0 0 0 2px var(--brand-yellow)");
  });

  it("keeps project filters at 16px on mobile and 14px from the small breakpoint", () => {
    const source = readSource("src/app/_components/ProjectsList.tsx");

    expect(source.match(/text-base text-brand-black(?: placeholder:text-brand-black\/40)? sm:text-sm/g)).toHaveLength(3);
    expect(source).toContain('className="mt-2 w-full rounded border border-brand-gray px-3 py-2 text-base');
    expect(source).toContain("sm:text-sm");
  });

  it("uses links for navigation and guided actions for empty results", () => {
    const source = readSource("src/app/_components/ProjectsList.tsx");

    expect(source).toContain('href="/workload/"');
    expect(source).toContain("href={`/p/${encodeURIComponent(project.id)}/`}");
    expect(source).toContain("Проектов пока нет");
    expect(source).toContain("Создать проект");
    expect(source).toContain("Сбросить фильтры");
  });

  it("uses a native modal dialog with initial and restored focus", () => {
    const source = readSource("src/app/_components/ProjectsList.tsx");

    expect(source).toContain("<Dialog");
    expect(source).toContain("dialog.showModal()");
    expect(source).toContain("newProjectNameInputRef.current?.focus()");
    expect(source).toContain("newProjectTriggerRef.current?.focus()");
    expect(source).toContain("onCancel=");
    expect(source).toContain("onClose={handleNewDialogClose}");
  });

  it("uses the shared landmark shell and priority details on narrow screens", () => {
    const source = readSource("src/app/_components/ProjectsList.tsx");

    expect(source).toContain("<AppShell");
    expect(source).toContain('testId="projects-app-shell"');
    expect(source).toContain("<DataTableShell>");
    expect(source).toContain('data-testid={`project-details-${project.id}`}');
    expect(source).toContain("md:hidden");
    expect(source).toContain("md:table-cell");
  });

  it("reserves yellow for selection and uses black for contextual primary actions", () => {
    const source = readSource("src/app/_components/ProjectsList.tsx");

    expect(source).toContain('tone="primary"');
    expect(source).toContain("bg-brand-black");
    expect(source).not.toContain("bg-brand-yellow px-2.5");
  });
});
