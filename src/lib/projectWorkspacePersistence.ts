export type ProjectWorkspacePersistenceInput = {
  isStateReady: boolean;
  isProjectArchived: boolean;
  canPersistWorkspace: boolean;
};

export const canPersistProjectWorkspace = ({
  isStateReady,
  isProjectArchived,
  canPersistWorkspace,
}: ProjectWorkspacePersistenceInput) =>
  isStateReady && canPersistWorkspace && !isProjectArchived;
