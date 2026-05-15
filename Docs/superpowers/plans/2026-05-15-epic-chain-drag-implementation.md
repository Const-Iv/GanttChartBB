# Epic Chain Drag Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow dragging a whole epic in the Gantt chart and reusing the existing chain-move confirmation for external downstream dependencies.

**Architecture:** Add a focused domain helper for epic leaf collection, downstream-chain collection, and date shifting. Reuse the current `chainMovePrompt` UI and existing task timing helpers instead of adding a separate modal or backend contract.

**Tech Stack:** Next.js/React, TypeScript, Vitest, existing Gantt helpers in `src/lib/gantt/*`.

---

## Files

- Create: `src/lib/gantt/epicChainMove.ts`
- Create: `src/lib/gantt/epicChainMove.test.ts`
- Modify: `src/app/page.tsx`
- Modify: `.gitignore`
- Modify: `Docs/superpowers/plans/2026-05-15-epic-chain-drag-implementation.md`

## Definition of Done

- Epic parent bars can be dragged in move mode.
- Existing chain popup is reused for epic moves with epic-specific button labels.
- "Only this epic" shifts only leaf descendants of the moved epic.
- "Whole chain" shifts leaf descendants plus every recursive downstream successor outside the epic.
- Targeted Vitest tests pass.
- Full `npm run qa:agent` passes before final status.
- Browser oracle passes on a live preview with no console/runtime errors.

## Task 1: RED tests for epic chain move helper

**Files:**
- Create: `src/lib/gantt/epicChainMove.test.ts`

- [x] **Step 1: Write failing tests**

Add tests that assert:

```ts
import { describe, expect, it } from "vitest";

import {
  collectDownstreamSuccessorIds,
  collectEpicLeafTaskIds,
  shiftTasksByCalendarDays,
} from "@/lib/gantt/epicChainMove";
import { formatDateKey } from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (overrides: Partial<Task> & Pick<Task, "id" | "name">): Task => ({
  id: overrides.id,
  name: overrides.name,
  startDate: date("2026-05-04"),
  duration: 2,
  dependencies: [],
  status: "todo",
  groupId: "group-a",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  breakDates: [],
  manualWorkingDates: [],
  ...overrides,
});

describe("gantt/epicChainMove", () => {
  it("collects only leaf descendants for an epic", () => {
    const tasks = [
      createTask({ id: "epic-a", name: "Epic A", isParent: true }),
      createTask({ id: "task-a1", name: "Task A1", parentId: "epic-a", level: 1 }),
      createTask({ id: "mid-a", name: "Nested A", parentId: "epic-a", isParent: true, level: 1 }),
      createTask({ id: "task-a2", name: "Task A2", parentId: "mid-a", level: 2 }),
      createTask({ id: "task-x", name: "Task X" }),
    ];

    expect([...collectEpicLeafTaskIds(tasks, "epic-a")].sort()).toEqual(["task-a1", "task-a2"]);
  });

  it("collects recursive downstream successors outside the moved epic", () => {
    const tasks = [
      createTask({ id: "epic-a", name: "Epic A", isParent: true }),
      createTask({ id: "task-a1", name: "Task A1", parentId: "epic-a", level: 1 }),
      createTask({
        id: "task-b1",
        name: "Task B1",
        parentId: "epic-b",
        level: 1,
        dependencies: [{ predecessorId: "task-a1", type: "FS", lag: 0 }],
      }),
      createTask({
        id: "task-c1",
        name: "Task C1",
        parentId: "epic-c",
        level: 1,
        dependencies: [{ predecessorId: "task-b1", type: "FS", lag: 0 }],
      }),
      createTask({
        id: "task-a2",
        name: "Task A2",
        parentId: "epic-a",
        level: 1,
        dependencies: [{ predecessorId: "task-c1", type: "FS", lag: 0 }],
      }),
    ];

    const epicLeafIds = collectEpicLeafTaskIds(tasks, "epic-a");
    expect([...collectDownstreamSuccessorIds(tasks, epicLeafIds, epicLeafIds)].sort()).toEqual([
      "task-b1",
      "task-c1",
    ]);
  });

  it("shifts task dates, constraints, breaks, manual days, and segments by calendar delta", () => {
    const [shifted] = shiftTasksByCalendarDays(
      [
        createTask({
          id: "task-a1",
          name: "Task A1",
          startDate: date("2026-05-04"),
          constraintType: "MSO",
          constraintDate: date("2026-05-04"),
          breakDates: ["2026-05-05"],
          manualWorkingDates: ["2026-05-09"],
          segments: [
            {
              id: "segment-a",
              startDate: date("2026-05-04"),
              duration: 2,
              status: "todo",
            },
          ],
        }),
      ],
      new Set(["task-a1"]),
      3
    );

    expect(formatDateKey(shifted.startDate)).toBe("2026-05-07");
    expect(formatDateKey(shifted.constraintDate ?? new Date())).toBe("2026-05-07");
    expect(shifted.breakDates).toEqual(["2026-05-08"]);
    expect(shifted.manualWorkingDates).toEqual(["2026-05-12"]);
    expect(formatDateKey(shifted.segments?.[0]?.startDate ?? new Date())).toBe("2026-05-07");
  });
});
```

