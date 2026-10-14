import type { ProjectSnapshot } from "@/lib/types";
import { describeWorkIssue, indexWorkDiagnostics, type WorkDiagnosticIssue } from "./workDiagnostics";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { formatWorkHours } from "@/lib/workHoursFormat";

export type PlanningDataListState = { search: string; limit: number; collapsed: string[]; scrollTop: number; historyExpanded?: boolean };

export function resolvePlanningRateEntry(entries: ProjectSnapshot["resourceRates"], resourceId: string, date: string) {
  return entries.filter(entry => entry.resourceId === resourceId && formatProjectDateKey(entry.effectiveDate) <= date)
    .sort((left, right) => right.effectiveDate.getTime() - left.effectiveDate.getTime())[0] ?? null;
}

export type PlanningDataTarget =
  | { kind: "task"; id: string; field: "source" | "plan" | "remaining" | "remainingUnits" | "work" | "segments" | "actual" | "history" }
  | { kind: "norm"; id: string }
  | { kind: "rate"; id: string; date: string }
  | { kind: "service"; id: string };

const taskFields: Record<string, { label: string; field: Extract<PlanningDataTarget, { kind: "task" }>["field"] }> = {
  unconfirmed_estimate_source: { label: "Источник плана", field: "source" },
  missing_estimate: { label: "План задачи", field: "plan" },
  missing_manual_estimate: { label: "План задачи", field: "plan" },
  invalid_estimate: { label: "План задачи", field: "plan" },
  invalid_work_units: { label: "Количество работы", field: "work" },
  missing_work_norm: { label: "Количество и норматив", field: "work" },
  missing_remaining_estimate: { label: "Осталось, часы", field: "remaining" },
  invalid_remaining_estimate: { label: "Осталось, часы", field: "remaining" },
  invalid_remaining_units: { label: "Осталось, единицы", field: "remainingUnits" },
  missing_remaining_unit_estimate: { label: "Источник и количество", field: "work" },
  ambiguous_work_profile: { label: "План и распределение часов", field: "segments" },
  profile_exceeds_estimate: { label: "План и распределение часов", field: "segments" },
  historical_work_profile: { label: "История плана", field: "work" },
  undated_actual_hours: { label: "Даты факта", field: "actual" },
  consumed_work_without_actual_cost: { label: "Факт и расходы", field: "actual" },
};

export function buildPlanningDataRows(issues: WorkDiagnosticIssue[], snapshot: ProjectSnapshot) {
  const index = indexWorkDiagnostics(snapshot);
  const groups = new Map(snapshot.groups.map(item => [item.id, item.name]));
  const types = new Map(snapshot.taskTypes.map(item => [item.id, item]));
  return issues.map((issue, position) => {
    const code = issue.workIssueCode ?? issue.code;
    const task = issue.taskId ? index.tasks.get(issue.taskId) : undefined;
    const historical = issue.severity === "warning" && code === "historical_work_profile" && task?.status === "done";
    const resource = issue.resourceId ? index.resources.get(issue.resourceId) : undefined;
    const service = issue.serviceId ? index.services.get(issue.serviceId) : undefined;
    const path: string[] = [];
    const seen = new Set<string>();
    let parent = task?.parentId;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const item = index.tasks.get(parent);
      if (!item) break;
      path.unshift(item.name);
      parent = item.parentId;
    }
    if (task) path.unshift(groups.get(task.groupId) ?? task.groupId);
    let target: PlanningDataTarget | null = null;
    const historicalStartLabel = code === "historical_start_constraint_violation" ? "Ограничение фактического старта"
      : code === "historical_start_dependency_violation" ? "Зависимость фактического старта" : null;
    let parameter = taskFields[code]?.label ?? historicalStartLabel ?? issue.field ?? code;
    if (["unknown_rate", "unknown_cost", "unknown_remaining_rate"].includes(code) && resource && issue.date) {
      target = { kind: "rate", id: resource.id, date: issue.date };
      parameter = "Ставка на дату";
    } else if (["unresolved_past_service_plan", "ambiguous_service_actual_overlap", "invalid_service_cost", "invalid_remaining_service", "unknown_service_cost"].includes(code) && issue.serviceId) {
      target = { kind: "service", id: issue.serviceId };
      parameter = "Расход сервиса";
    } else if (task && taskFields[code]) {
      target = { kind: "task", id: task.id, field: historical ? "history" : taskFields[code].field };
    }
    const catalogTarget: PlanningDataTarget | null = task && code === "missing_work_norm" && task.taskTypeId && types.has(task.taskTypeId)
      ? { kind: "norm", id: task.taskTypeId } : null;
    const groupId = target?.kind === "rate" ? `resource:${target.id}` : target?.kind === "service" ? `service:${target.id}`
      : issue.taskId ? `task:${issue.taskId}` : issue.resourceId ? `resource:${issue.resourceId}` : issue.serviceId ? `service:${issue.serviceId}` : `unknown:${position}`;
    const title = groupId.startsWith("resource:") ? resource ? `${resource.firstName} ${resource.lastName}` : issue.resourceId
      : groupId.startsWith("service:") ? service?.name ?? issue.serviceId : task?.name ?? issue.taskId ?? "Расчётные данные";
    return { id: JSON.stringify([groupId, code, issue.date, issue.field, position]), groupId, title: title ?? "Расчётные данные",
      path: path.join(" / "), parameter, reason: describeWorkIssue(issue, snapshot, index),
      values: task ? `План: ${formatWorkHours(task.work)} · Остаток: ${formatWorkHours(task.remainingHours)}${task.workUnits != null ? ` · Количество: ${task.workUnits}` : ""}` : service ? `Сумма: ${service.amount ?? "неизвестна"}` : null,
      date: issue.date, warning: issue.severity === "warning", historical, target, catalogTarget };
  });
}
