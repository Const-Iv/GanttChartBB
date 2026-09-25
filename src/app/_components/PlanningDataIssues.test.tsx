import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { ProjectSnapshot } from "@/lib/types";
import PlanningDataIssues, { defaultPlanningDataListState } from "./PlanningDataIssues";

it("bounds rendered parameters even when 540 issues belong to one record and keeps full counts", () => {
  const snapshot = { tasksData: [{ id: "task", name: "Задача", groupId: "group" }], groups: [], resources: [], serviceExpenses: [], taskTypes: [] } as unknown as ProjectSnapshot;
  const issues = Array.from({ length: 540 }, (_, index) => ({ code: "missing_remaining_estimate", taskId: "task", date: `date-${index}` }));
  const html = renderToStaticMarkup(<PlanningDataIssues snapshot={snapshot} issues={issues} state={defaultPlanningDataListState} onChange={() => undefined} onOpen={() => undefined} disabled={false} />);
  expect(html.match(/Открыть поле задачи/g)).toHaveLength(20);
  expect(html).toContain("540");
  expect(html).toContain("Показать ещё 20 параметров");
});
