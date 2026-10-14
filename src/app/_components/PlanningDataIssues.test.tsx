import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { ProjectSnapshot } from "@/lib/types";
import PlanningDataIssues, { defaultPlanningDataListState } from "./PlanningDataIssues";
import { TaskWorkFields } from "./TaskWorkFields";
import type { Task } from "@/lib/types";

const mixedSnapshot = { tasksData: [{ id: "old", name: "Историческая задача", status: "done", groupId: "group" },
  { id: "active", name: "Текущая задача", status: "in-progress", groupId: "group" }], groups: [], resources: [], serviceExpenses: [], taskTypes: [] } as unknown as ProjectSnapshot;
const mixedIssues = [{ code: "historical_work_profile", taskId: "old", severity: "warning" as const },
  { code: "future-warning", taskId: "old", severity: "warning" as const }, { code: "missing_remaining_estimate", taskId: "active" }];
const renderList = (issues = mixedIssues, state = defaultPlanningDataListState) => renderToStaticMarkup(<PlanningDataIssues snapshot={mixedSnapshot} issues={issues} state={state} onChange={() => undefined} onOpen={() => undefined} disabled={false} />);

it("puts blockers first, searches only blockers and retains other warnings with collapsed history", () => {
  const html = renderList();
  expect(html).toContain("Вопросы для расчёта: 1");
  expect(html).toContain("Найдено вопросов: 1 из 1");
  expect(html.indexOf("Текущая задача")).toBeLessThan(html.indexOf("Другие предупреждения"));
  expect(html).toContain("future-warning");
  expect(html).toContain("История завершённых задач: 1");
  expect(html).not.toContain("Посмотреть историю");
  const searched = renderList(mixedIssues, { ...defaultPlanningDataListState, search: "Историческая", historyExpanded: true });
  expect(searched).toContain("Найдено вопросов: 0 из 1");
  expect(searched).toContain("Посмотреть историю");
  expect(searched).toContain("future-warning");
});

it("handles warnings only, no blockers and refreshed issues after history acceptance", () => {
  expect(renderList(mixedIssues.slice(0, 2))).toContain("Нет блокирующих вопросов. История и предупреждения не мешают расчёту.");
  const refreshed = renderList(mixedIssues.slice(1));
  expect(refreshed).not.toContain("История завершённых задач");
  expect(refreshed).toContain("future-warning");
  expect(renderList([])).toContain("Вопросы для расчёта: 0");
});

it("offers a focusable history explanation without unlocking completed work fields", () => {
  const task = { id: "old", status: "done", work: 4, remainingHours: 7, workPlan: { source: "manual", manualHours: 4 } } as unknown as Task;
  const html = renderToStaticMarkup(<TaskWorkFields task={task} norm={null} actualHours={4} onChange={() => { throw new Error("must not mutate"); }} />);
  expect(html).toContain('data-planning-field="history" tabindex="-1"');
  expect(html).toContain("Остаток равен нулю");
  for (const field of ["source", "plan", "remaining", "remainingUnits"]) {
    expect(html).toMatch(new RegExp(`<(?:input|select)[^>]*data-planning-field="${field}"[^>]*disabled=""`));
  }
  const active = renderToStaticMarkup(<TaskWorkFields task={{ ...task, status: "in-progress" }} norm={null} actualHours={4} onChange={() => undefined} />);
  expect(active).not.toContain('data-planning-field="history"');
  expect(active).toContain('data-planning-field="remaining"');
});

it("bounds rendered parameters even when 540 issues belong to one record and keeps full counts", () => {
  const snapshot = { tasksData: [{ id: "task", name: "Задача", groupId: "group" }], groups: [], resources: [], serviceExpenses: [], taskTypes: [] } as unknown as ProjectSnapshot;
  const issues = Array.from({ length: 540 }, (_, index) => ({ code: "missing_remaining_estimate", taskId: "task", date: `date-${index}` }));
  const html = renderToStaticMarkup(<PlanningDataIssues snapshot={snapshot} issues={issues} state={defaultPlanningDataListState} onChange={() => undefined} onOpen={() => undefined} disabled={false} />);
  expect(html.match(/Открыть поле задачи/g)).toHaveLength(20);
  expect(html).toContain("540");
  expect(html).toContain("Показать ещё 20 параметров");
});
