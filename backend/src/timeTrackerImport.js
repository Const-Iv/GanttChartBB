const { companyDayBounds } = require("./timeTrackerApi");
const { formatProjectDateKey, parseProjectDateKey, isProjectDateKey } = require("./lib/projectTimeZone");

class TimeTrackerImportError extends Error {
  constructor(code = "invalid_time_tracker_import", message = "Данные импорта Time Tracker повреждены или неполны.") {
    super(message);
    this.name = "TimeTrackerImportError";
    this.code = code;
    this.status = 400;
  }
}
const fail = () => { throw new TimeTrackerImportError(); };
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.length > 0 && value.length <= 4096 && value.trim() === value && !/[\p{Cc}\p{Cf}]/u.test(value);
const timestamp = value => text(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const seconds = value => Number.isSafeInteger(value) && value >= 0;
const positive = value => seconds(value) && value > 0;
const sum = values => {
  let total = 0;
  for (const value of values) { if (!seconds(value) || !Number.isSafeInteger(total += value)) fail(); }
  return total;
};
const round8 = value => Math.round((value + Number.EPSILON) * 1e8) / 1e8;
const hours = value => round8(value / 3600);
const timeTrackerGroupId = (memberId, taskId) => JSON.stringify([memberId, taskId]);
const timeTrackerSourceRowId = ({ companyId, projectId, memberId, taskId, date }) => `time-tracker:${JSON.stringify([companyId, projectId, memberId, taskId, date])}`;
const cellKey = ({ taskId, resourceId, dateKey, category }) => JSON.stringify([taskId, resourceId, dateKey, category || null]);
const segmentKey = (companyId, id) => JSON.stringify([companyId, id]);
const location = cell => ({ taskId: cell.taskId, resourceId: cell.resourceId, dateKey: cell.dateKey, ...(cell.category ? { category: cell.category } : {}) });
const dateKey = value => {
  if (typeof value === "string" && isProjectDateKey(value)) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) fail();
  const result = formatProjectDateKey(value);
  if (!isProjectDateKey(result)) fail();
  return result;
};

const createValidator = () => {
  const days = new Map();
  const dayBounds = (date, timezone) => {
    const key = JSON.stringify([date, timezone]);
    if (!days.has(key)) {
      try { days.set(key, companyDayBounds({ from: date, to: date, timezone })); } catch { fail(); }
    }
    return days.get(key);
  };
  const slices = (ref, date) => {
    if (![ref.sourceCompanyId, ref.sourceProjectId, ref.sourceTimezone, ref.sourceMemberId, ref.sourceTaskId, ref.sourceMemberName, ref.sourceTaskName].every(text) || !positive(ref.seconds) || !Array.isArray(ref.sourceSlices) || ref.sourceSlices.length === 0) fail();
    if (ref.sourceRowId !== timeTrackerSourceRowId({ companyId: ref.sourceCompanyId, projectId: ref.sourceProjectId, memberId: ref.sourceMemberId, taskId: ref.sourceTaskId, date })) fail();
    const bounds = dayBounds(date, ref.sourceTimezone);
    const seen = new Set();
    const canonical = new Map();
    for (const slice of ref.sourceSlices) {
      if (!object(slice) || !text(slice.id) || !text(slice.sourceId) || seen.has(slice.id) || !Number.isSafeInteger(slice.originalStartSec) || !Number.isSafeInteger(slice.originalEndSec) || slice.originalStartSec < -62135596800 || slice.originalEndSec > 253402300799 || slice.originalStartSec >= slice.originalEndSec || !Number.isSafeInteger(slice.startSec) || !Number.isSafeInteger(slice.endSec) || slice.startSec !== Math.max(slice.originalStartSec, bounds.startSec) || slice.endSec !== Math.min(slice.originalEndSec, bounds.endSec) || !positive(slice.seconds) || slice.seconds !== slice.endSec - slice.startSec || !["tracked", "manual", "restored"].includes(slice.timeSource) || !["windows", "macos", "linux", "android", "ios", "web_manual"].includes(slice.platformOrigin) || (slice.revision !== undefined && !seconds(slice.revision))) fail();
      seen.add(slice.id);
      canonical.set(slice.id, JSON.stringify([slice.id, slice.sourceId, slice.startSec, slice.endSec, slice.originalStartSec, slice.originalEndSec, slice.seconds, slice.timeSource, slice.platformOrigin, slice.revision ?? null]));
    }
    if (sum(ref.sourceSlices.map(slice => slice.seconds)) !== ref.seconds) fail();
    return { scope: JSON.stringify([ref.sourceCompanyId, ref.sourceProjectId, ref.sourceTimezone, ref.sourceMemberId, ref.sourceTaskId, ref.seconds]), slices: canonical };
  };
  return { slices };
};
const sameCanonical = (left, right) => left.scope === right.scope && left.slices.size === right.slices.size && Array.from(left.slices).every(([id, value]) => right.slices.get(id) === value);

