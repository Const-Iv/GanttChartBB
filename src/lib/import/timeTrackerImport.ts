import trackerCore from "../../../backend/src/timeTrackerImport";
import trackerValidation from "../../../backend/src/timeTrackerImportValidation";
import { getPersonIdentityNames } from "@/lib/nameMatch";
import { normalizeImportLookupKey } from "./columnResolver";
import { buildTimeDoctorTitleMatchKeys, matchTimeDoctorTitleRule } from "./timeDoctorTitleRules";
import { buildTimeDoctorImportChanges, type TimeDoctorImportDomainState } from "./projectImportRollback";
import { createTimeDoctorImportHistoryEntry } from "./projectImportHistory";
import { buildSha256Hex } from "./sourceHash";
import type { TimeTrackerReport, TimeTrackerRow } from "@/lib/timeTrackerConnection";
import type { AdministrativeWorkloadCategory, AdministrativeWorkloadFact, ActualWorkSourceRef, Group, ProjectImportHistoryEntry, Resource, ResourceCalendar, ResourceLoadEntry, ResourceRateEntry, Task, TaskAssignment, TimeDoctorImportReceiptSummary, TimeDoctorImportRowReceipt } from "@/lib/types";
import type { ProjectChangesInput } from "@/lib/api";

export type TimeTrackerDomainState = TimeDoctorImportDomainState;
export type TimeTrackerAttempt = { changeId: string; entryId: string; createdAt: number; importedAt: Date };
export type TimeTrackerSnapshot = { domain: TimeTrackerDomainState; projectRevision: number; attempt: TimeTrackerAttempt };
export type TimeTrackerGroup = {
  id: string; groupId: string; memberId: string; taskId: string; memberName: string; memberEmail: string; taskName: string;
  rows: TimeTrackerRow[]; currentSeconds: number; previousSeconds: number;
  existingLocations: Array<{ taskId: string | null; resourceId: string; dateKey: string; category?: AdministrativeWorkloadCategory; sourceRowId: string; seconds: number }>;
};
export type TimeTrackerResolvedGroup = TimeTrackerGroup & { included: boolean; conflicts: string[]; deltaSeconds: number };
export type TimeTrackerDraft = {
  members: Record<string, { resourceId: string; firstName: string; lastName: string; hourlyRate: number }>;
  groups: Record<string, { include: boolean; targetTaskId: string; administrativeCategory?: AdministrativeWorkloadCategory; newTaskName: string }>;
};
export type TimeTrackerReceiptSummary = TimeDoctorImportReceiptSummary & { removedRowCount: number; deltaSeconds: number; timeTrackerScope: { companyId: string; projectId: string; from: string; to: string; timezone: string } };
export type TimeTrackerReceipt = TimeDoctorImportRowReceipt & { previousSeconds: number; deltaSeconds: number };
type Mapping = { groupId: string; include: boolean; resourceId: string; targetTaskId: string | null; administrativeCategory?: AdministrativeWorkloadCategory };
type Reconciled = { assignments: TaskAssignment[]; administrativeWorkloadFacts: AdministrativeWorkloadFact[]; groups: TimeTrackerResolvedGroup[]; receipts: TimeTrackerReceipt[]; receiptSummary: TimeTrackerReceiptSummary; deltaSeconds: number; changed: boolean };
export type TimeTrackerPreview = Omit<Reconciled, "assignments" | "administrativeWorkloadFacts"> & { domainAfter: TimeTrackerDomainState; deltaAmount: number; newResourceCount: number; newTaskCount: number; changes: ProjectChangesInput["changes"]; entry: ProjectImportHistoryEntry | null };
const collect = trackerCore.collectTimeTrackerGroups as unknown as (input: { report: TimeTrackerReport; assignments: readonly TaskAssignment[]; administrativeWorkloadFacts: readonly AdministrativeWorkloadFact[] }) => TimeTrackerGroup[];
const reconcile = trackerCore.reconcileTimeTrackerImport as unknown as (input: { report: TimeTrackerReport; assignments: readonly TaskAssignment[]; administrativeWorkloadFacts: readonly AdministrativeWorkloadFact[]; mappings: Mapping[]; sourceHash: string; importedAt: string; batchId: string; taskIds: string[]; resourceIds: string[] }) => Reconciled;
type DeltaState = TimeTrackerDomainState & { tasksData: readonly Task[] };
export const getTimeTrackerImportDelta = trackerValidation.getTimeTrackerImportDelta as unknown as (input: { beforeState: DeltaState; afterState: DeltaState }) => { deltaSeconds: number; deltaAmount: number };
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 4096 && !/[\p{Cc}\p{Cf}]/u.test(value);
const validAttempt = (attempt: TimeTrackerAttempt) => text(attempt.changeId) && text(attempt.entryId) && Number.isFinite(attempt.createdAt) && attempt.importedAt instanceof Date && Number.isFinite(attempt.importedAt.getTime());
const invalid = () => new Error("Проверьте данные предпросмотра Time Tracker.");
const key = (value: string) => normalizeImportLookupKey(value).replace(/ё/g, "е");
const insert = (index: Map<string, Set<string>>, name: string, id: string) => {
  const normalized = key(name);
  if (!normalized) return;
  if (!index.has(normalized)) index.set(normalized, new Set());
  index.get(normalized)!.add(id);
};
const stripMemberSuffix = (title: string, names: string[]) => {
  const trimmed = title.trim();
  for (const name of names.filter(Boolean)) for (const suffix of [` - ${name}`, ` — ${name}`, ` (${name})`]) {
    if (trimmed.toLowerCase().endsWith(suffix.toLowerCase()) && trimmed.length > suffix.length) return trimmed.slice(0, -suffix.length).trim();
  }
  return trimmed;
};
const taskName = (group: TimeTrackerGroup) => {
  const title = stripMemberSuffix(group.taskName, [group.memberName, group.memberEmail]);
  return matchTimeDoctorTitleRule(title)?.canonicalTaskName || title;
};
const administrative = (name: string): AdministrativeWorkloadCategory | undefined => {
  const normalized = key(name);
  if (["daily", "дейли", "дэйли"].includes(normalized)) return "daily";
  if (["weekly", "викли", "еженедельная", "еженедельный", "еженедельное"].includes(normalized)) return "weekly";
  return undefined;
};
const previousMappings = (report: TimeTrackerReport, domain: TimeTrackerDomainState) => {
  const members = new Map<string, Set<string>>();
  const groups = new Map<string, Map<string, { resourceId: string; taskId: string | null; category?: AdministrativeWorkloadCategory }>>();
  const add = (refs: readonly ActualWorkSourceRef[], resourceId: string, taskId: string | null, category?: AdministrativeWorkloadCategory) => {
    for (const ref of refs) {
      if (ref.source !== "time-tracker" || ref.sourceCompanyId !== report.companyId || ref.sourceProjectId !== report.projectId) continue;
      const memberId = ref.sourceMemberId!;
      const groupId = trackerCore.timeTrackerGroupId(memberId, ref.sourceTaskId) as string;
      if (!members.has(memberId)) members.set(memberId, new Set());
      members.get(memberId)!.add(resourceId);
      if (!groups.has(groupId)) groups.set(groupId, new Map());
      groups.get(groupId)!.set(JSON.stringify([resourceId, taskId, category || null]), { resourceId, taskId, ...(category ? { category } : {}) });
    }
  };
  for (const assignment of domain.assignments) for (const refs of Object.values(assignment.actualProvenance || {})) add(refs, assignment.resourceId, assignment.taskId);
  for (const fact of domain.administrativeWorkloadFacts) add(fact.provenance || [], fact.resourceId, null, fact.category);
  return { members, groups };
};

