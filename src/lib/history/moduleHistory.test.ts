import { describe, expect, it } from "vitest";

import type { Group, ProjectSnapshot } from "@/lib/types";
import {
  applyHistoryEntryWithConflictSkip,
  buildSectionChanges,
  createEmptyModuleHistoryByScope,
  isEditableUndoTarget,
  resolveHistoryDirectionFromHotkey,
  resolveHistoryHotkeyPlatform,
  resolveHistoryScopeByTab,
  type ModuleHistoryEntry,
} from "@/lib/history/moduleHistory";

const createGroup = (id: string, name: string): Group => ({
  id,
  name,
  color: "#000000",
  isCollapsed: false,
  order: 0,
});

const createSnapshot = (overrides: Partial<ProjectSnapshot> = {}): ProjectSnapshot => ({
  tasksData: [],
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  importHistory: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-02-23T00:00:00.000Z"),
  projectName: "Project",
  ...overrides,
});

const createEntry = (
  scope: ModuleHistoryEntry["scope"],
  beforeSnapshot: ProjectSnapshot,
  afterSnapshot: ProjectSnapshot
): ModuleHistoryEntry => ({
  scope,
  changes: buildSectionChanges(beforeSnapshot, afterSnapshot),
  createdAt: 1,
});

describe("history/moduleHistory", () => {
  it("detects hotkey platform by navigator.platform value", () => {
    expect(resolveHistoryHotkeyPlatform("MacIntel")).toBe("mac");
    expect(resolveHistoryHotkeyPlatform("Win32")).toBe("windows");
    expect(resolveHistoryHotkeyPlatform("Linux x86_64")).toBe("other");
    expect(resolveHistoryHotkeyPlatform(undefined)).toBe("other");
  });

  it("resolves undo/redo shortcuts per platform", () => {
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: false, metaKey: true, shiftKey: false, altKey: false },
        "mac"
      )
    ).toBe("undo");
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: false, metaKey: true, shiftKey: true, altKey: false },
        "mac"
      )
    ).toBe("redo");
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false },
        "mac"
      )
    ).toBeNull();
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: true, metaKey: false, shiftKey: true, altKey: false },
        "mac"
      )
    ).toBeNull();
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false },
        "windows"
      )
    ).toBe("undo");
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyY", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false },
        "windows"
      )
    ).toBe("redo");
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: true, metaKey: false, shiftKey: true, altKey: false },
        "windows"
      )
    ).toBe("redo");
    expect(
      resolveHistoryDirectionFromHotkey(
        { code: "KeyZ", ctrlKey: true, metaKey: false, shiftKey: false, altKey: true },
        "windows"
      )
    ).toBeNull();
  });

  it("maps tabs to module scopes", () => {
    expect(resolveHistoryScopeByTab("gantt")).toBe("gantt");
    expect(resolveHistoryScopeByTab("timeline")).toBe("gantt");
    expect(resolveHistoryScopeByTab("tasks")).toBe("tasks");
    expect(resolveHistoryScopeByTab("dict")).toBe("catalog");
    expect(resolveHistoryScopeByTab("team")).toBe("catalog");
    expect(resolveHistoryScopeByTab("services")).toBe("catalog");
    expect(resolveHistoryScopeByTab("budget")).toBe("budget");
    expect(resolveHistoryScopeByTab("analytics")).toBe("analytics");
    expect(resolveHistoryScopeByTab("scenarios")).toBe("scenarios");
  });

  it("detects changed snapshot sections only", () => {
    const beforeSnapshot = createSnapshot({
      groups: [createGroup("group-1", "Group 1")],
      projectName: "Before",
    });
    const afterSnapshot = createSnapshot({
      groups: [createGroup("group-2", "Group 2")],
      projectName: "After",
    });

    const changes = buildSectionChanges(beforeSnapshot, afterSnapshot);
    const keys = changes.map(change => change.key).sort();

    expect(keys).toEqual(["groups", "projectName"]);
  });

  it("applies undo/redo section-wise and skips conflicts safely", () => {
    const beforeSnapshot = createSnapshot({
      groups: [createGroup("group-before", "Group Before")],
      projectName: "Before",
    });
    const afterSnapshot = createSnapshot({
      groups: [createGroup("group-after", "Group After")],
      projectName: "After",
    });
    const entry = createEntry("gantt", beforeSnapshot, afterSnapshot);

    const undoConflictCurrent = createSnapshot({
      groups: [createGroup("group-conflict", "Group Conflict")],
      projectName: "After",
    });

    const undoResult = applyHistoryEntryWithConflictSkip(undoConflictCurrent, entry, "undo");

    expect(undoResult.nextSnapshot.projectName).toBe("Before");
    expect(undoResult.nextSnapshot.groups[0]?.id).toBe("group-conflict");
    expect(undoResult.appliedChanges.map(change => change.key)).toEqual(["projectName"]);
    expect(undoResult.skippedChanges.map(change => change.key)).toEqual(["groups"]);

    const redoCurrent = createSnapshot({
      groups: [createGroup("group-before", "Group Before")],
      projectName: "Before",
    });

    const redoResult = applyHistoryEntryWithConflictSkip(redoCurrent, entry, "redo");

    expect(redoResult.nextSnapshot.projectName).toBe("After");
    expect(redoResult.nextSnapshot.groups[0]?.id).toBe("group-after");
    expect(redoResult.appliedChanges.map(change => change.key).sort()).toEqual([
      "groups",
      "projectName",
    ]);
    expect(redoResult.skippedChanges).toHaveLength(0);
  });

  it("keeps history stacks isolated per scope", () => {
    const historyByScope = createEmptyModuleHistoryByScope();
    const beforeSnapshot = createSnapshot({ projectName: "Before" });
    const afterSnapshot = createSnapshot({ projectName: "After" });

    historyByScope.gantt.past.push(createEntry("gantt", beforeSnapshot, afterSnapshot));
    historyByScope.catalog.past.push(createEntry("catalog", beforeSnapshot, afterSnapshot));

    const ganttEntry = historyByScope.gantt.past.pop();

    expect(ganttEntry?.scope).toBe("gantt");
    expect(historyByScope.gantt.past).toHaveLength(0);
    expect(historyByScope.catalog.past).toHaveLength(1);
  });

  it("detects editable elements for keyboard shortcut guard", () => {
    expect(isEditableUndoTarget({ tagName: "input" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableUndoTarget(null, { isContentEditable: true } as unknown as Element)
    ).toBe(true);
    expect(isEditableUndoTarget({ tagName: "div" } as unknown as EventTarget)).toBe(false);
  });
});
