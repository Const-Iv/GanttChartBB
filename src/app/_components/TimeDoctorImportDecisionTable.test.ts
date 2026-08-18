import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import TimeDoctorImportDecisionTable, {
  type TimeDoctorImportDecisionTableRow,
} from "@/app/_components/TimeDoctorImportDecisionTable";

const createRow = (index: number): TimeDoctorImportDecisionTableRow => ({
  decision: {
    id: `decision-${index}`,
    targetIdentityKey: `target-${index}`,
    sourceTaskName: `Задача ${index}`,
    effectiveTaskName: `Задача ${index}`,
    taskRuleMatch: null,
    resourceId: "resource-1",
    resourceName: "Анна Иванова",
    sourceProjectName: "MBA RUS",
    isForeignProject: false,
    incomingDaily: { "2026-08-18": 1 },
    sourceRows: [{ sourceRowId: `row-${index}`, rowNumber: index, dateKey: "2026-08-18", hours: 1 }],
    dateKeys: ["2026-08-18"],
    totalHours: 1,
    selectedTargetTaskId: null,
    selectedCatalogTaskTypeId: null,
    createNewTaskConfirmed: true,
    targetCandidates: [],
    include: true,
    canOverride: true,
    autoSkipKind: null,
    autoSkipReason: null,
    collisionPolicy: null,
    groupNameHint: "Импорт",
    completionAction: "none",
  },
  rowNumber: index,
  dateLabel: "18.08.2026",
  resourceLabel: "Анна Иванова",
  statusLabel: "Новая задача",
  statusTone: "neutral",
  effect: null,
});

describe("TimeDoctorImportDecisionTable", () => {
  it("renders every source row as an observable table action", () => {
    const rows = Array.from({ length: 28 }, (_, index) => createRow(index + 1));
    const markup = renderToStaticMarkup(
      React.createElement(TimeDoctorImportDecisionTable, {
        rows,
        renderDetails: () => React.createElement("div", null, "Настройки строки"),
        formatHoursValue: value => value.toFixed(1),
        formatMoney: value => `${value.toFixed(0)} ₽`,
      })
    );

    expect(markup.match(/data-testid="time-doctor-import-decision-row"/g)).toHaveLength(28);
    expect(markup).toContain("Строка");
    expect(markup).toContain("Дата");
    expect(markup).toContain("Сотрудник");
    expect(markup).toContain("Задача");
    expect(markup).toContain("В файле");
    expect(markup).toContain("Изменение");
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(28);
  });
});