export const createTimeTrackerDraft = ({ report, domain, attempt }: { report: TimeTrackerReport; domain: TimeTrackerDomainState; attempt: TimeTrackerAttempt }): { groups: TimeTrackerGroup[]; draft: TimeTrackerDraft } => {
  if (!validAttempt(attempt)) throw invalid();
  const groups = collect({ report, assignments: domain.assignments, administrativeWorkloadFacts: domain.administrativeWorkloadFacts });
  const previous = previousMappings(report, domain);
  const resourceById = new Map(domain.resources.map(resource => [resource.id, resource]));
  const taskById = new Map(domain.tasks.filter(task => !task.isParent).map(task => [task.id, task]));
  const names = new Map<string, Set<string>>();
  for (const resource of domain.resources) for (const name of getPersonIdentityNames(resource)) insert(names, name, resource.id);
  const taskKeys = new Map<string, Set<string>>();
  const taskResources = new Map<string, Set<string>>();
  for (const task of taskById.values()) {
    for (const titleKey of buildTimeDoctorTitleMatchKeys(task.name)) insert(taskKeys, titleKey, task.id);
    taskResources.set(task.id, new Set(task.assignedResources || []));
  }
  for (const assignment of domain.assignments) taskResources.get(assignment.taskId)?.add(assignment.resourceId);
  const draft: TimeTrackerDraft = { members: Object.create(null) as TimeTrackerDraft["members"], groups: Object.create(null) as TimeTrackerDraft["groups"] };
  for (const group of groups) {
    if (draft.members[group.memberId]) continue;
    const old = previous.members.get(group.memberId);
    const matches = new Set([...(names.get(key(group.memberName)) || []), ...(names.get(key(group.memberEmail)) || [])]);
    const matched = old ? (old.size === 1 ? [...old][0] : "") : matches.size === 1 ? [...matches][0] : matches.size > 1 ? "" : "new";
    const resource = resourceById.get(matched);
    const parts = group.memberName.trim().split(/\s+/);
    draft.members[group.memberId] = { resourceId: matched !== "new" && matched !== "" && !resource ? "" : matched, firstName: resource?.firstName || parts[0] || "", lastName: resource?.lastName || parts.slice(1).join(" "), hourlyRate: resource?.hourlyRate || 0 };
  }
  for (const group of groups) {
    const old = previous.groups.get(group.id);
    const name = taskName(group);
    const category = administrative(name);
    let targetTaskId = "";
    let administrativeCategory: AdministrativeWorkloadCategory | undefined;
    if (old) {
      if (old.size === 1) {
        const location = [...old.values()][0];
        if (location.taskId === null) administrativeCategory = location.category;
        else if (taskById.has(location.taskId)) targetTaskId = location.taskId;
      }
    } else if (category) administrativeCategory = category;
    else {
      const candidates = new Set<string>();
      const cleanTitle = stripMemberSuffix(group.taskName, [group.memberName, group.memberEmail]);
      for (const titleKey of buildTimeDoctorTitleMatchKeys(cleanTitle)) for (const id of taskKeys.get(key(titleKey)) || []) candidates.add(id);
      const resourceId = draft.members[group.memberId].resourceId;
      const scoped = [...candidates].filter(id => taskResources.get(id)?.has(resourceId));
      targetTaskId = scoped.length === 1 ? scoped[0] : scoped.length > 1 ? "" : candidates.size === 1 ? [...candidates][0] : candidates.size > 1 ? "" : "new";
    }
    draft.groups[group.id] = { include: true, targetTaskId, ...(administrativeCategory ? { administrativeCategory } : {}), newTaskName: name };
  }
  return { groups, draft };
};

