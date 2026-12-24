import { sameData, sourceKey, type HoursAnswers } from "./hoursReview";
import {
  buildTimeDoctorTaskSearchIndex,
  resolveTimeDoctorTargetSelectionUpdate,
  type TimeDoctorCompletedResolution,
  type TimeDoctorImportPreview,
  type TimeDoctorImportStep,
} from "./timeDoctorImportPlanner";
import type { ResourceRateEntry } from "@/lib/types";
import { buildSha256Hex } from "./sourceHash";
import { buildTimeTrackerSourceHash } from "./timeTrackerImport";

export type DraftList = { id: string; name: string; saved: number }[];
export const draftId = (preview: TimeDoctorImportPreview) =>
  (preview.timeTracker ? "time-tracker-" : "time-doctor-") + preview.sourceHash;

export function hoursDraft(
  preview: TimeDoctorImportPreview,
  revision: number,
  answers: HoursAnswers,
  step: TimeDoctorImportStep,
  pinned: Set<string>,
  resolutions: Record<string, TimeDoctorCompletedResolution>,
  rates: readonly ResourceRateEntry[],
  projectName: string | null,
) {
  const targets = new Set(preview.decisions.map((d) => d.selectedTargetTaskId));
  const people = new Set([
    ...preview.decisions.map((d) => d.resourceId),
    ...preview.newResources.map((r) => r.matchedResourceId),
  ]);
  return {
    version: 1,
    id: draftId(preview),
    sourceHash: preview.sourceHash!,
    fileName: preview.fileName,
    projectName,
    revision,
    answers,
    step,
    resolutions,
    columnOverrides: preview.columnOverrides,
    report: preview.timeTracker?.report,
    csv: preview.timeTracker ? "" : preview.rawCsvText,
    rates: rates.filter((r) => people.has(r.resourceId)),
    people: preview.resourcesSnapshot.filter((r) => people.has(r.id)),
    passports: Object.fromEntries(
      Object.entries(preview.taskPassportsSnapshot).filter(([key]) => targets.has(key)),
    ),
    newResources: preview.newResources.map((resource) => ({ ...resource, matchCandidates: [] })),
    decisions: preview.decisions.map((d) => ({
      key: sourceKey(d),
      pinned: pinned.has(d.id),
      id: d.id,
      resourceId: d.resourceId,
      previous: d.sourceRows?.[0]?.timeTracker?.previous,
      selection: {
        include: d.include,
        selectedTargetTaskId: d.selectedTargetTaskId,
        selectedCatalogTaskTypeId: d.selectedCatalogTaskTypeId,
        completionAction: d.completionAction,
        collisionPolicy: d.collisionPolicy,
        createNewTaskConfirmed: d.createNewTaskConfirmed,
        newTaskName: d.newTaskName,
      },
    })),
  };
}
export type HoursDraft = ReturnType<typeof hoursDraft> & {
  rejectedEntryId?: string;
  pending?: { entryId: string; revision: number; signature: string };
};

export async function checkDraft(draft: HoursDraft) {
  const hash = draft.report ? await buildTimeTrackerSourceHash(draft.report) : await buildSha256Hex(draft.csv);
  if (draft.version !== 1 || hash !== draft.sourceHash)
    throw new Error("Отчёт изменился. Откройте исходный отчёт заново.");
}

export function restoreAnswers(
  preview: TimeDoctorImportPreview,
  draft: HoursDraft,
  rates: readonly ResourceRateEntry[],
) {
  const saved = new Map(draft.decisions.map((row) => [row.key, row]));
  const remap = new Map<string, string>();
  const people = new Map(preview.resourcesSnapshot.map((r) => [r.id, r]));
  const stalePeople = new Set(
    draft.people
      .filter(
        (person) =>
          !sameData(person, people.get(person.id)) ||
          !sameData(
            draft.rates.filter((r) => r.resourceId === person.id),
            rates.filter((r) => r.resourceId === person.id),
          ),
      )
      .map((r) => r.id),
  );
  const newResources = preview.newResources.map((resource) => {
    const row = preview.decisions.find((d) => d.resourceId === resource.id);
    const savedId = row && saved.get(sourceKey(row))?.resourceId;
    const old = draft.newResources.find((r) => r.id === savedId);
    if (!old || old.sourceName !== resource.sourceName || people.has(old.id)) return resource;
    remap.set(resource.id, old.id);
    return {
      ...old,
      matchCandidates: resource.matchCandidates,
      matchedResourceId: old.matchedResourceId && people.has(old.matchedResourceId) ? old.matchedResourceId : null,
    };
  });
  const staleTasks = new Set<string>();
  const pinned = new Set<string>();
  const validCuts: string[] = [];
  const invalid = new Map<string, string>();
  const searchIndex = buildTimeDoctorTaskSearchIndex(preview);
  const next = { ...preview, newResources, taskPassportsSnapshot: { ...preview.taskPassportsSnapshot } };
  next.decisions = preview.decisions.map((current) => {
    const row = saved.get(sourceKey(current));
    const resourceId = remap.get(current.resourceId) ?? current.resourceId;
    const decision = { ...current, resourceId };
    if (!row) return decision;
    const taskId = row.selection.selectedTargetTaskId;
    const target = resolveTimeDoctorTargetSelectionUpdate({
      preview: next,
      selectedTargetTaskId: taskId,
      searchIndex,
    });
    const person = newResources.find((r) => r.id === resourceId)?.matchedResourceId ?? resourceId;
    const reason = !target
      ? "Задача недоступна"
      : taskId && !sameData(target.taskPassportsSnapshot[taskId], draft.passports[taskId])
        ? "Изменились задача, график или часы"
        : !sameData(row.previous, current.sourceRows?.[0]?.timeTracker?.previous)
          ? "Изменился прошлый факт"
          : row.resourceId !== resourceId
            ? "Другое сопоставление сотрудника"
            : stalePeople.has(person)
              ? "Изменились сотрудник или ставка"
              : "";
    if (!target || reason) {
      invalid.set(decision.id, reason);
      if (taskId) staleTasks.add(taskId);
      return { ...decision, include: row.selection.include, collisionPolicy: null };
    }
    next.taskPassportsSnapshot = target.taskPassportsSnapshot;
    if (row.pinned) pinned.add(current.id);
    if (draft.answers.cuts.includes(row.id)) validCuts.push(current.id);
    return { ...decision, ...row.selection };
  });
  const a = draft.answers;
  const answers = {
    ...a,
    recheck: { ...a.recheck, ...Object.fromEntries(invalid) },
    cuts: validCuts,
    adjust: a.adjust.filter((id) => !staleTasks.has(id)),
    zero: a.zero.filter((id) => !stalePeople.has(id)),
    teams: Object.fromEntries(Object.entries(a.teams).filter(([id]) => !staleTasks.has(id))),
    rates: Object.fromEntries(Object.entries(a.rates).filter(([id]) => !stalePeople.has(id))),
  };
  const resolutions = Object.fromEntries(
    Object.entries(draft.resolutions).filter(([key]) => ![...staleTasks].some((id) => key.includes(id))),
  );
  return { next, answers, pinned, resolutions, invalidated: invalid.size, invalid: Object.fromEntries(invalid) };
}
