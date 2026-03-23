import { describe, expect, it } from "vitest";
import type { EpicTemplate, ScenarioLine } from "@/lib/types";
import {
  buildScenarioEpicGroupsFromEpics,
  buildScenarioEpicsFromLines,
  buildScenarioTransferStructure,
  formatTransferredEpicName,
  formatTransferredTaskName,
  resolveScenarioTransferGroupNumber,
} from "@/lib/scenarios/scenarioEpicTransfer";

const makeLine = (overrides: Partial<ScenarioLine>): ScenarioLine => ({
  id: overrides.id ?? "line-1",
  taskTypeId: overrides.taskTypeId ?? "",
  units: overrides.units ?? 1,
  title: overrides.title ?? "",
  dependencies: overrides.dependencies ?? [],
  assignments: overrides.assignments ?? [],
  ...overrides,
});

describe("buildScenarioEpicsFromLines", () => {
  it("reconstructs epic and group metadata from scenario lines", () => {
    const lines: ScenarioLine[] = [
      makeLine({
        id: "line-1",
        epicId: "epic-a",
        epicName: "Урок №",
        epicGroupId: "course-1",
        epicGroupName: "Курс № 1",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      }),
      makeLine({
        id: "line-2",
        epicId: "epic-b",
        epicName: "Практика №",
        epicGroupId: "course-1",
        epicGroupName: "Курс № 1",
        epicGroupOrder: 0,
        epicTypeOrder: 1,
      }),
    ];

    const epics = buildScenarioEpicsFromLines(lines, []);
    const groups = buildScenarioEpicGroupsFromEpics(epics);

    expect(epics).toHaveLength(2);
    expect(epics[0]).toMatchObject({
      id: "epic-a",
      name: "Урок №",
      groupId: "course-1",
      groupName: "Курс № 1",
      groupOrder: 0,
      typeOrder: 0,
    });
    expect(epics[1]).toMatchObject({
      id: "epic-b",
      name: "Практика №",
      groupId: "course-1",
      groupName: "Курс № 1",
      groupOrder: 0,
      typeOrder: 1,
    });
    expect(groups).toEqual([
      {
        id: "course-1",
        name: "Курс № 1",
        order: 0,
      },
    ]);
  });

  it("uses template name as legacy fallback when epic name metadata is absent", () => {
    const lines: ScenarioLine[] = [
      makeLine({
        id: "line-1",
        taskTypeId: "tt-analysis",
        epicId: "epic-legacy",
      }),
      makeLine({
        id: "line-2",
        taskTypeId: "tt-review",
        epicId: "epic-legacy",
      }),
    ];

    const templates: EpicTemplate[] = [
      {
        id: "tpl-lesson",
        name: "Урок №",
        tasks: [
          { id: "task-1", title: "Анализ", taskTypeId: "tt-analysis" },
          { id: "task-2", title: "Ревью", taskTypeId: "tt-review" },
        ],
      },
    ];

    const epics = buildScenarioEpicsFromLines(lines, templates);
    expect(epics).toHaveLength(1);
    expect(epics[0]).toMatchObject({
      id: "epic-legacy",
      name: "Урок №",
      templateId: "tpl-lesson",
      groupId: "scenario-group-1",
      groupName: "Группа 1",
    });
  });
});

describe("formatTransferredEpicName", () => {
  it("builds transfer epic title in format type + group and epic index", () => {
    expect(formatTransferredEpicName("Урок №", 1, 3)).toBe("Урок № 1.3");
    expect(formatTransferredEpicName("Практика", 2, 1)).toBe("Практика № 2.1");
  });
});

describe("resolveScenarioTransferGroupNumber", () => {
  it("uses manual numeric suffix from group name before fallback order", () => {
    expect(resolveScenarioTransferGroupNumber("Курс № 18", 0)).toBe(18);
    expect(resolveScenarioTransferGroupNumber("Блок 27", 3)).toBe(27);
    expect(resolveScenarioTransferGroupNumber("Без номера", 2)).toBe(3);
  });
});

describe("formatTransferredTaskName", () => {
  it("prefixes child task title with the transferred epic number", () => {
    expect(formatTransferredTaskName("ТЗ на слайды", 18, 1)).toBe("18.1 ТЗ на слайды");
  });
});

describe("buildScenarioTransferStructure", () => {
  it("builds groups -> epics structure and keeps orphan lines separately", () => {
    const lines: ScenarioLine[] = [
      makeLine({
        id: "line-1",
        units: 3,
        epicId: "epic-a",
        epicName: "Урок №",
        epicGroupId: "course-1",
        epicGroupName: "Курс № 1",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      }),
      makeLine({
        id: "line-2",
        units: 3,
        epicId: "epic-a",
        epicName: "Урок №",
        epicGroupId: "course-1",
        epicGroupName: "Курс № 1",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      }),
      makeLine({
        id: "line-3",
        units: 2,
        epicId: "epic-b",
        epicName: "Практика №",
        epicGroupId: "course-1",
        epicGroupName: "Курс № 1",
        epicGroupOrder: 0,
        epicTypeOrder: 1,
      }),
      makeLine({
        id: "line-4",
        units: 1,
      }),
    ];

    const epics = buildScenarioEpicsFromLines(lines, []);
    const structure = buildScenarioTransferStructure(lines, epics);

    expect(structure.groups).toHaveLength(1);
    expect(structure.groups[0].name).toBe("Курс № 1");
    expect(structure.groups[0].transferNumber).toBe(1);
    expect(structure.groups[0].epics).toHaveLength(2);
    expect(structure.groups[0].epics[0]).toMatchObject({
      id: "epic-a",
      name: "Урок №",
      maxUnitCount: 3,
    });
    expect(structure.groups[0].epics[1]).toMatchObject({
      id: "epic-b",
      name: "Практика №",
      maxUnitCount: 2,
    });
    expect(structure.orphanLineIds).toEqual(["line-4"]);
  });

  it("stores manual group number for transfer naming", () => {
    const lines: ScenarioLine[] = [
      makeLine({
        id: "line-18",
        units: 1,
        epicId: "epic-18",
        epicName: "Урок №",
        epicGroupId: "course-18",
        epicGroupName: "Курс № 18",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      }),
    ];

    const epics = buildScenarioEpicsFromLines(lines, []);
    const structure = buildScenarioTransferStructure(lines, epics);

    expect(structure.groups).toHaveLength(1);
    expect(structure.groups[0]).toMatchObject({
      id: "course-18",
      name: "Курс № 18",
      transferNumber: 18,
    });
  });
});
