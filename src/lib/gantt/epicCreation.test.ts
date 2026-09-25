import { describe, expect, it } from "vitest";

import {
  buildDuplicateEpicCreationDraft,
  buildTemplateEpicCreationDraft,
  deriveNextLessonNumber,
  materializeEpicCreation,
  replaceEpicCreationResource,
  replaceLeadingLessonNumber,
  updateEpicCreationLessonNumber,
  updateEpicCreationTaskResource,
} from "@/lib/gantt/epicCreation";
import type { EpicTemplate, Resource, Task, TaskAssignment } from "@/lib/types";

const task = (overrides: Partial<Task> = {}): Task => ({
  id: "task",
  name: "4.1.4 Монтаж 16:9, версия 2026",
  startDate: new Date("2026-07-01T00:00:00.000Z"),
  duration: 2,
  dependencies: [],
  status: "done",
  groupId: "group-a",
  parentId: "epic-source",
  isParent: false,
  isCollapsed: false,
  level: 1,
  order: 0,
  taskTypeId: "type-a",
  workUnits: 3,
  work: 6,
  assignedResources: ["inactive"],
  constraintType: "MSO",
  constraintDate: new Date("2026-07-01T00:00:00.000Z"),
  progress: 75,
  actualStart: new Date("2026-07-01T00:00:00.000Z"),
  actualFinish: new Date("2026-07-02T00:00:00.000Z"),
  breakDates: ["2026-07-03"],
  manualWorkingDates: ["2026-07-04"],
  segments: [{
    id: "segment-source",
    startDate: new Date("2026-07-01T00:00:00.000Z"),
    duration: 2,
    status: "done",
    loadHours: 6,
  }],
  plannedDailyHours: { "2026-07-01": 3 },
  ...overrides,
});

const resource = (id: string, isActive = true): Resource => ({
  id,
  firstName: id,
  lastName: "User",
  roleId: null,
  color: "#000000",
  maxUnits: 100,
  hourlyRate: 0,
  isActive,
});

const createIds = () => {
  let sequence = 0;
  return (kind: "epic" | "task" | "segment") => `${kind}-new-${sequence++}`;
};

