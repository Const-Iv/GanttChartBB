export type ProjectWorkspaceLoadKeyInput = {
  projectId: string;
  isNewProject: boolean;
  newProjectName: string;
};

const normalizeLoadKeyPart = (value: string) => value.trim();

export const buildProjectWorkspaceLoadKey = ({
  projectId,
  isNewProject,
  newProjectName,
}: ProjectWorkspaceLoadKeyInput) =>
  JSON.stringify({
    projectId: normalizeLoadKeyPart(projectId) || "default",
    mode: isNewProject ? "new" : "existing",
    newProjectName: normalizeLoadKeyPart(newProjectName),
  });
