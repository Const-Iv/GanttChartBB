import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TimeDoctorTaskMatchCandidate } from "@/lib/import/timeDoctorImportPlanner";
import TimeDoctorTargetCandidatePicker, {
  getTimeDoctorCandidateMatchReason,
  groupTimeDoctorTargetCandidates,
} from "./TimeDoctorTargetCandidatePicker";

const candidate = (
  id: string,
  scope: TimeDoctorTaskMatchCandidate["scope"],
  overrides: Partial<TimeDoctorTaskMatchCandidate> = {}
): TimeDoctorTaskMatchCandidate => ({
  id,
  taskName: `Task ${id}`,
  groupName: "Group",
  label: `Task ${id} • Group`,
  kind: "exact",
  matchEvidence: "literal",
  score: 1,
  scope,
  passport: scope === "catalog"
    ? undefined
    : {
        taskId: id,
        taskName: `Task ${id}`,
        groupId: "group-1",
        groupName: "Курс 6.1",
        epicId: "epic-1",
        epicName: "Epic 6.1",
        assigneeIds: ["resource-1"],
        assigneeNames: ["Ирина Иванова"],
        workingDateKeys: ["2026-08-18", "2026-08-19"],
        assignmentActualFingerprints: [],
        startDateKey: "2026-08-18",
        endDateKey: "2026-08-19",
        status: "in-progress",
      },
  ...overrides,
});

describe("TimeDoctorTargetCandidatePicker", () => {
  it("сохраняет порядок кандидатов внутри трех scope-секций", () => {
    const grouped = groupTimeDoctorTargetCandidates([
      candidate("project-1", "project"),
      candidate("resource-1", "resource"),
      candidate("catalog-1", "catalog"),
      candidate("resource-2", "resource"),
    ]);

    expect(grouped.map(group => group.label)).toEqual([
      "В текущем контексте",
      "Другие задачи проекта",
      "Из каталога",
    ]);
    expect(grouped[0].candidates.map(item => item.id)).toEqual(["resource-1", "resource-2"]);
  });

  it("оставляет видимыми пустые scope-секции, чтобы project-wide выдача была понятна", () => {
    const grouped = groupTimeDoctorTargetCandidates([candidate("project-1", "project")]);

    expect(grouped.map(group => [group.label, group.candidates.length])).toEqual([
      ["В текущем контексте", 0],
      ["Другие задачи проекта", 1],
      ["Из каталога", 0],
    ]);
  });

  it("объясняет literal, canonical, rule, similar и manual matching", () => {
    expect(getTimeDoctorCandidateMatchReason(candidate("literal", "resource"))).toBe("Точное название");
    expect(
      getTimeDoctorCandidateMatchReason(candidate("canonical", "resource", { matchEvidence: "canonical" }))
    ).toBe("Каноническое совпадение");
    expect(
      getTimeDoctorCandidateMatchReason(candidate("course", "resource", { matchEvidence: "course-rule" }))
    ).toBe("Правило курса");
    expect(
      getTimeDoctorCandidateMatchReason(
        candidate("similar", "project", { kind: "similar", matchEvidence: "similar", score: 0.87 })
      )
    ).toBe("Похожее название · 87%");
    expect(
      getTimeDoctorCandidateMatchReason(candidate("manual", "project", { kind: "manual", matchEvidence: "manual" }))
    ).toBe("Ручной поиск");
  });

  it("рендерит доступный combobox и закрепленную сводку выбранной задачи", () => {
    const selected = candidate("selected", "resource");
    const markup = renderToStaticMarkup(
      React.createElement(TimeDoctorTargetCandidatePicker, {
        id: "target-picker",
        candidates: [selected],
        selectedValue: selected.id,
        createNewValue: "__create_new_task__",
        onSelect: () => undefined,
      })
    );

    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('aria-haspopup="listbox"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain("Выбрано: Task selected");
    expect(markup).toContain("Курс 6.1 → Epic 6.1");
    expect(markup).toContain("Ирина Иванова · 18.08.2026 – 19.08.2026 · В работе");
    expect(markup).toContain("Точное название");
  });

  it("сохраняет нейтральное действие для явного сброса выбора", () => {
    const markup = renderToStaticMarkup(
      React.createElement(TimeDoctorTargetCandidatePicker, {
        id: "target-picker",
        candidates: [],
        selectedValue: "",
        createNewValue: "__create_new_task__",
        onSelect: () => undefined,
      })
    );

    expect(markup).toContain("Выберите действие");
  });
});