const segmentMetadata = (ref, slice) => JSON.stringify([ref.sourceProjectId, ref.sourceTimezone, ref.sourceMemberId, ref.sourceTaskId, slice.sourceId, slice.originalStartSec, slice.originalEndSec, slice.timeSource, slice.platformOrigin, slice.revision ?? null]);
const indexSegments = entries => {
  const result = new Map();
  for (const entry of entries) {
    for (const slice of entry.ref.sourceSlices) {
      const key = segmentKey(entry.ref.sourceCompanyId, slice.id);
      let item = result.get(key);
      const metadata = segmentMetadata(entry.ref, slice);
      if (!item) { item = { metadata, dates: new Set(), entries: [] }; result.set(key, item); }
      if (item.metadata !== metadata || item.dates.has(entry.date)) fail();
      item.dates.add(entry.date);
      item.entries.push(entry);
    }
  }
  return result;
};

const prepare = ({ report, assignments, administrativeWorkloadFacts = [] }) => {
  if (!object(report) || report.source !== "time-tracker" || report.complete !== true || ![report.companyId, report.companyTimezone, report.projectId, report.projectName].every(text) || !seconds(report.countedSeconds) || !Array.isArray(report.rows) || !Array.isArray(assignments) || !Array.isArray(administrativeWorkloadFacts)) fail();
  try { if (report.from > report.to) fail(); companyDayBounds({ from: report.from, to: report.from, timezone: report.companyTimezone }); companyDayBounds({ from: report.to, to: report.to, timezone: report.companyTimezone }); } catch { fail(); }
  const validator = createValidator();
  const incoming = [];
  const rowIds = new Set();
  for (const row of report.rows) {
    if (!object(row) || row.projectId !== report.projectId || ![row.projectName, row.memberId, row.memberName, row.memberEmail, row.taskId, row.taskName].every(text) || !isProjectDateKey(row.date) || row.date < report.from || row.date > report.to) fail();
    const ref = { source: "time-tracker", sourceCompanyId: report.companyId, sourceProjectId: report.projectId, sourceTimezone: report.companyTimezone, sourceMemberId: row.memberId, sourceTaskId: row.taskId, sourceMemberName: row.memberName, sourceTaskName: row.taskName, sourceSlices: row.sources, sourceRowId: timeTrackerSourceRowId({ companyId: report.companyId, projectId: report.projectId, memberId: row.memberId, taskId: row.taskId, date: row.date }), seconds: row.seconds };
    const canonical = validator.slices(ref, row.date);
    if (rowIds.has(ref.sourceRowId)) fail();
    rowIds.add(ref.sourceRowId);
    incoming.push({ ref, row, date: row.date, canonical, groupId: timeTrackerGroupId(row.memberId, row.taskId) });
  }
  if (sum(incoming.map(item => item.ref.seconds)) !== report.countedSeconds) fail();
  const incomingSegments = indexSegments(incoming);
  const cells = new Map();
  const assignmentByPair = new Map();
  const assignmentStats = new Map();
  const old = [];
  const allSourceRows = new Map();
  const addCell = cell => {
    const key = cellKey(cell);
    if (cells.has(key) || !Array.isArray(cell.refs)) fail();
    cell.key = key;
    cells.set(key, cell);
    for (const ref of cell.refs) {
      if (!object(ref)) continue;
      const existing = allSourceRows.get(ref.sourceRowId);
      if (typeof ref.sourceRowId === "string" && ref.sourceRowId.length) {
        if (ref.sourceRowId.startsWith("time-tracker:") && ref.source !== "time-tracker") fail();
        if (existing && (ref.source === "time-tracker" || existing.ref.source === "time-tracker")) fail();
        allSourceRows.set(ref.sourceRowId, { ref, cell });
      }
      if (ref.source !== "time-tracker") continue;
      if (![ref.sourceFileName, ref.sourceHash, ref.batchId].every(text) || !timestamp(ref.importedAt) || !["append", "sum", "replace"].includes(ref.operation)) fail();
      const canonical = validator.slices(ref, cell.dateKey);
      old.push({ ref, cell, date: cell.dateKey, canonical, groupId: timeTrackerGroupId(ref.sourceMemberId, ref.sourceTaskId) });
    }
  };
  assignments.forEach((assignment, index) => {
    if (!object(assignment) || !text(assignment.taskId) || !text(assignment.resourceId) || !object(assignment.actualDaily ?? {}) || !object(assignment.actualProvenance ?? {})) fail();
    const pair = JSON.stringify([assignment.taskId, assignment.resourceId]);
    if (assignmentByPair.has(pair)) fail();
    assignmentByPair.set(pair, index);
    let fullyExplained = true;
    let provenanceSeconds = 0;
    let dailyHours = 0;
    const dates = new Set([...Object.keys(assignment.actualDaily || {}), ...Object.keys(assignment.actualProvenance || {})]);
    for (const date of dates) {
      if (!isProjectDateKey(date)) fail();
      const value = assignment.actualDaily?.[date] ?? 0;
      const refs = assignment.actualProvenance?.[date] ?? [];
      if (!Array.isArray(refs)) fail();
      const explained = refs.every(ref => object(ref) && positive(ref.seconds));
      const total = explained ? sum(refs.map(ref => ref.seconds)) : 0;
      fullyExplained = fullyExplained && Number.isFinite(value) && value >= 0 && explained && round8(value) === hours(total);
      provenanceSeconds += total;
      dailyHours += value;
      addCell({ kind: "assignment", assignmentIndex: index, taskId: assignment.taskId, resourceId: assignment.resourceId, dateKey: date, hours: value, refs });
    }
    if (!Number.isSafeInteger(provenanceSeconds)) fail();
    assignmentStats.set(index, { fullyExplained, provenanceSeconds, dailyHours, undated: !Number.isFinite(assignment.actualHours) || round8(assignment.actualHours) !== (fullyExplained ? hours(provenanceSeconds) : round8(dailyHours)) });
  });
  administrativeWorkloadFacts.forEach((fact, index) => {
    if (!object(fact) || !text(fact.id) || !text(fact.resourceId) || !["daily", "weekly", "other"].includes(fact.category)) fail();
    addCell({ kind: "admin", factIndex: index, taskId: null, resourceId: fact.resourceId, dateKey: dateKey(fact.date), category: fact.category, hours: fact.hours, refs: fact.provenance ?? [] });
  });
  const oldSegments = indexSegments(old);
  const scoped = old.filter(item => item.ref.sourceCompanyId === report.companyId && item.ref.sourceProjectId === report.projectId && item.date >= report.from && item.date <= report.to);
  const groups = new Map();
  const groupFor = entry => {
    let group = groups.get(entry.groupId);
    if (!group) {
      group = { id: entry.groupId, groupId: entry.groupId, memberId: entry.ref.sourceMemberId, taskId: entry.ref.sourceTaskId, memberName: entry.ref.sourceMemberName, memberEmail: entry.row?.memberEmail || "", taskName: entry.ref.sourceTaskName, rows: [], currentSeconds: 0, previousSeconds: 0, existingLocations: [] };
      groups.set(entry.groupId, group);
    }
    return group;
  };
  for (const entry of incoming) { const group = groupFor(entry); group.rows.push(entry.row); group.currentSeconds = sum([group.currentSeconds, entry.ref.seconds]); }
  for (const entry of scoped) { const group = groupFor(entry); group.previousSeconds = sum([group.previousSeconds, entry.ref.seconds]); group.existingLocations.push({ ...location(entry.cell), sourceRowId: entry.ref.sourceRowId, seconds: entry.ref.seconds }); }
  return { report, assignments, administrativeWorkloadFacts, incoming, incomingSegments, cells, old, oldSegments, scoped, groups, allSourceRows, assignmentByPair, assignmentStats };
};

