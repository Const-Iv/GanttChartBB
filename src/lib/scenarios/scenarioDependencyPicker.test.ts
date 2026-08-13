import { describe, expect, it } from "vitest";
import type { ScenarioLine } from "@/lib/types";
import {
  buildScenarioDependencyPickerModel,
  wouldCreateScenarioDependencyCycle,
} from "./scenarioDependencyPicker";

const line = (overrides: Partial<ScenarioLine> & Pick<ScenarioLine, "id">): ScenarioLine => ({
  taskTypeId: "type-default",
  units: 1,
  dependencies: [],
  assignments: [],
  ...overrides,
});

const lines: ScenarioLine[] = [
  line({
    id: "course-1-translation",
    title: "Перевод",
    epicId: "epic-1",
    epicName: "Урок 1",
    epicGroupId: "course-1",
    epicGroupName: "Курс 1",
    epicGroupOrder: 1,
    epicTypeOrder: 1,
  }),
  line({
    id: "course-1-edit",
    title: "Вычитка",
    epicId: "epic-1",
    epicName: "Урок 1",
    epicGroupId: "course-1",
    epicGroupName: "Курс 1",
    epicGroupOrder: 1,
    epicTypeOrder: 1,
  }),
  line({
    id: "course-1-slides",
    title: "Слайды",
    epicId: "epic-2",
    epicName: "Урок 2",
    epicGroupId: "course-1",
    epicGroupName: "Курс 1",
    epicGroupOrder: 1,
    epicTypeOrder: 2,
  }),
  line({
    id: "course-2-translation",
    title: "Перевод",
    epicId: "epic-3",
    epicName: "Урок 1",
    epicGroupId: "course-2",
    epicGroupName: "Курс 2",
    epicGroupOrder: 2,
    epicTypeOrder: 1,
  }),
  line({
    id: "course-2-edit",
    title: "Вычитка",
    epicId: "epic-3",
    epicName: "Урок 1",
    epicGroupId: "course-2",
    epicGroupName: "Курс 2",
    epicGroupOrder: 2,
    epicTypeOrder: 1,
    dependencies: [{ predecessorLineId: "course-1-edit", type: "FS", lag: 0 }],
  }),
];