describe("epic creation", () => {
  it.each([
    { minutes: 2, stored: 0.7, manual: false },
    { minutes: 35, stored: 0.6, manual: false },
    { minutes: 2, stored: 0.7, manual: true },
  ])("copies legacy estimates from the norm while preserving explicit manual plans: %j", ({ minutes, stored, manual }) => {
    const epic = task({ id: "epic-source", parentId: null, isParent: true, level: 0 });
    const child = task({ id: "child", workUnits: 1, work: stored,
      workPlan: manual ? { source: "manual" } : undefined });
    const original = structuredClone(child);
    const draft = buildDuplicateEpicCreationDraft({ sourceEpic: epic, tasks: [epic, child], assignments: [], lessonNumber: "4.1.5" });
    const norm = { id: "norm", taskTypeId: "type-a", unitCount: 1, unitName: "item", minutesPerUnit: minutes };
    const result = materializeEpicCreation({ draft, tasks: [epic, child], assignments: [], resources: [resource("inactive")],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"), createId: createIds(), workNorms: [norm] });
    const copied = result.createdTasks[1];
    expect(copied.work).toBe(manual ? stored : minutes / 60);
    expect(copied.workPlan).toEqual(manual ? { source: "manual" }
      : { source: "norm", norm: { id: norm.id, minutesPerUnit: minutes, unitCount: 1 } });
    if (!manual) {
      expect(copied.segments?.[0].loadHours).toBeCloseTo(minutes / 60, 8);
      expect(copied.plannedDailyHours?.["2026-07-01"]).toBeCloseTo(minutes / 60, 8);
    }
    expect(child).toEqual(original);
  });

  it("replaces only a canonical leading lesson token and preserves arbitrary later digits", () => {
    expect(replaceLeadingLessonNumber("4.1.4 Монтаж 16:9, версия 2026", "4.1.5"))
      .toBe("4.1.5 Монтаж 16:9, версия 2026");
    expect(replaceLeadingLessonNumber("Монтаж 16:9, версия 2026", "4.1.5"))
      .toBe("4.1.5 Монтаж 16:9, версия 2026");
  });

  it("derives the next canonical lesson number for duplicate mode", () => {
    expect(deriveNextLessonNumber("4.1.4 Монтаж 16:9, версия 2026")).toBe("4.1.5");
    expect(deriveNextLessonNumber("Урок 2026")).toBe("");
  });

  it("replaces the previous draft lesson prefix while typing and removes it when cleared", () => {
    const epic = task({
      id: "epic-source",
      name: "4.1.4 Урок 2026",
      parentId: null,
      isParent: true,
      level: 0,
    });
    const child = task({ id: "child", parentId: epic.id });
    let draft = buildDuplicateEpicCreationDraft({
      sourceEpic: epic,
      tasks: [epic, child],
      assignments: [],
      lessonNumber: "",
    });

    for (const partialLessonNumber of ["6", "6.", "6.2", "6.2.", "6.2.5"]) {
      draft = updateEpicCreationLessonNumber(draft, partialLessonNumber);
      expect(draft.epicName).toBe(`${partialLessonNumber} Урок 2026`);
      expect(draft.tasks[0]?.name).toBe(`${partialLessonNumber} Монтаж 16:9, версия 2026`);
    }

    draft = updateEpicCreationLessonNumber(draft, "");
    expect(draft.epicName).toBe("Урок 2026");
    expect(draft.tasks[0]?.name).toBe("Монтаж 16:9, версия 2026");
  });

  it("builds template defaults before creation and chains future tasks", () => {
    const template: EpicTemplate = {
      id: "template-a",
      name: "Урок",
      tasks: [
        { id: "a", title: "Сценарий", taskTypeId: "type-a" },
        { id: "b", title: "Монтаж", taskTypeId: null },
      ],
    };
    const draft = buildTemplateEpicCreationDraft({
      template,
      lessonNumber: "4.1.5",
      groupId: "group-a",
      afterTaskId: null,
      getDefaultResourceId: (typeId) => typeId ? "active" : null,
      getDefaultWorkUnits: (typeId) => typeId ? 5 : undefined,
    });
    const result = materializeEpicCreation({
      draft,
      tasks: [],
      assignments: [],
      resources: [resource("active")],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    });

    expect(draft.tasks.map((item) => [item.name, item.resourceId, item.workUnits])).toEqual([
      ["4.1.5 Сценарий", "active", 5],
      ["4.1.5 Монтаж", null, undefined],
    ]);
    expect(result.createdTasks[2]?.dependencies).toEqual([
      { predecessorId: result.createdTasks[1]?.id, type: "FS", lag: 0 },
    ]);
    expect(result.createdAssignments).toHaveLength(1);
  });

  it("duplicates the full hierarchy, remaps internal predecessors, keeps external ones and resets facts", () => {
    const epic = task({
      id: "epic-source",
      name: "4.1.4 Урок 2026",
      parentId: null,
      isParent: true,
      level: 0,
      order: 2,
      assignedResources: ["inactive"],
    });
    const parent = task({ id: "phase", name: "4.1.4 Этап 2", parentId: epic.id, isParent: true, level: 1 });
    const first = task({ id: "first", parentId: parent.id, level: 2, order: 0 });
    const second = task({
      id: "second",
      name: "4.1.4 Проверка",
      parentId: parent.id,
      level: 2,
      order: 1,
      dependencies: [
        { predecessorId: "first", type: "FS", lag: 0 },
        { predecessorId: "external", type: "SS", lag: 1 },
      ],
      assignedResources: ["active"],
    });
    const next = task({ id: "next", parentId: null, isParent: true, level: 0, order: 6 });
    const tasks = [epic, parent, first, second, next];
    const assignments: TaskAssignment[] = [
      { taskId: first.id, resourceId: "inactive", units: 70, actualHours: 4, actualDaily: { "2026-07-01": 4 } },
      { taskId: second.id, resourceId: "active", units: 80, actualHours: 2, actualProvenance: { day: [] } },
    ];
    const sourceSnapshot = structuredClone({ tasks, assignments });
    let draft = buildDuplicateEpicCreationDraft({ sourceEpic: epic, tasks, assignments, lessonNumber: "4.1.5" });
    draft = replaceEpicCreationResource(draft, "inactive", "replacement");
    draft = updateEpicCreationTaskResource(draft, "second", null);
    const result = materializeEpicCreation({
      draft,
      tasks,
      assignments,
      resources: [resource("inactive", false), resource("active"), resource("replacement")],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    });

    const clonedParent = result.createdTasks.find((item) => item.name === "4.1.5 Этап 2")!;
    const clonedFirst = result.createdTasks.find((item) => item.name.includes("Монтаж 16:9"))!;
    const clonedSecond = result.createdTasks.find((item) => item.name === "4.1.5 Проверка")!;
    expect(result.createdTasks[0]?.order).toBe(4);
    expect(clonedParent.assignedResources).toEqual([]);
    expect(clonedFirst.parentId).toBe(clonedParent.id);
    expect(clonedSecond.dependencies).toEqual([
      { predecessorId: clonedFirst.id, type: "FS", lag: 0 },
      { predecessorId: "external", type: "SS", lag: 1 },
    ]);
    expect(clonedFirst).toMatchObject({
      status: "todo",
      progress: 0,
      actualStart: null,
      actualFinish: null,
      assignedResources: ["replacement"],
      plannedDailyHours: { "2026-07-01": 3 },
    });
    expect(clonedFirst.segments?.[0]).toMatchObject({ status: "todo", loadHours: 6 });
    expect(result.createdAssignments).toEqual([
      expect.objectContaining({ taskId: clonedFirst.id, resourceId: "replacement", units: 70, actualHours: 0 }),
    ]);
    expect(result.tasksNext.map((item) => item.id)).toEqual([
      epic.id, parent.id, first.id, second.id,
      ...result.createdTasks.map((item) => item.id),
      next.id,
    ]);
    expect(structuredClone({ tasks, assignments })).toEqual(sourceSnapshot);
  });

  it("rejects inactive assignees and stale source snapshots atomically", () => {
    const epic = task({ id: "epic-source", parentId: null, isParent: true, level: 0 });
    const child = task({ id: "child", parentId: epic.id });
    const sourceAssignments = [{ taskId: child.id, resourceId: "inactive", units: 100, actualHours: 1 }];
    const draft = buildDuplicateEpicCreationDraft({
      sourceEpic: epic,
      tasks: [epic, child],
      assignments: sourceAssignments,
      lessonNumber: "4.1.5",
    });
    const params = {
      draft,
      assignments: sourceAssignments,
      resources: [resource("inactive", false)],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    };

    expect(() => materializeEpicCreation({ ...params, tasks: [epic, child] })).toThrow("активного исполнителя");
    expect(() => materializeEpicCreation({ ...params, tasks: [epic] })).toThrow("Состав исходного эпика изменился");
    expect(() => materializeEpicCreation({
      ...params,
      tasks: [epic, child, task({ id: "new-child", parentId: epic.id, assignedResources: [] })],
    })).toThrow("Состав исходного эпика изменился");
    expect(() => materializeEpicCreation({
      ...params,
      tasks: [epic, { ...child, name: "4.1.4 Изменённая задача" }],
      assignments: [{ taskId: child.id, resourceId: "inactive", units: 100, actualHours: 1 }],
    })).toThrow("Исходный эпик изменился");
  });

  it("rejects assignment drift and materializes one selected assignee from a multi-assigned source", () => {
    const epic = task({ id: "epic-source", parentId: null, isParent: true, level: 0 });
    const child = task({ id: "child", parentId: epic.id, assignedResources: ["active"] });
    const sourceAssignments = [{ taskId: child.id, resourceId: "active", units: 100, actualHours: 0 }];
    const draft = buildDuplicateEpicCreationDraft({
      sourceEpic: epic,
      tasks: [epic, child],
      assignments: sourceAssignments,
      lessonNumber: "",
    });
    const params = {
      draft,
      tasks: [epic, child],
      resources: [resource("active"), resource("replacement")],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    };

    expect(draft.lessonNumber).toBe("4.1.5");
    expect(() => materializeEpicCreation({
      ...params,
      assignments: [{ ...sourceAssignments[0]!, units: 80 }],
    })).toThrow("Назначения исходного эпика изменились");

    const multiAssignedChild = { ...child, assignedResources: ["active", "replacement"] };
    const multiAssignments = [
      sourceAssignments[0]!,
      { taskId: child.id, resourceId: "replacement", units: 50, actualHours: 0 },
    ];
    const multiSourceSnapshot = structuredClone({ tasks: [epic, multiAssignedChild], assignments: multiAssignments });
    const multiAssignedDraft = updateEpicCreationTaskResource(
      buildDuplicateEpicCreationDraft({
        sourceEpic: epic,
        tasks: [epic, multiAssignedChild],
        assignments: multiAssignments,
        lessonNumber: "4.1.5",
      }),
      child.id,
      "replacement",
    );
    const result = materializeEpicCreation({
      ...params,
      draft: multiAssignedDraft,
      tasks: [epic, multiAssignedChild],
      assignments: multiAssignments,
    });
    const clonedChild = result.createdTasks.find((item) => item.parentId === result.epicId)!;

    expect(clonedChild.assignedResources).toEqual(["replacement"]);
    expect(result.createdAssignments).toEqual([
      expect.objectContaining({ taskId: clonedChild.id, resourceId: "replacement", units: 100 }),
    ]);
    expect(structuredClone({ tasks: [epic, multiAssignedChild], assignments: multiAssignments }))
      .toEqual(multiSourceSnapshot);
  });

  it("inserts before the first root of the selected group instead of the global list start", () => {
    const firstGroupEpic = task({ id: "epic-a", groupId: "group-a", parentId: null, isParent: true });
    const secondGroupEpic = task({ id: "epic-b", groupId: "group-b", parentId: null, isParent: true });
    const draft = buildTemplateEpicCreationDraft({
      template: { id: "template", name: "Урок", tasks: [{ id: "leaf", title: "Задача", taskTypeId: null }] },
      lessonNumber: "4.1.5",
      groupId: "group-b",
      afterTaskId: null,
      getDefaultResourceId: () => null,
      getDefaultWorkUnits: () => undefined,
    });
    const result = materializeEpicCreation({
      draft,
      tasks: [firstGroupEpic, secondGroupEpic],
      assignments: [],
      resources: [],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    });

    expect(result.tasksNext.map((item) => item.id)).toEqual([
      "epic-a",
      result.createdTasks[0]!.id,
      result.createdTasks[1]!.id,
      "epic-b",
    ]);
  });

  it("remaps a root dependency that points to a descendant in the duplicated subtree", () => {
    const epic = task({
      id: "epic-source",
      parentId: null,
      isParent: true,
      level: 0,
      dependencies: [{ predecessorId: "child", type: "FS", lag: 0 }],
    });
    const child = task({ id: "child", parentId: epic.id, assignedResources: [] });
    const draft = buildDuplicateEpicCreationDraft({
      sourceEpic: epic,
      tasks: [epic, child],
      assignments: [],
      lessonNumber: "4.1.5",
    });
    const result = materializeEpicCreation({
      draft,
      tasks: [epic, child],
      assignments: [],
      resources: [],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    });

    expect(result.createdTasks[0]?.dependencies[0]?.predecessorId).toBe(result.createdTasks[1]?.id);
  });

  it("rejects a non-canonical lesson number", () => {
    const draft = buildTemplateEpicCreationDraft({
      template: { id: "template", name: "Урок", tasks: [{ id: "leaf", title: "Задача", taskTypeId: null }] },
      lessonNumber: "5",
      groupId: "group-a",
      afterTaskId: null,
      getDefaultResourceId: () => null,
      getDefaultWorkUnits: () => undefined,
    });

    expect(() => materializeEpicCreation({
      draft,
      tasks: [],
      assignments: [],
      resources: [],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    })).toThrow("полный номер урока");
  });

  it("rejects empty source epics and empty templates without changing snapshots", () => {
    const epic = task({ id: "empty-epic", parentId: null, isParent: true, level: 0 });
    const emptySourceDraft = buildDuplicateEpicCreationDraft({
      sourceEpic: epic,
      tasks: [epic],
      assignments: [],
      lessonNumber: "4.1.5",
    });
    const emptyTemplateDraft = buildTemplateEpicCreationDraft({
      template: { id: "empty-template", name: "Empty", tasks: [] },
      lessonNumber: "4.1.5",
      groupId: "group-a",
      afterTaskId: null,
      getDefaultResourceId: () => null,
      getDefaultWorkUnits: () => undefined,
    });
    const params = {
      tasks: [epic],
      assignments: [] as TaskAssignment[],
      resources: [resource("active")],
      projectStartDate: new Date("2026-07-01T00:00:00.000Z"),
      createId: createIds(),
    };

    expect(() => materializeEpicCreation({ ...params, draft: emptySourceDraft })).toThrow("нет задач");
    expect(() => materializeEpicCreation({ ...params, draft: emptyTemplateDraft })).toThrow("нет задач");
    expect(params.tasks).toEqual([epic]);
  });
});
