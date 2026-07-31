import type { ProjectSnapshot } from "@/lib/types";

export type HistoryScope =
  | "gantt"
  | "tasks"
  | "catalog"
  | "budget"
  | "planning"
  | "analytics"
  | "scenarios";

export type HistoryDirection = "undo" | "redo";
export type HistoryHotkeyPlatform = "mac" | "windows" | "other";

export type HistoryHotkeyEvent = {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

export type HistoryTab =
  | "gantt"
  | "timeline"
  | "tasks"
  | "team"
  | "services"
  | "dict"
  | "budget"
  | "planning"
  | "analytics"
  | "scenarios";

export const MAX_HISTORY_ENTRIES_PER_SCOPE = 100;

export const HISTORY_SCOPES = [
  "gantt",
  "tasks",
  "catalog",
  "budget",
  "planning",
  "analytics",
  "scenarios",
] as const satisfies readonly HistoryScope[];

export const PROJECT_SNAPSHOT_SECTION_KEYS = [
  "tasksData",
  "groups",
  "roles",
  "taskTypes",
  "workNorms",
  "epicTemplates",
  "resources",
  "resourceRates",
  "resourceLoads",
  "resourcePayments",
  "importHistory",
  "serviceExpenses",
  "assignments",
  "resourceCalendars",
  "reportingPeriods",
  "projectStartDate",
  "projectName",
] as const satisfies readonly (keyof ProjectSnapshot)[];

export type ProjectSnapshotSectionKey = (typeof PROJECT_SNAPSHOT_SECTION_KEYS)[number];

type ProjectSnapshotSectionValue<K extends ProjectSnapshotSectionKey> = ProjectSnapshot[K];

export type SectionChange<K extends ProjectSnapshotSectionKey = ProjectSnapshotSectionKey> = {
  key: K;
  before: ProjectSnapshotSectionValue<K>;
  after: ProjectSnapshotSectionValue<K>;
  beforeSerialized: string;
  afterSerialized: string;
};

export type ModuleHistoryEntry = {
  scope: HistoryScope;
  changes: SectionChange[];
  createdAt: number;
};

export type ModuleHistoryState = {
  past: ModuleHistoryEntry[];
  future: ModuleHistoryEntry[];
};

export type ApplyHistoryEntryResult = {
  nextSnapshot: ProjectSnapshot;
  appliedChanges: SectionChange[];
  skippedChanges: SectionChange[];
};

const createEmptyScopeHistory = (): ModuleHistoryState => ({
  past: [],
  future: [],
});

export const createEmptyModuleHistoryByScope = (): Record<HistoryScope, ModuleHistoryState> => ({
  gantt: createEmptyScopeHistory(),
  tasks: createEmptyScopeHistory(),
  catalog: createEmptyScopeHistory(),
  budget: createEmptyScopeHistory(),
  planning: createEmptyScopeHistory(),
  analytics: createEmptyScopeHistory(),
  scenarios: createEmptyScopeHistory(),
});

export const resolveHistoryScopeByTab = (tab: HistoryTab): HistoryScope => {
  switch (tab) {
    case "dict":
    case "team":
    case "services":
      return "catalog";
    case "timeline":
      return "gantt";
    case "gantt":
    case "tasks":
    case "budget":
    case "planning":
    case "analytics":
    case "scenarios":
      return tab;
  }
};

export const buildSectionChanges = (
  beforeSnapshot: ProjectSnapshot,
  afterSnapshot: ProjectSnapshot
): SectionChange[] => {
  const changes: SectionChange[] = [];

  PROJECT_SNAPSHOT_SECTION_KEYS.forEach(key => {
    const beforeSection = beforeSnapshot[key];
    const afterSection = afterSnapshot[key];
    const beforeSerialized = JSON.stringify(beforeSection);
    const afterSerialized = JSON.stringify(afterSection);

    if (beforeSerialized === afterSerialized) return;

    changes.push({
      key,
      before: beforeSection,
      after: afterSection,
      beforeSerialized,
      afterSerialized,
    } as SectionChange);
  });

  return changes;
};

const assignSnapshotSection = <K extends ProjectSnapshotSectionKey>(
  snapshot: ProjectSnapshot,
  key: K,
  value: ProjectSnapshotSectionValue<K>
) => {
  snapshot[key] = value;
};

export const applyHistoryEntryWithConflictSkip = (
  currentSnapshot: ProjectSnapshot,
  entry: ModuleHistoryEntry,
  direction: HistoryDirection
): ApplyHistoryEntryResult => {
  const nextSnapshot: ProjectSnapshot = { ...currentSnapshot };
  const appliedChanges: SectionChange[] = [];
  const skippedChanges: SectionChange[] = [];

  entry.changes.forEach(change => {
    const expectedSerialized = direction === "undo" ? change.afterSerialized : change.beforeSerialized;
    const currentSerialized = JSON.stringify(currentSnapshot[change.key]);

    if (currentSerialized !== expectedSerialized) {
      skippedChanges.push(change);
      return;
    }

    if (direction === "undo") {
      assignSnapshotSection(nextSnapshot, change.key, change.before);
    } else {
      assignSnapshotSection(nextSnapshot, change.key, change.after);
    }

    appliedChanges.push(change);
  });

  return {
    nextSnapshot,
    appliedChanges,
    skippedChanges,
  };
};

const isEditableElementLike = (value: unknown): boolean => {
  if (!value || typeof value !== "object") return false;

  const candidate = value as { tagName?: unknown; isContentEditable?: unknown };
  const tagName = typeof candidate.tagName === "string" ? candidate.tagName.toUpperCase() : "";

  if (tagName === "INPUT" || tagName === "TEXTAREA") {
    return true;
  }

  return candidate.isContentEditable === true;
};

export const isEditableUndoTarget = (
  target: EventTarget | null,
  activeElement: Element | null = null
): boolean => {
  return isEditableElementLike(target) || isEditableElementLike(activeElement);
};

export const resolveHistoryHotkeyPlatform = (
  platform: string | null | undefined
): HistoryHotkeyPlatform => {
  const normalized = (platform ?? "").toLowerCase();
  if (normalized.includes("mac")) return "mac";
  if (normalized.includes("win")) return "windows";
  return "other";
};

export const resolveHistoryDirectionFromHotkey = (
  event: HistoryHotkeyEvent,
  platform: HistoryHotkeyPlatform
): HistoryDirection | null => {
  const isUndoKey = event.code === "KeyZ";
  const isRedoKey = event.code === "KeyY";

  if (platform === "mac") {
    const hasMacModifierOnly = event.metaKey && !event.ctrlKey && !event.altKey;
    if (!hasMacModifierOnly || !isUndoKey) return null;
    return event.shiftKey ? "redo" : "undo";
  }

  if (platform === "windows") {
    const hasCtrlModifierOnly = event.ctrlKey && !event.metaKey && !event.altKey;
    if (!hasCtrlModifierOnly) return null;
    if (isRedoKey && !event.shiftKey) return "redo";
    if (!isUndoKey) return null;
    return event.shiftKey ? "redo" : "undo";
  }

  const hasUndoModifier = (event.ctrlKey || event.metaKey) && !event.altKey;
  if (!hasUndoModifier) return null;
  if (isRedoKey && event.ctrlKey && !event.metaKey && !event.shiftKey) return "redo";
  if (!isUndoKey) return null;
  return event.shiftKey ? "redo" : "undo";
};
