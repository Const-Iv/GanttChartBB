import type { ProjectSnapshot } from "@/lib/types";
import { formatWorkHours } from "@/lib/workHoursFormat";

export type WorkDiagnosticIssue = { code: string; taskId?: string | null; resourceId?: string; serviceId?: string; date?: string; field?: string;
  severity?: "warning"; affects?: string[];
  workIssueCode?: string; expected?: number; actual?: number; expectedDate?: string; constraintType?: string };

export const indexWorkDiagnostics = (snapshot: ProjectSnapshot) => ({
  tasks: new Map(snapshot.tasksData.map(item => [item.id, item])),
  resources: new Map(snapshot.resources.map(item => [item.id, item])),
  services: new Map(snapshot.serviceExpenses.map(item => [item.id, item])),
});

export const describeWorkIssue = (issue: WorkDiagnosticIssue, snapshot: ProjectSnapshot, index?: ReturnType<typeof indexWorkDiagnostics>): string => {
  const task = issue.taskId ? (index ? index.tasks.get(issue.taskId) : snapshot.tasksData.find(task => task.id === issue.taskId)) : null;
  const resource = issue.resourceId ? (index ? index.resources.get(issue.resourceId) : snapshot.resources.find(resource => resource.id === issue.resourceId)) : null;
  const service = issue.serviceId ? (index ? index.services.get(issue.serviceId) : snapshot.serviceExpenses.find(service => service.id === issue.serviceId)) : null;
  const subject = [task ? `Задача «${task.name}»` : issue.taskId ? `Задача ${issue.taskId}` : "",
    resource ? `сотрудник ${resource.firstName} ${resource.lastName}` : issue.resourceId ? `сотрудник ${issue.resourceId}` : "",
    service ? `расход «${service.name}»` : issue.serviceId ? `расход ${issue.serviceId}` : "",
    issue.date ?? ""].filter(Boolean).join(", ");
  const code = issue.workIssueCode ?? issue.code;
  const reasons: Record<string, string> = {
    historical_start_constraint_violation: `фактический старт ${issue.date} нарушил ограничение ${issue.constraintType} на ${issue.expectedDate}. Факт сохранён; это историческое нарушение не запрещает планировать остаток.`,
    historical_start_dependency_violation: `фактический старт ${issue.date} произошёл раньше даты ${issue.expectedDate}, требуемой зависимостью. Факт сохранён; это историческое нарушение не запрещает планировать остаток.`,
    unconfirmed_estimate_source: `источник плана не подтверждён. Сохранено ${formatWorkHours(issue.actual)}, по нормативу ${formatWorkHours(issue.expected)}. Выберите ручной план или норматив в карточке задачи.`,
    missing_estimate: "плановые часы неизвестны. Введите план задачи или задайте количество и норматив.",
    missing_manual_estimate: "ручной план не заполнен. Введите плановые часы в карточке задачи.",
    invalid_estimate: "плановые часы должны быть конечным неотрицательным числом. Исправьте план задачи.",
    invalid_work_units: "количество работы должно быть неотрицательным числом. Исправьте количество в карточке задачи.",
    invalid_remaining_estimate: "оставшиеся часы должны быть неотрицательным числом. Исправьте остаток в карточке задачи.",
    invalid_remaining_units: "оставшееся количество должно быть неотрицательным числом. Исправьте остаток единиц.",
    missing_work_norm: "не хватает количества или сохранённого норматива. Уточните количество и выберите норматив либо ручной план.",
    missing_remaining_estimate: typeof issue.expected === "number" && typeof issue.actual === "number" && issue.actual > 0 && issue.actual >= issue.expected
      ? `сохранённый план — ${formatWorkHours(issue.expected)}, факт — ${formatWorkHours(issue.actual)}. Плановые часы израсходованы, а задача не завершена. Укажите, сколько часов или единиц работы осталось.`
      : "остаток неизвестен. Укажите оставшиеся часы или единицы работы; неполные остатки сегментов нужно уточнить.",
    missing_remaining_unit_estimate: "нельзя перевести остаток единиц в часы. Уточните исходное количество и источник плана.",
    ambiguous_work_profile: "распределение часов расходится с планом. Уточните план и незавершённые сегменты; сохранённые даты остаются в истории.",
    profile_exceeds_estimate: "распределено больше часов, чем предусмотрено планом. Подтвердите общий план или исправьте план сегментов.",
    historical_work_profile: "есть расхождение старого планового распределения. Записанные даты и факт сохраняются. Это замечание к истории плана; остаток завершённой задачи равен нулю.",
    unknown_rate: "ставка на эту дату неизвестна. Укажите ставку сотрудника, чтобы рассчитать расходы. Сроки можно рассчитать без обязательного бюджета.",
    unknown_cost: "ставка на эту дату неизвестна. Укажите ставку сотрудника для проверки обязательного бюджета.",
    unknown_remaining_rate: "неизвестна ставка для оставшейся работы. Укажите ставку сотрудника на эту дату.",
    undated_actual_hours: "часть факта не привязана к датам. Укажите даты фактической работы для расчёта её стоимости.",
    consumed_work_without_actual_cost: "выполнение подтверждено, а фактические расходы неизвестны. Уточните факт для прогноза полной стоимости.",
    unresolved_past_service_plan: "прошлый плановый расход не сопоставлен с фактом. Уточните фактический расход услуги.",
    ambiguous_service_actual_overlap: "план и факт услуги требуют сопоставления. Уточните оплаченный и оставшийся расход.",
    invalid_service_cost: "сумма, дата или вид расхода не заполнены корректно. Уточните запись услуги для расчёта стоимости.",
    invalid_remaining_service: "сумма или дата оставшегося расхода не заполнены корректно. Уточните запись услуги.",
    unknown_service_cost: "не хватает суммы или даты расхода. Уточните запись услуги для проверки обязательного бюджета.",
  };
  return `${subject ? `${subject}: ` : ""}${reasons[code] ?? `нужно уточнить поле ${issue.field ?? "расчётных данных"} (${code}). Откройте соответствующую запись и проверьте её значение.`}`;
};