describe("scenario dependency picker model", () => {
  it("keeps current course first, groups by epic, and preserves source task order", () => {
    const model = buildScenarioDependencyPickerModel({
      lines,
      currentLineId: "course-1-slides",
      selectedLineId: null,
    });

    expect(model.currentCourse?.label).toBe("Курс 1");
    expect(model.currentCourse?.epics.map(epic => epic.label)).toEqual(["Урок 1"]);
    expect(model.currentCourse?.epics[0]?.options.map(option => option.taskLabel)).toEqual([
      "Перевод",
      "Вычитка",
    ]);
    expect(model.otherCourses.map(course => course.label)).toEqual(["Курс 2"]);
    expect(model.otherCourses[0]?.epics[0]?.options[0]?.fullLabel).toBe("Курс 2 → Урок 1 → Перевод");
  });

  it("matches task, epic, or course by the full context", () => {
    const byCourse = buildScenarioDependencyPickerModel({
      lines,
      currentLineId: "course-1-edit",
      selectedLineId: null,
      query: "курс 2",
    });
    const byEpic = buildScenarioDependencyPickerModel({
      lines,
      currentLineId: "course-1-edit",
      selectedLineId: null,
      query: "урок 2",
    });

    expect(byCourse.currentCourse).toBeNull();
    expect(byCourse.otherCourses[0]?.epics[0]?.options.map(option => option.id)).toEqual([
      "course-2-translation",
    ]);
    expect(byEpic.currentCourse?.epics[0]?.options.map(option => option.id)).toEqual(["course-1-slides"]);
  });

  it("excludes self and direct or transitive cycle candidates", () => {
    const cycleLines = lines.map(item => {
      if (item.id === "course-1-translation") {
        return { ...item, dependencies: [{ predecessorLineId: "course-1-slides", type: "FS" as const, lag: 0 }] };
      }
      if (item.id === "course-1-slides") {
        return { ...item, dependencies: [{ predecessorLineId: "course-2-edit", type: "FS" as const, lag: 0 }] };
      }
      return item;
    });
    const model = buildScenarioDependencyPickerModel({
      lines: cycleLines,
      currentLineId: "course-2-edit",
      selectedLineId: "course-1-edit",
    });
    const optionIds = [model.currentCourse, ...model.otherCourses]
      .filter(course => course !== null)
      .flatMap(course => course.epics.flatMap(epic => epic.options.map(option => option.id)));

    expect(optionIds).not.toContain("course-2-edit");
    expect(optionIds).not.toContain("course-1-translation");
    expect(optionIds).not.toContain("course-1-slides");
    expect(optionIds).toContain("course-1-edit");
  });

  it("keeps the selected external dependency context even when legacy graph is cyclic", () => {
    const cyclicLines = lines.map(item =>
      item.id === "course-1-edit"
        ? { ...item, dependencies: [{ predecessorLineId: "course-2-edit", type: "FS" as const, lag: 0 }] }
        : item
    );
    const model = buildScenarioDependencyPickerModel({
      lines: cyclicLines,
      currentLineId: "course-2-edit",
      selectedLineId: "course-1-edit",
    });

    expect(model.selected?.fullLabel).toBe("Курс 1 → Урок 1 → Вычитка");
    expect(model.selected?.isExternal).toBe(true);
  });

  it("falls back to task type names and explicit no-course/no-epic labels", () => {
    const model = buildScenarioDependencyPickerModel({
      lines: [
        line({ id: "plain-1", taskTypeId: "translation" }),
        line({ id: "plain-2", title: "Target" }),
      ],
      currentLineId: "plain-2",
      selectedLineId: null,
      taskTypeNameById: new Map([["translation", "Перевод"]]),
    });

    expect(model.currentCourse?.label).toBe("Без курса");
    expect(model.currentCourse?.epics[0]?.label).toBe("Без эпика");
    expect(model.currentCourse?.epics[0]?.options[0]?.taskLabel).toBe("Перевод");
  });

  it("keeps legacy name-only groups distinct and cannot collide with structured IDs", () => {
    const model = buildScenarioDependencyPickerModel({
      lines: [
        line({ id: "current", title: "Target", epicGroupName: "Курс без ID", epicName: "Эпик A" }),
        line({ id: "same-course", title: "Sibling", epicGroupName: "Курс без ID", epicName: "Эпик A" }),
        line({ id: "other-name", title: "Other", epicGroupName: "Другой курс", epicName: "Эпик B" }),
        line({
          id: "sentinel-like-id",
          title: "Structured",
          epicGroupId: "__scenario-no-course__",
          epicGroupName: "Структурный курс",
          epicId: "__scenario-no-epic__",
          epicName: "Структурный эпик",
        }),
      ],
      currentLineId: "current",
      selectedLineId: "sentinel-like-id",
    });

    expect(model.currentCourse?.epics[0]?.options.map(option => option.id)).toEqual(["same-course"]);
    expect(model.otherCourses.map(course => course.label)).toEqual(["Другой курс", "Структурный курс"]);
    expect(model.selected?.isExternal).toBe(true);
  });
});

describe("wouldCreateScenarioDependencyCycle", () => {
  it("detects self, direct, and transitive paths through predecessors", () => {
    const graph = [
      line({ id: "a" }),
      line({ id: "b", dependencies: [{ predecessorLineId: "a", type: "FS", lag: 0 }] }),
      line({ id: "c", dependencies: [{ predecessorLineId: "b", type: "SS", lag: 2 }] }),
    ];

    expect(wouldCreateScenarioDependencyCycle(graph, "a", "a")).toBe(true);
    expect(wouldCreateScenarioDependencyCycle(graph, "a", "b")).toBe(true);
    expect(wouldCreateScenarioDependencyCycle(graph, "a", "c")).toBe(true);
    expect(wouldCreateScenarioDependencyCycle(graph, "c", "a")).toBe(false);
  });
});
