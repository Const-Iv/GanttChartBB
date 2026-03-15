import { describe, expect, it } from "vitest";

import { buildProjectWorkspaceLoadKey } from "@/lib/projectWorkspaceLoadKey";

describe("buildProjectWorkspaceLoadKey", () => {
  it("returns the same key for the same route target", () => {
    const first = buildProjectWorkspaceLoadKey({
      projectId: " project-1 ",
      isNewProject: false,
      newProjectName: " Demo ",
    });
    const second = buildProjectWorkspaceLoadKey({
      projectId: "project-1",
      isNewProject: false,
      newProjectName: "Demo",
    });

    expect(second).toBe(first);
  });

  it("changes when project identity changes", () => {
    const first = buildProjectWorkspaceLoadKey({
      projectId: "project-1",
      isNewProject: false,
      newProjectName: "",
    });
    const second = buildProjectWorkspaceLoadKey({
      projectId: "project-2",
      isNewProject: false,
      newProjectName: "",
    });

    expect(second).not.toBe(first);
  });

  it("changes when new-project fallback target changes", () => {
    const existing = buildProjectWorkspaceLoadKey({
      projectId: "project-1",
      isNewProject: false,
      newProjectName: "",
    });
    const freshDraft = buildProjectWorkspaceLoadKey({
      projectId: "project-1",
      isNewProject: true,
      newProjectName: "Новый проект",
    });

    expect(freshDraft).not.toBe(existing);
  });
});
