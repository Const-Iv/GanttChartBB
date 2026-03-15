type AutoRefreshWindowTarget = Pick<Window, "addEventListener" | "removeEventListener">;
type AutoRefreshDocumentTarget = Pick<
  Document,
  "addEventListener" | "removeEventListener" | "visibilityState"
>;

export type ProjectListAutoRefreshDeps = {
  windowTarget: AutoRefreshWindowTarget;
  documentTarget: AutoRefreshDocumentTarget;
  onRefreshRequested: () => void;
};

const isVisible = (documentTarget: AutoRefreshDocumentTarget) => documentTarget.visibilityState === "visible";

export const bindProjectListAutoRefresh = ({
  windowTarget,
  documentTarget,
  onRefreshRequested,
}: ProjectListAutoRefreshDeps) => {
  const refreshIfVisible = () => {
    if (!isVisible(documentTarget)) return;
    onRefreshRequested();
  };

  const handleVisibilityChange = () => {
    if (!isVisible(documentTarget)) return;
    onRefreshRequested();
  };

  windowTarget.addEventListener("focus", refreshIfVisible);
  windowTarget.addEventListener("pageshow", refreshIfVisible);
  documentTarget.addEventListener("visibilitychange", handleVisibilityChange);

  return () => {
    windowTarget.removeEventListener("focus", refreshIfVisible);
    windowTarget.removeEventListener("pageshow", refreshIfVisible);
    documentTarget.removeEventListener("visibilitychange", handleVisibilityChange);
  };
};
