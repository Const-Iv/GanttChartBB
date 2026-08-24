const WRITER_STORAGE_PREFIX = "gantt-bb:planning-optimization-writer";

const createWriterId = (scope: string): string => {
  const suffix = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${scope}-${suffix}`;
};

export const getPlanningOptimizationWriterId = (scope: string): string => {
  const storageKey = `${WRITER_STORAGE_PREFIX}:${scope}`;
  if (typeof sessionStorage === "undefined") return createWriterId(scope);

  const stored = sessionStorage.getItem(storageKey)?.trim();
  if (stored) return stored;

  const writerId = createWriterId(scope);
  sessionStorage.setItem(storageKey, writerId);
  return writerId;
};
