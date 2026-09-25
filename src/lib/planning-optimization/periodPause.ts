type PauseStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const key = (projectId: string, runId: string) => `ganttbb:period-pause:${encodeURIComponent(projectId)}:${encodeURIComponent(runId)}`;

export const readPeriodPause = (storage: PauseStorage, projectId: string, runId: string): boolean =>
  storage.getItem(key(projectId, runId)) === "paused";

export const writePeriodPause = (storage: PauseStorage, projectId: string, runId: string, paused: boolean): void => {
  if (paused) storage.setItem(key(projectId, runId), "paused");
  else storage.removeItem(key(projectId, runId));
};