export const buildTimeTrackerPreview = ({ report, domain, attempt, draft, sourceHash }: { report: TimeTrackerReport; domain: TimeTrackerDomainState; attempt: TimeTrackerAttempt; draft: TimeTrackerDraft; sourceHash: string }): TimeTrackerPreview => {
  if (!validAttempt(attempt) || !text(sourceHash)) throw invalid();
  const groups = collect({ report, assignments: domain.assignments, administrativeWorkloadFacts: domain.administrativeWorkloadFacts });
  const resourceById = new Map(domain.resources.map(resource => [resource.id, resource]));
  const taskById = new Map(domain.tasks.map(task => [task.id, task]));
  const newResources: Resource[] = [];
  const newRates: ResourceRateEntry[] = [];
  const newLoads: ResourceLoadEntry[] = [];
  const newCalendars: ResourceCalendar[] = [];
  const newTasks: Task[] = [];
  const resourceForMember = new Map<string, string>();
  const aliasesForMember = new Map<string, Set<string>>();
  for (const group of groups) {
    if (!aliasesForMember.has(group.memberId)) aliasesForMember.set(group.memberId, new Set());
    aliasesForMember.get(group.memberId)!.add(group.memberName);
    if (group.memberEmail) aliasesForMember.get(group.memberId)!.add(group.memberEmail);
  }
  const additionalAssignees = new Map<string, Set<string>>();
  const issues = new Map<string, string[]>();
  const issue = (id: string, message: string) => { if (!issues.has(id)) issues.set(id, []); issues.get(id)!.push(message); };
  const effectiveDate = new Date(`${report.from}T12:00:00.000Z`);
  const importGroupId = `tt-group:${attempt.entryId}`;
  const mappings: Mapping[] = [];
  let order = domain.tasks.reduce((max, task) => Math.max(max, task.order), -1) + 1;
  for (const group of groups) {
    const choice = draft.groups[group.id];
    const member = draft.members[group.memberId];
    const mapping: Mapping = { groupId: group.id, include: choice?.include !== false, resourceId: "", targetTaskId: "" };
    mappings.push(mapping);
    if (!mapping.include) continue;
    if (!choice || !member) { issue(group.id, "Выберите сотрудника и назначение для группы."); continue; }
    let resourceId = member.resourceId;
    if (resourceId === "new" && group.currentSeconds > 0) {
      if (!text(member.firstName) || typeof member.lastName !== "string" || member.lastName.length > 4096 || /[\p{Cc}\p{Cf}]/u.test(member.lastName) || !Number.isFinite(member.hourlyRate) || member.hourlyRate < 0) issue(group.id, "Укажите имя нового сотрудника и ставку не ниже нуля.");
      else {
        resourceId = resourceForMember.get(group.memberId) || `tt-resource:${JSON.stringify([attempt.entryId, group.memberId])}`;
        if (!resourceForMember.has(group.memberId)) {
          if (resourceById.has(resourceId)) issue(group.id, "Идентификатор нового сотрудника уже занят. Обновите сопоставление.");
          else {
            const aliases = aliasesForMember.get(group.memberId)!;
            const resource: Resource = { id: resourceId, firstName: member.firstName.trim(), lastName: member.lastName.trim(), aliases: [...aliases], roleId: null, color: "#ffd200", maxUnits: 40, hourlyRate: member.hourlyRate, isActive: true };
            newResources.push(resource); resourceById.set(resourceId, resource); resourceForMember.set(group.memberId, resourceId);
            newRates.push({ id: `tt-rate:${JSON.stringify([attempt.entryId, group.memberId])}`, resourceId, effectiveDate, hourlyRate: member.hourlyRate });
            newLoads.push({ id: `tt-load:${JSON.stringify([attempt.entryId, group.memberId])}`, resourceId, effectiveDate, maxUnits: 40 });
            newCalendars.push({ resourceId, workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] });
          }
        }
      }
    }
    if (!resourceById.has(resourceId)) issue(group.id, group.currentSeconds === 0 ? "Для удаления выберите прежнего сотрудника. Новые сотрудники здесь не создаются." : "Выберите существующего сотрудника или подтвердите создание нового.");
    mapping.resourceId = issues.has(group.id) ? "" : resourceId;
    if (choice.administrativeCategory !== undefined) {
      if (!["daily", "weekly", "other"].includes(choice.administrativeCategory) || choice.targetTaskId !== "") issue(group.id, "Выберите одну задачу или одну категорию административной работы.");
      else { mapping.targetTaskId = null; mapping.administrativeCategory = choice.administrativeCategory; }
    } else if (choice.targetTaskId === "new" && group.currentSeconds > 0) {
      if (!text(choice.newTaskName) || !mapping.resourceId || domain.groups.some(item => item.id === importGroupId)) issue(group.id, "Укажите название новой задачи и сотрудника или обновите сопоставление.");
      else {
        const id = `tt-task:${JSON.stringify([attempt.entryId, group.id])}`;
        if (taskById.has(id)) issue(group.id, "Идентификатор новой задачи уже занят. Обновите сопоставление.");
        else {
          const earliest = group.rows.reduce((date, item) => item.date < date ? item.date : date, group.rows[0].date);
          const task: Task = { id, name: choice.newTaskName.trim(), startDate: new Date(`${earliest}T12:00:00.000Z`), duration: 1, dependencies: [], status: "in-progress", groupId: importGroupId, parentId: null, isParent: false, isMilestone: false, isCollapsed: false, level: 0, order: order++, taskTypeId: null, work: 0, progress: 0, assignedResources: [mapping.resourceId], constraintType: "ASAP", constraintDate: null, actualStart: null, actualFinish: null, breakDates: [], manualWorkingDates: [], segments: [] };
          newTasks.push(task); taskById.set(id, task); mapping.targetTaskId = id;
        }
      }
    } else if (!taskById.has(choice.targetTaskId) || taskById.get(choice.targetTaskId)!.isParent) issue(group.id, group.currentSeconds === 0 ? "Для удаления выберите прежнюю задачу или административную категорию." : "Выберите существующую задачу или подтвердите создание новой.");
    else mapping.targetTaskId = choice.targetTaskId;
    if (issues.has(group.id)) { mapping.resourceId = ""; continue; }
    if (mapping.targetTaskId !== null && group.currentSeconds > 0) {
      if (!additionalAssignees.has(mapping.targetTaskId)) additionalAssignees.set(mapping.targetTaskId, new Set());
      additionalAssignees.get(mapping.targetTaskId)!.add(mapping.resourceId);
    }
  }
  const result = reconcile({ report, assignments: domain.assignments, administrativeWorkloadFacts: domain.administrativeWorkloadFacts, mappings, sourceHash, importedAt: attempt.importedAt.toISOString(), batchId: attempt.entryId, taskIds: [...taskById.keys()], resourceIds: [...resourceById.keys()] });
  for (const group of result.groups) group.conflicts.push(...(issues.get(group.id) || []));
  const blocked = result.groups.some(group => group.included && group.conflicts.length > 0);
  if (blocked || !result.changed) return { domainAfter: domain, groups: result.groups, receipts: result.receipts, receiptSummary: result.receiptSummary, deltaSeconds: 0, deltaAmount: 0, changed: false, newResourceCount: 0, newTaskCount: 0, changes: {}, entry: null };
  const tasks = domain.tasks.map(task => {
    const added = additionalAssignees.get(task.id);
    if (!added) return task;
    const assignedResources = [...new Set([...(task.assignedResources || []), ...added])];
    return assignedResources.length === (task.assignedResources || []).length ? task : { ...task, assignedResources };
  });
  const newGroup: Group | null = newTasks.length ? { id: importGroupId, name: `Time Tracker — ${report.projectName}`, color: "#ffd200", isCollapsed: false, order: domain.groups.reduce((max, group) => Math.max(max, group.order), -1) + 1 } : null;
  const domainAfter: TimeTrackerDomainState = { tasks: [...tasks, ...newTasks], groups: newGroup ? [...domain.groups, newGroup] : domain.groups, resources: newResources.length ? [...domain.resources, ...newResources] : domain.resources, resourceRates: newRates.length ? [...domain.resourceRates, ...newRates] : domain.resourceRates, resourceLoads: newLoads.length ? [...domain.resourceLoads, ...newLoads] : domain.resourceLoads, resourceCalendars: newCalendars.length ? [...domain.resourceCalendars, ...newCalendars] : domain.resourceCalendars, assignments: result.assignments, administrativeWorkloadFacts: result.administrativeWorkloadFacts };
  const delta = getTimeTrackerImportDelta({ beforeState: { ...domain, tasksData: domain.tasks }, afterState: { ...domainAfter, tasksData: domainAfter.tasks } });
  const entry = { ...createTimeDoctorImportHistoryEntry({ id: attempt.entryId, importedAt: attempt.importedAt, sourceHash, sourceFileName: `time-tracker-api_${report.from}_${report.to}.json`, previewHours: delta.deltaSeconds / 3600, actualHours: delta.deltaSeconds / 3600, previewAccruedAmount: delta.deltaAmount, actualAccruedAmount: delta.deltaAmount, rowReceipts: result.receipts, receiptSummary: result.receiptSummary }), kind: "time-tracker" as const };
  return { domainAfter, groups: result.groups, receipts: result.receipts, receiptSummary: result.receiptSummary, ...delta, changed: true, newResourceCount: newResources.length, newTaskCount: newTasks.length, changes: buildTimeDoctorImportChanges({ before: domain, after: domainAfter }), entry };
};

export const buildTimeTrackerSourceHash = (report: TimeTrackerReport) => buildSha256Hex(JSON.stringify(report));
