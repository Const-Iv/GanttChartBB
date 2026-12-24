import type { previewHoursImport, ProjectChangesInput } from "@/lib/api";
import { withChangedActiveRates } from "@/lib/resourceRateDayPolicy";
import type {
  ProjectImportHistoryEntry,
  ProjectSnapshot,
  ResourceRateEntry,
  Task,
  TaskAssignment,
} from "@/lib/types";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type {
  TimeDoctorImportPreview,
  TimeDoctorDecisionAssessment,
  TimeDoctorImportDecisionItem,
} from "./timeDoctorImportPlanner";

export type HoursProposal = Awaited<ReturnType<typeof previewHoursImport>> & {
  entry: ProjectImportHistoryEntry;
  expectedRevision: number;
  changes: ProjectChangesInput["changes"];
  changeId: string;
};
export type HoursAnswers = {
  recheck: Record<string, string>;
  teams: Record<string, string[]>;
  adjust: string[];
  cuts: string[];
  zero: string[];
  rates: Record<string, { date: string; amount: number }>;
};
export const emptyAnswers = (): HoursAnswers => ({
  recheck: {},
  teams: {},
  adjust: [],
  cuts: [],
  zero: [],
  rates: {},
});
export const sameData = (a: unknown, b: unknown) => {
  const stable = (value: unknown) =>
    JSON.stringify(value, (_, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
    );
  return stable(a) === stable(b);
};

export const reviewStateText = (snapshot: ProjectSnapshot, entryId: string) =>
  JSON.stringify(
    {
      ...snapshot,
      importHistory: snapshot.importHistory?.map((item) =>
        item.id === entryId ? { ...item, importedAt: null } : item,
      ),
    },
    (_, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
  );

export function matchesHoursReview(expected: HoursProposal, state: ProjectSnapshot, revision: number) {
  return (
    revision === expected.revision &&
    state.importHistory?.some(
      (item) =>
        item.id === expected.entry.id &&
        item.appliedRevision === revision &&
        Number.isFinite(item.importedAt.getTime()),
    ) &&
    reviewStateText(expected.after, expected.entry.id) === reviewStateText(state, expected.entry.id)
  );
}

export function describeReadback(expected: HoursProposal, state: ProjectSnapshot, revision: number) {
  const history = state.importHistory?.find((item) => item.id === expected.entry.id);
  if (!history) return "Записи в прочитанной истории пока нет.";
  const expectedData = JSON.parse(reviewStateText(expected.after, expected.entry.id));
  const saved = JSON.parse(reviewStateText(state, expected.entry.id));
  const fields: Record<string, string> = {
    tasksData: "задачи",
    assignments: "часы и назначения",
    resourceRates: "ставки",
    resources: "сотрудники",
    importHistory: "история",
    administrativeWorkloadFacts: "административные часы",
  };
  const differences = Object.keys({ ...expectedData, ...saved }).flatMap((key) => {
    if (sameData(expectedData[key], saved[key])) return [];
    const a = expectedData[key],
      b = saved[key];
    if (!Array.isArray(a) || !Array.isArray(b)) return [fields[key] ?? key];
    const i = Math.max(
      0,
      Array.from({ length: Math.max(a.length, b.length) }, (_, n) => n).findIndex((n) => !sameData(a[n], b[n])),
    );
    const item = a[i] ?? b[i];
    const field = Object.keys({ ...a[i], ...b[i] }).find((f) => !sameData(a[i]?.[f], b[i]?.[f]));
    return [[fields[key] ?? key, item?.name ?? item?.taskId ?? item?.id, field].filter(Boolean).join(" / ")];
  });
  return (
    "Импорт найден в истории. Утверждена версия " +
    expected.revision +
    ", прочитана " +
    revision +
    (differences.length ? ". Различия — " + differences.join(", ") : "") +
    "."
  );
}

export function assignTeams(tasks: Task[], assignments: TaskAssignment[], teams: Map<string, string[]>) {
  const updated = assignments.map((item) => {
    const team = teams.get(item.taskId);
    if (!team) return item;
    const index = team.indexOf(item.resourceId);
    const units = index < 0 ? 0 : Math.floor(100 / team.length) + Number(index < 100 % team.length);
    return { ...item, units };
  });
  return {
    assignments: updated,
    tasks: tasks.map((task) => (teams.has(task.id) ? { ...task, assignedResources: teams.get(task.id) } : task)),
  };
}

export function dayRate(rates: readonly ResourceRateEntry[], id: string, date: string, fallback = 0) {
  return (
    rates
      .filter((row) => row.resourceId === id && formatProjectDateKey(row.effectiveDate) <= date)
      .sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime())[0]?.hourlyRate ?? fallback
  );
}

export function reviewIssues(
  preview: TimeDoctorImportPreview,
  answers: HoursAnswers,
  rates: readonly ResourceRateEntry[],
  assessments: Map<string, TimeDoctorDecisionAssessment>,
  blocked: Set<string>,
) {
  const fresh = new Map(preview.newResources.map((r) => [r.id, r]));
  const resolve = (id: string) => fresh.get(id)?.matchedResourceId || id;
  const people = new Map(preview.resourcesSnapshot.map((r) => [r.id, r]));
  const tasks = new Map(preview.tasksSnapshot.map((task) => [task.id, task]));
  const names = new Map(
    preview.resourcesSnapshot.map((r) => [r.id, [r.firstName, r.lastName].join(" ").trim() || r.nickname]),
  );
  const groups = new Map(preview.groupsSnapshot.map((g) => [g.id, g.name]));
  const members = new Map<string, Set<string>>();
  const cuts = new Map<string, number>();
  const firstDates = new Map<string, string>();
  for (const d of preview.decisions) {
    for (const row of d.sourceRows ?? []) {
      const delta =
        (row.timeTracker?.previous?.reference.seconds ?? 0) - (row.timeTracker?.reference?.seconds ?? 0);
      if (delta > 0) cuts.set(d.id, delta);
    }
    if (!d.include) continue;
    const id = resolve(d.resourceId);
    if (d.selectedTargetTaskId && d.totalHours > 0) {
      const team = members.get(d.selectedTargetTaskId) ?? new Set<string>();
      members.set(d.selectedTargetTaskId, team.add(id));
    }
    if (d.totalHours > 0)
      for (const date of d.dateKeys) {
        if (!firstDates.has(id) || date < firstDates.get(id)!) firstDates.set(id, date);
      }
  }
  for (const r of fresh.values()) names.set(r.id, [r.firstName, r.lastName].join(" ").trim() || r.sourceName);
  const teams = new Map<string, string[]>();
  const questions = new Set<string>();
  for (const [taskId, ids] of members) {
    const team = answers.teams[taskId];
    if (Array.isArray(team) && team.length && team.length <= 100 && team.every((id) => ids.has(id)))
      teams.set(taskId, team);
    else if (ids.size > 1) questions.add(taskId);
  }
  const nextRates = [...rates];
  const policyByCell = new Map<string, Set<string>>();
  for (const d of preview.decisions) {
    if (!d.include || !d.collisionPolicy) continue;
    const key = JSON.stringify([
      d.selectedTargetTaskId,
      d.administrativeCategory,
      resolve(d.resourceId),
      d.dateKeys,
    ]);
    const policies = policyByCell.get(key) ?? new Set<string>();
    policyByCell.set(key, policies.add(d.collisionPolicy));
  }
  for (const [id, edit] of Object.entries(answers.rates)) {
    if (!people.has(id) || !firstDates.has(id) || !edit.date || !Number.isFinite(edit.amount) || edit.amount < 0)
      continue;
    const index = nextRates.findIndex(
      (row) => row.resourceId === id && formatProjectDateKey(row.effectiveDate) === edit.date,
    );
    if (index >= 0) nextRates[index] = { ...nextRates[index], hourlyRate: edit.amount };
    else
      nextRates.push({
        id: "rate-import-" + id + "-" + edit.date,
        resourceId: id,
        effectiveDate: parseProjectDateKey(edit.date),
        hourlyRate: edit.amount,
      });
  }
  const projected = withChangedActiveRates(preview.resourcesSnapshot, rates, nextRates);
  const nextPeople = projected === preview.resourcesSnapshot ? people : new Map(projected.map(r => [r.id, r]));
  const rate = (id: string, date: string) =>
    dayRate(nextRates, id, date, nextPeople.get(id)?.hourlyRate ?? fresh.get(id)?.hourlyRate);
  const zeros = new Set<string>();
  const issues = preview.decisions.map((d) => {
    const id = resolve(d.resourceId);
    const task = tasks.get(d.selectedTargetTaskId ?? "");
    const assessment = assessments.get(d.id);
    const reasons: string[] = [];
    if (d.include && answers.recheck[d.id]) reasons.push(answers.recheck[d.id]);
    const warnings: string[] = [];
    if (
      d.include &&
      (policyByCell.get(JSON.stringify([d.selectedTargetTaskId, d.administrativeCategory, id, d.dateKeys]))
        ?.size ?? 0) > 1
    )
      reasons.push("Выберите одно действие для сотрудника и дня");
    if (d.include && task && (task.isParent || task.isMilestone))
      reasons.push("Выберите рабочую задачу вместо группы или вехи");
    const zero = d.include && d.totalHours > 0 && d.dateKeys.some((date) => !rate(id, date));
    if (zero) zeros.add(id);
    if (zero && !answers.zero.includes(id)) reasons.push("Подтвердите нулевую ставку или укажите стоимость часа");
    if (d.include && task && questions.has(task.id)) reasons.push("Выберите плановых исполнителей");
    if (d.include && cuts.has(d.id) && !answers.cuts.includes(d.id)) reasons.push("Подтвердите снятие часов");
    if (d.include && assessment?.hasBlockingCollisionPolicy) reasons.push("Решите, как учесть пересечение");
    if (d.include && blocked.has(d.id)) reasons.push("Проверьте задачу и сопоставление");
    if (d.include && assessment?.legacyUndatedHours)
      reasons.push("Есть часы без даты. Уточните даты или исключите строку");
    if (
      !preview.timeTracker &&
      d.include &&
      d.collisionPolicy === "replace" &&
      assessment?.conflictDateKeys.some((date) =>
        assessment.targetAssignment?.actualProvenance?.[date]?.some((ref) => ref.source === "time-tracker"),
      )
    )
      reasons.push("Замена затронет защищённые часы. Выберите сложение");
    if (assessment?.newDateKeys.length && task) warnings.push("Новые даты факта");
    if (task?.status === "todo" && d.totalHours > 0) warnings.push("Возможен первый старт");
    if (task?.status === "done") warnings.push("Завершена");
    if (!task && !d.administrativeCategory) warnings.push("Новая задача");
    if (fresh.has(d.resourceId)) warnings.push("Сопоставление сотрудника");
    if (assessment?.requiresCollisionPolicy || cuts.has(d.id)) warnings.push("Изменение факта");
    if (task && (members.get(task.id)?.size ?? 0) > 1) warnings.push("Общая задача");
    const location = [
      task ? groups.get(task.groupId) : d.groupNameHint,
      task?.parentId && tasks.get(task.parentId)?.name,
      task?.name || d.newTaskName || d.effectiveTaskName,
    ]
      .filter(Boolean)
      .join(" / ");
    return {
      d,
      id,
      task,
      reasons,
      warnings,
      location,
      assessment,
      zero,
      level: reasons.length ? 0 : !d.include ? 3 : warnings.length ? 1 : 2,
    };
  });
  return {
    issues,
    questions,
    members,
    teams,
    names,
    tasks,
    firstDates,
    nextRates,
    rate,
    cuts,
    zeros,
    people,
    blocked: preview.hasBlockingColumnIssues || issues.some((row) => row.level === 0),
  };
}
export type HoursIssues = ReturnType<typeof reviewIssues>;
export const sourceKey = (d: TimeDoctorImportDecisionItem) =>
  JSON.stringify(d.sourceRows?.map((row) => row.sourceRowId) ?? [d.id]);