- [x] **Step 2: Run test to verify RED**

Run: `npm run task:test -- --run src/lib/gantt/epicChainMove.test.ts --pool=threads --poolOptions.threads.singleThread`

Expected: FAIL because `src/lib/gantt/epicChainMove.ts` does not exist.

## Task 2: GREEN helper implementation

**Files:**
- Create: `src/lib/gantt/epicChainMove.ts`

- [x] **Step 1: Implement minimal helper**

Create exports:

```ts
import { buildTaskScheduleFromSegments, normalizeTaskSegments, shiftSegmentsByDays } from "@/lib/gantt/segments";
import { addCalendarDays, formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";

const createSegmentId = (taskId: string, index: number) => `segment-${taskId}-${index + 1}`;

const shiftDateKeys = (items: string[] | undefined, deltaDays: number) =>
  items?.map((key) => formatDateKey(addCalendarDays(parseDateKey(key), deltaDays))).sort();

export const collectEpicLeafTaskIds = (tasks: Task[], epicId: string): Set<string> => {
  const childrenByParentId = new Map<string, Task[]>();
  tasks.forEach((task) => {
    if (!task.parentId) return;
    const children = childrenByParentId.get(task.parentId) ?? [];
    children.push(task);
    childrenByParentId.set(task.parentId, children);
  });

  const leafIds = new Set<string>();
  const visited = new Set<string>();
  const stack = [...(childrenByParentId.get(epicId) ?? [])];

  while (stack.length > 0) {
    const task = stack.pop();
    if (!task || visited.has(task.id)) continue;
    visited.add(task.id);

    const children = childrenByParentId.get(task.id) ?? [];
    if (children.length > 0) {
      stack.push(...children);
      continue;
    }

    if (!task.isParent) {
      leafIds.add(task.id);
    }
  }

  return leafIds;
};

export const collectDownstreamSuccessorIds = (
  tasks: Task[],
  sourceTaskIds: Set<string>,
  excludedTaskIds: Set<string> = new Set()
): Set<string> => {
  const successorsByPredecessorId = new Map<string, string[]>();
  tasks.forEach((task) => {
    task.dependencies.forEach((dependency) => {
      const successors = successorsByPredecessorId.get(dependency.predecessorId) ?? [];
      successors.push(task.id);
      successorsByPredecessorId.set(dependency.predecessorId, successors);
    });
  });

  const result = new Set<string>();
  const visited = new Set<string>();
  const stack = [...sourceTaskIds];

  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);

    const successors = successorsByPredecessorId.get(currentId) ?? [];
    successors.forEach((successorId) => {
      if (!excludedTaskIds.has(successorId)) {
        result.add(successorId);
      }
      if (!visited.has(successorId)) {
        stack.push(successorId);
      }
    });
  }

  sourceTaskIds.forEach((taskId) => result.delete(taskId));
  excludedTaskIds.forEach((taskId) => result.delete(taskId));
  return result;
};

export const shiftTasksByCalendarDays = (tasks: Task[], taskIds: Set<string>, deltaDays: number): Task[] => {
  if (deltaDays === 0 || taskIds.size === 0) return tasks;

  return tasks.map((task) => {
    if (!taskIds.has(task.id) || task.isParent) return task;

    const nextConstraintDate = task.constraintDate
      ? addCalendarDays(new Date(task.constraintDate), deltaDays)
      : task.constraintDate;

    if (task.segments && task.segments.length > 0) {
      const normalizedSegments = normalizeTaskSegments(task.id, task.segments, createSegmentId);
      const shiftedSegments = shiftSegmentsByDays(normalizedSegments, deltaDays);
      const schedule = buildTaskScheduleFromSegments(shiftedSegments, shiftDateKeys(task.manualWorkingDates, deltaDays));

      return {
        ...task,
        startDate: schedule.startDate,
        duration: schedule.duration,
        breakDates: schedule.breakDates,
        manualWorkingDates: schedule.manualWorkingDates,
        segments: schedule.segments,
        constraintDate: nextConstraintDate,
      };
    }

    return {
      ...task,
      startDate: addCalendarDays(task.startDate, deltaDays),
      breakDates: shiftDateKeys(task.breakDates, deltaDays),
      manualWorkingDates: shiftDateKeys(task.manualWorkingDates, deltaDays),
      constraintDate: nextConstraintDate,
    };
  });
};
```

- [x] **Step 2: Run helper test**

Run: `npm run task:test -- --run src/lib/gantt/epicChainMove.test.ts --pool=threads --poolOptions.threads.singleThread`

Expected: PASS.

## Task 3: Wire epic drag into existing Gantt flow

**Files:**
- Modify: `src/app/page.tsx`

- [x] **Step 1: Import helper exports**

Import `collectEpicLeafTaskIds`, `collectDownstreamSuccessorIds`, and `shiftTasksByCalendarDays`.