const collectTimeTrackerGroups = input => Array.from(prepare(input).groups.values());

const reconcileTimeTrackerImport = input => {
  const state = prepare(input);
  const { report, assignments, administrativeWorkloadFacts, groups } = state;
  if (![input.sourceHash, input.batchId].every(text) || !timestamp(input.importedAt) || !Array.isArray(input.mappings)) fail();
  const taskIds = new Set(input.taskIds || []);
  const resourceIds = new Set(input.resourceIds || []);
  if (![...taskIds, ...resourceIds].every(text)) fail();
  const mappings = new Map();
  const conflictedMappings = new Set();
  for (const mapping of input.mappings) {
    if (!object(mapping) || !groups.has(mapping.groupId) || typeof mapping.include !== "boolean") fail();
    if (mappings.has(mapping.groupId)) conflictedMappings.add(mapping.groupId);
    mappings.set(mapping.groupId, mapping);
  }
  for (const group of groups.values()) {
    const mapping = mappings.get(group.id);
    group.included = mapping?.include !== false;
    group.conflicts = [];
    group.deltaSeconds = group.included ? group.currentSeconds - group.previousSeconds : 0;
    if (!group.included) continue;
    if (!mapping || conflictedMappings.has(group.id) || !resourceIds.has(mapping.resourceId) || (mapping.targetTaskId !== null && !taskIds.has(mapping.targetTaskId)) || (mapping.targetTaskId === null && !["daily", "weekly", "other"].includes(mapping.administrativeCategory))) group.conflicts.push("Укажите существующего сотрудника и задачу или категорию административной работы.");
  }
  const touch = new Map();
  const removals = new Set();
  const additions = [];
  const decisions = [];
  const oldById = new Map(state.scoped.map(entry => [entry.ref.sourceRowId, entry]));
  const currentIds = new Set(state.incoming.map(entry => entry.ref.sourceRowId));
  const cellChange = (cell, groupId) => {
    let change = touch.get(cell.key);
    if (!change) { change = { cell, remove: new Set(), add: [], groups: new Set() }; touch.set(cell.key, change); }
    change.groups.add(groupId);
    return change;
  };
  const destination = (mapping, date) => {
    const target = { taskId: mapping.targetTaskId, resourceId: mapping.resourceId, dateKey: date, ...(mapping.targetTaskId === null ? { category: mapping.administrativeCategory } : {}) };
    const key = cellKey(target);
    return state.cells.get(key) || { ...target, key, kind: mapping.targetTaskId === null ? "admin" : "assignment", assignmentIndex: state.assignmentByPair.get(JSON.stringify([target.taskId, target.resourceId])), hours: 0, refs: [] };
  };
  const remove = (entry, groupId) => { removals.add(entry.ref); cellChange(entry.cell, groupId).remove.add(entry.ref); };
  for (const entry of state.incoming) {
    const group = groups.get(entry.groupId);
    const previous = oldById.get(entry.ref.sourceRowId);
    const mapping = mappings.get(entry.groupId);
    if (!group.included || group.conflicts.length) { decisions.push({ entry, previous, group, operation: "skip", status: group.included ? "conflict" : "excluded" }); continue; }
    const cell = destination(mapping, entry.date);
    if (previous && previous.cell.key === cell.key && sameCanonical(previous.canonical, entry.canonical)) {
      decisions.push({ entry, previous, group, cell, operation: "skip", status: "duplicate" });
      continue;
    }
    const existing = state.allSourceRows.get(entry.ref.sourceRowId);
    if (existing && existing.ref.source !== "time-tracker") group.conflicts.push("Идентификатор строки уже занят другим источником факта.");
    if (previous) remove(previous, group.id);
    const ref = { ...entry.ref, sourceSlices: entry.ref.sourceSlices.map(slice => ({ ...slice })), sourceFileName: "Time Tracker API", sourceHash: input.sourceHash, batchId: input.batchId, importedAt: input.importedAt, operation: previous ? "replace" : "append" };
    cellChange(cell, group.id).add.push(ref);
    additions.push({ ...entry, ref, cell });
    decisions.push({ entry, previous, group, cell, operation: previous ? "replace" : "append", status: "applied" });
  }
  for (const entry of state.scoped) {
    const group = groups.get(entry.groupId);
    if (currentIds.has(entry.ref.sourceRowId) || !group.included) continue;
    if (group.conflicts.length) { decisions.push({ previous: entry, group, cell: entry.cell, operation: "skip", status: "conflict" }); continue; }
    remove(entry, group.id);
    decisions.push({ previous: entry, group, cell: entry.cell, operation: "remove", status: "applied" });
  }
  const conflict = (groupIds, reason) => { for (const id of groupIds) { const group = groups.get(id); if (group && !group.conflicts.includes(reason)) group.conflicts.push(reason); } };
  const remainingSegments = new Map();
  const hasRemaining = key => {
    if (!remainingSegments.has(key)) remainingSegments.set(key, state.oldSegments.get(key).entries.some(previous => !removals.has(previous.ref)));
    return remainingSegments.get(key);
  };
  for (const entry of additions) {
    for (const slice of entry.ref.sourceSlices) {
      const old = state.oldSegments.get(segmentKey(report.companyId, slice.id));
      if (!old) continue;
      const metadata = segmentMetadata(entry.ref, slice);
      if (old.metadata !== metadata && hasRemaining(segmentKey(report.companyId, slice.id))) conflict([entry.groupId], "Интервал изменился за границами выбранного периода или проекта. Загрузите более широкий период и обновите прежний проект.");
    }
  }
  const incomingSelectedSegments = new Map();
  for (const entry of state.incoming) if (groups.get(entry.groupId).included) for (const slice of entry.ref.sourceSlices) incomingSelectedSegments.set(segmentKey(report.companyId, slice.id), true);
  for (const entry of state.scoped) {
    if (!removals.has(entry.ref)) continue;
    for (const slice of entry.ref.sourceSlices) {
      const key = segmentKey(report.companyId, slice.id);
      if (!incomingSelectedSegments.has(key) && hasRemaining(key)) conflict([entry.groupId], "Исчезнувший интервал продолжается вне выбранного периода. Загрузите весь интервал перед удалением.");
    }
  }
  for (const change of touch.values()) {
    const { cell } = change;
    const own = cell.refs.every(ref => object(ref) && ref.source === "time-tracker" && ref.sourceCompanyId === report.companyId && ref.sourceProjectId === report.projectId && ref.sourceTimezone === report.companyTimezone && positive(ref.seconds));
    const explained = own && Number.isFinite(cell.hours) && cell.hours >= 0 && round8(cell.hours) === hours(sum(cell.refs.map(ref => ref.seconds)));
    if (!explained) conflict(change.groups, "В ячейке есть ручной, чужой или необъяснимый факт. Изменение заблокировано.");
    if (cell.kind === "assignment" && cell.assignmentIndex !== undefined && state.assignmentStats.get(cell.assignmentIndex).undated) conflict(change.groups, "У назначения есть факт без подтверждённого распределения по датам. Изменение заблокировано.");
  }
  const blocked = Array.from(groups.values()).some(group => group.included && group.conflicts.length > 0);
  if (!blocked) indexSegments([...state.old.filter(entry => !removals.has(entry.ref)), ...additions]);
  let nextAssignments = assignments;
  let nextAdmin = administrativeWorkloadFacts;
  if (!blocked && touch.size) {
    const clonedAssignments = new Map();
    const deletedAdmin = new Set();
    for (const { cell, remove, add } of touch.values()) {
      const refs = [...cell.refs.filter(ref => !remove.has(ref)), ...add];
      const total = sum(refs.map(ref => ref.seconds));
      if (cell.kind === "assignment") {
        if (nextAssignments === assignments) nextAssignments = assignments.slice();
        const pair = JSON.stringify([cell.taskId, cell.resourceId]);
        let assignment = clonedAssignments.get(pair);
        if (!assignment) {
          const index = state.assignmentByPair.get(pair);
          const original = index === undefined ? null : assignments[index];
          assignment = original ? { ...original, actualDaily: { ...original.actualDaily }, actualProvenance: { ...original.actualProvenance } } : { taskId: cell.taskId, resourceId: cell.resourceId, units: 0, actualHours: 0, actualDaily: {}, actualProvenance: {} };
          clonedAssignments.set(pair, assignment);
          if (index === undefined) nextAssignments.push(assignment); else nextAssignments[index] = assignment;
        }
        if (total) { assignment.actualDaily[cell.dateKey] = hours(total); assignment.actualProvenance[cell.dateKey] = refs; }
        else { delete assignment.actualDaily[cell.dateKey]; delete assignment.actualProvenance[cell.dateKey]; }
      } else if (total) {
        if (nextAdmin === administrativeWorkloadFacts) nextAdmin = administrativeWorkloadFacts.slice();
        const original = cell.factIndex === undefined ? null : administrativeWorkloadFacts[cell.factIndex];
        const fact = { ...(original || {}), id: original?.id || `admin-fact:${cell.resourceId}:${cell.dateKey}:${cell.category}`, resourceId: cell.resourceId, date: original?.date || parseProjectDateKey(cell.dateKey), category: cell.category, hours: hours(total), provenance: refs };
        if (cell.factIndex === undefined) nextAdmin.push(fact); else nextAdmin[cell.factIndex] = fact;
      } else if (cell.factIndex !== undefined) deletedAdmin.add(cell.factIndex);
    }
    if (deletedAdmin.size) nextAdmin = nextAdmin.filter((_, index) => !deletedAdmin.has(index));
    for (const assignment of clonedAssignments.values()) {
      let explained = true;
      let total = 0;
      let datedHours = 0;
      for (const [date, value] of Object.entries(assignment.actualDaily)) {
        const refs = assignment.actualProvenance[date] || [];
        const valid = refs.every(ref => object(ref) && positive(ref.seconds));
        const cellSeconds = valid ? sum(refs.map(ref => ref.seconds)) : 0;
        explained = explained && valid && round8(value) === hours(cellSeconds);
        total += cellSeconds;
        datedHours += value;
      }
      if (!Number.isSafeInteger(total)) fail();
      assignment.actualHours = explained ? hours(total) : round8(datedHours);
    }
  }
  const receipts = decisions.map((decision, index) => {
    const { entry, previous, group, cell } = decision;
    const isRemoval = decision.operation === "remove";
    const status = blocked && decision.status === "applied" ? "conflict" : decision.status;
    const operation = status === "applied" ? decision.operation : "skip";
    const current = entry?.ref.seconds || 0;
    const previousSeconds = previous?.ref.seconds || 0;
    const target = cell || previous?.cell;
    return { sourceRowId: entry?.ref.sourceRowId || previous.ref.sourceRowId, rowNumber: index + 1, taskId: target?.taskId ?? null, resourceId: target?.resourceId ?? mappings.get(group.id)?.resourceId ?? null, dateKey: entry?.date || previous.date, seconds: current, status, operation, previousSeconds, deltaSeconds: status === "applied" ? current - previousSeconds : 0, ...(previous ? { previous: location(previous.cell) } : {}), reason: status === "conflict" ? group.conflicts[0] || "Импорт целиком остановлен из-за конфликта другой включённой группы." : status === "excluded" ? "Группа исключена владельцем." : status === "duplicate" ? "Факт уже совпадает с источником." : isRemoval ? "Собственная запись отсутствует в полном отчёте." : null };
  });
  const receiptSummary = { sourceRowCount: receipts.length, appliedRowCount: 0, duplicateRowCount: 0, excludedRowCount: 0, blockedRowCount: 0, conflictRowCount: 0, removedRowCount: 0, sourceSeconds: report.countedSeconds, appliedSeconds: 0, deltaSeconds: 0, parity: "verified", timeTrackerScope: { companyId: report.companyId, projectId: report.projectId, from: report.from, to: report.to, timezone: report.companyTimezone } };
  for (const receipt of receipts) {
    receiptSummary[`${receipt.status}RowCount`] += 1;
    if (receipt.status === "applied") { receiptSummary.appliedSeconds += receipt.seconds; receiptSummary.deltaSeconds += receipt.deltaSeconds; if (receipt.operation === "remove") receiptSummary.removedRowCount += 1; }
    if (!Number.isSafeInteger(receiptSummary.deltaSeconds) || !Number.isSafeInteger(receiptSummary.appliedSeconds)) fail();
  }
  return { assignments: nextAssignments, administrativeWorkloadFacts: nextAdmin, groups: Array.from(groups.values()), receipts, receiptSummary, deltaSeconds: receiptSummary.deltaSeconds, changed: !blocked && touch.size > 0 };
};

module.exports = { TimeTrackerImportError, timeTrackerGroupId, timeTrackerSourceRowId, collectTimeTrackerGroups, reconcileTimeTrackerImport, createTimeTrackerRefValidator: createValidator, indexTimeTrackerSegments: indexSegments, timeTrackerHoursFromSeconds: hours };
