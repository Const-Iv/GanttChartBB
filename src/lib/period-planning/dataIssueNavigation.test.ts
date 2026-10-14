import { describe, expect, it } from "vitest";
import type { ProjectSnapshot } from "@/lib/types";
import { buildPlanningDataRows, resolvePlanningRateEntry } from "./dataIssueNavigation";

const snapshot = {
  tasksData: [{ id: "one", name: "Одинаковое имя", groupId: "group", parentId: "parent", taskTypeId: "type" },
    { id: "two", name: "Одинаковое имя", groupId: "group" }, { id: "parent", name: "Эпик", groupId: "group" }],
  groups: [{ id: "group", name: "Группа" }], resources: [{ id: "person", firstName: "Иван", lastName: "Иванов" }],
  serviceExpenses: [{ id: "service", name: "Аренда" }], taskTypes: [{ id: "type", name: "Проверка" }],
} as unknown as ProjectSnapshot;

describe("planning data addresses", () => {
  it("routes only confirmed completed history to explanation and keeps remaining editable targets", () => {
    const current = { ...snapshot, tasksData: snapshot.tasksData.map(task => ({ ...task, status: task.id === "two" ? "done" : "in-progress" })) } as ProjectSnapshot;
    const rows = buildPlanningDataRows([
      { code: "historical_work_profile", taskId: "two", severity: "warning" },
      { code: "historical_work_profile", taskId: "one", severity: "warning" },
      { code: "future-code", taskId: "two", severity: "warning" },
      { code: "historical_work_profile", taskId: "deleted", severity: "warning" },
      { code: "missing_remaining_estimate", taskId: "one" },
      { code: "historical_work_profile", taskId: "two" },
      { code: "work_issue", workIssueCode: "historical_work_profile", taskId: "two", severity: "warning" },
    ], current);
    expect(rows.map(row => row.historical)).toEqual([true, false, false, false, false, false, true]);
    expect(rows[0].target).toEqual({ kind: "task", id: "two", field: "history" });
    expect(rows[4].target).toEqual({ kind: "task", id: "one", field: "remaining" });
    expect(buildPlanningDataRows([], current)).toEqual([]);
  });
  it("keeps same-name tasks, warning severity, dates and unknown reasons distinct", () => {
    const rows = buildPlanningDataRows([
      { code: "missing_remaining_estimate", taskId: "one" },
      { code: "missing_remaining_estimate", taskId: "two" },
      { code: "historical_work_profile", taskId: "one", severity: "warning" },
      { code: "future-code", taskId: "one", field: "new-field" },
      { code: "unknown_rate", resourceId: "person", date: "2026-09-01" },
      { code: "unknown_rate", resourceId: "person", date: "2026-09-02" },
    ], snapshot);
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map(row => row.id)).size).toBe(6);
    expect(rows[0].groupId).not.toBe(rows[1].groupId);
    expect(rows[0].path).toBe("Группа / Эпик");
    expect(rows[2].warning).toBe(true);
    expect(rows[3].target).toBeNull();
    expect(rows[3].reason).toContain("future-code");
    expect(rows[4].target).toEqual({ kind: "rate", id: "person", date: "2026-09-01" });
    expect(rows[5].date).toBe("2026-09-02");
  });
  it("never invents missing records and offers catalog context only for a known type", () => {
    const rows = buildPlanningDataRows([
      { code: "missing_work_norm", taskId: "one" },
      { code: "missing_work_norm", taskId: "deleted" },
      { code: "invalid_service_cost", serviceId: "service" },
      { code: "unknown_rate", resourceId: "person" },
    ], snapshot);
    expect(rows[0].catalogTarget).toEqual({ kind: "norm", id: "type" });
    expect(rows[1].target).toBeNull();
    expect(rows[2].target).toEqual({ kind: "service", id: "service" });
    expect(rows[3].target).toBeNull();
  });
  it("selects the effective rate by resource and date without mutating history", () => {
    const entries = [
      { id: "future", resourceId: "person", effectiveDate: new Date("2026-10-01"), hourlyRate: 20 },
      { id: "old", resourceId: "person", effectiveDate: new Date("2026-09-01"), hourlyRate: 10 },
      { id: "other", resourceId: "other", effectiveDate: new Date("2026-09-02"), hourlyRate: 30 },
    ];
    expect(resolvePlanningRateEntry(entries, "person", "2026-09-08")?.id).toBe("old");
    expect(resolvePlanningRateEntry(entries, "person", "2026-08-01")).toBeNull();
    expect(entries.map(entry => entry.id)).toEqual(["future", "old", "other"]);
  });
});