- [x] **Step 2: Extend `chainMovePrompt` state**

Add `scope: "task" | "epic"` plus optional `epicLeafTaskIds: string[]` and `successorTaskIds: string[]`.

- [x] **Step 3: Allow parent epic move mode**

Change `startTaskInteraction` so parent tasks are allowed only for `mode === "move"`.

- [x] **Step 4: Add apply epic move flow**

Add a callback that:

- computes `epicLeafTaskIds`;
- computes external downstream successors;
- opens `chainMovePrompt` when downstream successors exist;
- applies only epic leaf IDs when no external successors exist;
- uses `shiftTasksByCalendarDays` for the actual task updates.

- [x] **Step 5: Update `confirmChainMove`**

For `scope === "epic"`:

- always shift `epicLeafTaskIds`;
- if `applyChain === true`, shift downstream successors too;
- if `applyChain === false`, pin downstream successors to their own current starts without rewriting their existing load shape, so the moved epic can create visible Gantt violations without silently moving the chain.

For `scope === "task"`, preserve current behavior.

- [x] **Step 6: Update popup copy**

Use epic-specific labels when `scope === "epic"`.

## Task 4: Targeted verification

- [x] **Step 1: Run helper tests**

Run: `npm run task:test -- --run src/lib/gantt/epicChainMove.test.ts --pool=threads --poolOptions.threads.singleThread`

Expected: PASS.

- [x] **Step 2: Run related chain tests**

Run: `npm run task:test -- --run src/lib/gantt/taskChainMove.test.ts src/lib/gantt/taskTimingChangeFlow.test.ts --pool=threads --poolOptions.threads.singleThread`

Expected: PASS.

- [x] **Step 3: Run typecheck**

Run: `npm run typecheck`

Expected: PASS.

## Task 5: Browser oracle and final gate

- [x] **Step 1: Start task-scoped preview**

Run the project task preview command available in this repo.

Expected: frontend URL and backend health URL are reported.

- [x] **Step 2: Browser smoke**

Open the frontend URL and verify:

- Gantt page loads;
- epic bar can be dragged;
- popup shows epic-specific options;
- "only epic" leaves downstream work in place and violation is visible;
- "whole chain" shifts downstream work;
- console has no runtime errors.

- [x] **Step 3: Full deterministic QA**

Run: `npm run task:qa:agent`

Expected: PASS.

## Execution Results

- RED helper test: `npm run task:test -- --run src/lib/gantt/epicChainMove.test.ts --pool=threads --poolOptions.threads.singleThread` failed before helper existed, then failed once on missing `pinStart` behavior.
- Regression RED test: `npm run task:test -- --run src/lib/gantt/taskChainMove.test.ts --pool=threads --poolOptions.threads.singleThread` failed on missing `pinTasksToOwnStartDates`, covering the reported load-map shift after choosing "only this epic".
- GREEN helper test: same command passed with 6 tests after adding parent-epic downstream expansion, segment progress/status preservation, and pinned epic starts.
- Related tests: `npm run task:test -- --run src/lib/gantt/taskChainMove.test.ts src/lib/gantt/taskTimingChangeFlow.test.ts src/lib/gantt/epicChainMove.test.ts --pool=threads --poolOptions.threads.singleThread` passed with 16 tests after preserving downstream segments, breaks, manual days, assignments, dependencies, start date, and duration for "only this epic".
- Typecheck: `npm run typecheck` passed.
- Smoke: first `npm run task:qa:agent` exposed a regression where clicking an epic bar opened the task drawer; fixed by keeping drawer-open click behavior leaf-only. A direct retry of `npm run qa:smoke:pr` first hit a temporary occupied QA port, then passed with 12 passed / 5 skipped.
- Full gate: final `npm run qa:agent` passed after the last code change: lint had 0 errors / 179 warnings, typecheck passed, 597 tests passed / 2 skipped, build passed.
- Isolated UI smoke: final `npm run qa:smoke:pr` passed with 12 passed / 5 skipped.
- Browser oracle on live preview: passed. Scenario 1 moved only the epic leaf tasks, kept downstream successors on their visible current dates, and showed `Критические нарушения` on Gantt. Scenario 2 moved the whole recursive downstream leaf chain by the same delta and showed no successor violation. Scenario 3 verified `эпик → эпик → эпик`: downstream parent epics were expanded to leaf tasks and moved by the same delta. No browser console/page errors were observed.
- Regression browser oracle on live preview: passed on temporary project `codex-qa-epic-load-*`. After dragging `Research wave` and choosing "Переместить только этот эпик", source leaf tasks moved, downstream tasks kept their load-shape fields unchanged, one dependency violation remained visible, and no browser console/page errors were observed.
- Cleanup: browser-oracle QA projects were deleted through the backend API.
- Codex applicability check: no process/governance rules were added or changed; no `.cursorrules`-only mandatory rule was introduced; product/code/docs changes remain in this task worktree.
- TRIZ: task QA auto-triggered `cross_module_conflict` + `historical_recurrence`; applied TRIZ entry recorded in `Docs/triz-usage-log.md`.
