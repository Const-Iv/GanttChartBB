const { createTimeTrackerRefValidator, indexTimeTrackerSegments, timeTrackerHoursFromSeconds } = require("./timeTrackerImport");
const { companyDayBounds } = require("./timeTrackerApi");
const { createPeriodRateResolver } = require("./lib/periodPricing");
const { formatProjectDateKey, isProjectDateKey } = require("./lib/projectTimeZone");

const fail = () => { const error = new Error("Time Tracker import proof does not match the persisted transition."); error.code = "IMPORT_RECEIPT_INVALID"; throw error; };
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.length > 0 && value.trim() === value && !/[\p{Cc}\p{Cf}]/u.test(value);
const safe = value => Number.isSafeInteger(value) && value >= 0;
const round = (value, places) => Math.round((value + Number.EPSILON) * 10 ** places) / 10 ** places;
const stableValue = value => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stableValue);
  if (!object(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, stableValue(value[key])]));
};
const stableStringify = value => JSON.stringify(stableValue(value));
const equal = (left, right) => stableStringify(left) === stableStringify(right);
const omit = (value, keys) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
const keyFor = location => JSON.stringify([location.taskId, location.resourceId, location.dateKey, location.category || null]);
const referenceEqual = (left, right) => Boolean(left && right && left.cell.key === right.cell.key && equal(left.ref, right.ref));
const dateKey = value => {
  if (typeof value === "string" && isProjectDateKey(value)) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) fail();
  const date = formatProjectDateKey(value);
  if (!isProjectDateKey(date)) fail();
  return date;
};
const checkedSum = values => {
  let result = 0;
  for (const value of values) { if (!safe(value) || !Number.isSafeInteger(result += value)) fail(); }
  return result;
};

const indexState = state => {
  const validator = createTimeTrackerRefValidator();
  const refs = new Map();
  const allIds = new Map();
  const cells = new Map();
  const assignments = new Map();
  const add = cell => {
    cell.key = keyFor(cell);
    if (cells.has(cell.key) || !Array.isArray(cell.refs)) fail();
    cells.set(cell.key, cell);
    for (const ref of cell.refs) {
      const id = ref?.sourceRowId;
      if (text(id)) {
        const previous = allIds.get(id);
        if ((previous && (previous.source === "time-tracker" || ref.source === "time-tracker")) || (id.startsWith("time-tracker:") && ref.source !== "time-tracker")) fail();
        allIds.set(id, ref);
      }
      if (ref?.source !== "time-tracker") continue;
      if (![ref.sourceHash, ref.batchId, ref.sourceFileName, ref.importedAt].every(text) || !/^\d{4}-\d{2}-\d{2}T/.test(ref.importedAt) || !Number.isFinite(Date.parse(ref.importedAt)) || !["append", "sum", "replace"].includes(ref.operation)) fail();
      try { validator.slices(ref, cell.dateKey); } catch { fail(); }
      if (refs.has(id)) fail();
      refs.set(id, { ref, cell, date: cell.dateKey });
    }
  };
  for (const assignment of state.assignments || []) {
    const key = JSON.stringify([assignment.taskId, assignment.resourceId]);
    if (assignments.has(key) || !text(assignment.taskId) || !text(assignment.resourceId) || !object(assignment.actualDaily || {}) || !object(assignment.actualProvenance || {})) fail();
    assignments.set(key, assignment);
    for (const date of new Set([...Object.keys(assignment.actualDaily || {}), ...Object.keys(assignment.actualProvenance || {})])) {
      if (!isProjectDateKey(date)) fail();
      add({ taskId: assignment.taskId, resourceId: assignment.resourceId, dateKey: date, hours: assignment.actualDaily?.[date] ?? 0, refs: assignment.actualProvenance?.[date] ?? [], assignment });
    }
  }
  for (const fact of state.administrativeWorkloadFacts || []) {
    if (!text(fact.id) || !text(fact.resourceId) || !["daily", "weekly", "other"].includes(fact.category)) fail();
    add({ taskId: null, resourceId: fact.resourceId, dateKey: dateKey(fact.date), category: fact.category, hours: fact.hours, refs: fact.provenance ?? [], fact });
  }
  let segments;
  try { segments = indexTimeTrackerSegments(Array.from(refs.values())); } catch { fail(); }
  return { refs, cells, assignments, segments };
};
const differences = (before, after) => {
  const result = new Map();
  for (const id of new Set([...before.refs.keys(), ...after.refs.keys()])) {
    const old = before.refs.get(id);
    const next = after.refs.get(id);
    if (!referenceEqual(old, next)) result.set(id, { old, next });
  }
  return result;
};
const deltaFromIndexes = (beforeState, afterState, changes) => {
  const rateBefore = createPeriodRateResolver(beforeState);
  const rateAfter = createPeriodRateResolver(afterState);
  let deltaSeconds = 0;
  let amount = 0;
  for (const { old, next } of changes.values()) {
    for (const [entry, sign, resolver] of [[old, -1, rateBefore], [next, 1, rateAfter]]) {
      if (!entry) continue;
      const rate = resolver(entry.cell.resourceId, entry.cell.dateKey);
      if (rate === null) fail();
      deltaSeconds += sign * entry.ref.seconds;
      amount += sign * entry.ref.seconds / 3600 * rate;
      if (!Number.isSafeInteger(deltaSeconds) || !Number.isFinite(amount)) fail();
    }
  }
  return { deltaSeconds, deltaAmount: round(amount, 2) };
};
const getTimeTrackerImportDelta = ({ beforeState, afterState }) => deltaFromIndexes(beforeState, afterState, differences(indexState(beforeState), indexState(afterState)));

const assertTimeTrackerFactsPreserved = ({ beforeState, afterState }) => {
  const before = indexState(beforeState);
  const after = indexState(afterState);
  if (differences(before, after).size) fail();
  for (const entry of before.refs.values()) {
    const next = after.cells.get(entry.cell.key);
    if (!next || next.hours !== entry.cell.hours || !equal(next.refs, entry.cell.refs)) fail();
  }
};

const assignmentTotal = assignment => {
  let fullyExplained = true;
  let totalSeconds = 0;
  let daily = 0;
  for (const [date, value] of Object.entries(assignment.actualDaily || {})) {
    if (!Number.isFinite(value) || value < 0) fail();
    const refs = assignment.actualProvenance?.[date] || [];
    const valid = Array.isArray(refs) && refs.every(ref => safe(ref?.seconds) && ref.seconds > 0);
    const cellSeconds = valid ? checkedSum(refs.map(ref => ref.seconds)) : 0;
    fullyExplained = fullyExplained && valid && round(value, 8) === timeTrackerHoursFromSeconds(cellSeconds);
    totalSeconds += cellSeconds;
    daily += value;
  }
  if (!Number.isSafeInteger(totalSeconds)) fail();
  return fullyExplained ? timeTrackerHoursFromSeconds(totalSeconds) : round(daily, 8);
};

const assertDomainMaterialization = ({ beforeState, afterState, before, after, changedCells }) => {
  const usedResources = new Set(Array.from(after.refs.values()).map(entry => entry.cell.resourceId));
  const usedTasks = new Map();
  for (const entry of after.refs.values()) {
    if (entry.cell.taskId === null) continue;
    if (!usedTasks.has(entry.cell.taskId)) usedTasks.set(entry.cell.taskId, new Set());
    usedTasks.get(entry.cell.taskId).add(entry.cell.resourceId);
  }
  const index = (rows, key = "id") => {
    const result = new Map();
    for (const row of rows || []) { if (!text(row[key]) || result.has(row[key])) fail(); result.set(row[key], row); }
    return result;
  };
  const oldResources = index(beforeState.resources);
  const newResources = index(afterState.resources);
  for (const [id, resource] of oldResources) if (!equal(resource, newResources.get(id))) fail();
  for (const id of newResources.keys()) if (!oldResources.has(id) && !usedResources.has(id)) fail();
  for (const [section, key] of [["resourceRates", "id"], ["resourceLoads", "id"], ["resourceCalendars", "resourceId"]]) {
    const oldRows = index(beforeState[section], key);
    const newRows = index(afterState[section], key);
    for (const [id, row] of oldRows) if (!equal(row, newRows.get(id))) fail();
    for (const [id, row] of newRows) if (!oldRows.has(id) && (oldResources.has(row.resourceId) || !newResources.has(row.resourceId) || !usedResources.has(row.resourceId))) fail();
  }
  const oldTasks = index(beforeState.tasksData);
  const newTasks = index(afterState.tasksData);
  for (const [id, resources] of usedTasks) {
    if (!newTasks.has(id) || newTasks.get(id).isParent || Array.from(resources).some(resource => !newResources.has(resource))) fail();
  }
  if (Array.from(usedResources).some(resource => !newResources.has(resource))) fail();
  const newTaskGroups = new Set();
  for (const [id, task] of oldTasks) {
    const next = newTasks.get(id);
    if (!next || !equal(omit(task, ["status", "assignedResources"]), omit(next, ["status", "assignedResources"]))) fail();
    if (task.status !== next.status && !(task.status === "todo" && next.status === "in-progress" && usedTasks.has(id))) fail();
    const oldAssigned = task.assignedResources || [];
    const newAssigned = next.assignedResources || [];
    if (!Array.isArray(oldAssigned) || !Array.isArray(newAssigned) || new Set(newAssigned).size !== newAssigned.length || oldAssigned.some(resource => !newAssigned.includes(resource)) || newAssigned.some(resource => !oldAssigned.includes(resource) && !usedTasks.get(id)?.has(resource))) fail();
  }
  for (const [id, task] of newTasks) if (!oldTasks.has(id)) {
    if (task.isParent || !usedTasks.has(id) || (task.assignedResources || []).some(resource => !usedTasks.get(id).has(resource))) fail();
    newTaskGroups.add(task.groupId);
  }
  const oldGroups = index(beforeState.groups);
  const newGroups = index(afterState.groups);
  for (const [id, group] of oldGroups) if (!equal(group, newGroups.get(id))) fail();
  for (const id of newGroups.keys()) if (!oldGroups.has(id) && !newTaskGroups.has(id)) fail();
  for (const [id, task] of newTasks) if (!oldTasks.has(id) && !newGroups.has(task.groupId)) fail();
  for (const section of ["roles", "taskTypes", "workNorms", "epicTemplates", "administrativeWorkloadNorms", "resourcePayments", "serviceExpenses", "reportingPeriods"]) if (!equal(beforeState[section] || [], afterState[section] || [])) fail();
  const affectedAssignments = new Set();
  for (const key of changedCells) {
    const cell = before.cells.get(key) || after.cells.get(key);
    if (cell.taskId !== null) affectedAssignments.add(JSON.stringify([cell.taskId, cell.resourceId]));
  }
  for (const [key, assignment] of before.assignments) {
    const next = after.assignments.get(key);
    if (!next || !equal(omit(assignment, ["actualHours", "actualDaily", "actualProvenance"]), omit(next, ["actualHours", "actualDaily", "actualProvenance"]))) fail();
    if (affectedAssignments.has(key)) {
      if (round(assignment.actualHours, 8) !== assignmentTotal(assignment) || round(next.actualHours, 8) !== assignmentTotal(next)) fail();
    } else if (!equal(assignment, next)) fail();
  }
  for (const [key, assignment] of after.assignments) if (!before.assignments.has(key)) {
    if (assignment.units !== 0 || !usedTasks.get(assignment.taskId)?.has(assignment.resourceId) || round(assignment.actualHours, 8) !== assignmentTotal(assignment)) fail();
  }
};

const validateTimeTrackerImportTransition = ({ entry, beforeState, afterState }) => {
  const before = indexState(beforeState);
  const after = indexState(afterState);
  const changes = differences(before, after);
  const scope = entry?.receiptSummary?.timeTrackerScope;
  if (entry?.kind !== "time-tracker" || !object(scope) || ![scope.companyId, scope.projectId, scope.timezone].every(text) || !Array.isArray(entry.rowReceipts)) fail();
  try { if (scope.from > scope.to) fail(); companyDayBounds({ from: scope.from, to: scope.from, timezone: scope.timezone }); companyDayBounds({ from: scope.to, to: scope.to, timezone: scope.timezone }); } catch { fail(); }
  const inScope = item => item.ref.sourceCompanyId === scope.companyId && item.ref.sourceProjectId === scope.projectId && item.ref.sourceTimezone === scope.timezone && item.date >= scope.from && item.date <= scope.to;
  const counts = { sourceRowCount: 0, appliedRowCount: 0, duplicateRowCount: 0, excludedRowCount: 0, blockedRowCount: 0, conflictRowCount: 0, removedRowCount: 0, sourceSeconds: 0, appliedSeconds: 0, deltaSeconds: 0 };
  const covered = new Set();
  const seen = new Set();
  const changedCells = new Set();
  const review = entry?.receiptSummary?.timeTrackerReview?.version === 1
    ? require("./timeTrackerReviewProof") : null;
  for (const receipt of entry.rowReceipts) {
    if (!object(receipt) || !text(receipt.sourceRowId) || seen.has(receipt.sourceRowId) || !safe(receipt.seconds) || !safe(receipt.previousSeconds) || !Number.isSafeInteger(receipt.deltaSeconds) || !Number.isSafeInteger(receipt.rowNumber) || receipt.rowNumber <= 0 || !["applied", "duplicate", "excluded", "conflict", "blocked"].includes(receipt.status)) fail();
    seen.add(receipt.sourceRowId);
    let identity;
    try { identity = JSON.parse(receipt.sourceRowId.slice("time-tracker:".length)); } catch { fail(); }
    if (!receipt.sourceRowId.startsWith("time-tracker:") || !Array.isArray(identity) || identity.length !== 5 || identity[0] !== scope.companyId || identity[1] !== scope.projectId || identity[4] !== receipt.dateKey || !isProjectDateKey(receipt.dateKey) || receipt.dateKey < scope.from || receipt.dateKey > scope.to) fail();
    const old = before.refs.get(receipt.sourceRowId);
    const next = after.refs.get(receipt.sourceRowId);
    const previousSeconds = old?.ref.seconds || 0;
    if (receipt.previousSeconds !== previousSeconds || (old && (!receipt.previous || keyFor(receipt.previous) !== old.cell.key)) || (!old && receipt.previous !== undefined)) fail();
    counts.sourceRowCount += 1;
    counts[`${receipt.status}RowCount`] += 1;
    counts.sourceSeconds = checkedSum([counts.sourceSeconds, receipt.seconds]);
    if (receipt.status !== "applied") {
      if (changes.has(receipt.sourceRowId) || receipt.operation !== "skip" || receipt.deltaSeconds !== 0) fail();
      if (receipt.status === "duplicate" && (!referenceEqual(old, next) || next.ref.seconds !== receipt.seconds || keyFor({ ...receipt, category: next.cell.category }) !== next.cell.key)) fail();
      continue;
    }
    if (!changes.has(receipt.sourceRowId) || (old && !inScope(old)) || (next && !inScope(next))) fail();
    if (receipt.operation === "append") { if (old || !next || receipt.seconds <= 0) fail(); }
    else if (receipt.operation === "replace") { if (!old || !next || receipt.seconds <= 0) fail(); }
    else if (receipt.operation === "remove") { if (!old || next || receipt.seconds !== 0) fail(); counts.removedRowCount += 1; }
    else fail();
    const target = next || old;
    if (receipt.seconds !== (next?.ref.seconds || 0) || keyFor({ ...receipt, category: target.cell.category }) !== target.cell.key || receipt.deltaSeconds !== receipt.seconds - previousSeconds) fail();
    covered.add(receipt.sourceRowId);
    if (old) changedCells.add(old.cell.key);
    if (next) changedCells.add(next.cell.key);
    counts.appliedSeconds = checkedSum([counts.appliedSeconds, receipt.seconds]);
    counts.deltaSeconds += receipt.deltaSeconds;
    if (!Number.isSafeInteger(counts.deltaSeconds)) fail();
    const nextSliceIds = new Set(next?.ref.sourceSlices.map(slice => slice.id) || []);
    if (old) for (const slice of old.ref.sourceSlices) {
      if (nextSliceIds.has(slice.id)) continue;
      const key = JSON.stringify([old.ref.sourceCompanyId, slice.id]);
      const remaining = after.segments.get(key);
      if (remaining && remaining.metadata === before.segments.get(key).metadata) fail();
    }
  }
  if (covered.size !== changes.size) fail();
  if (!review) for (const key of new Set([...before.cells.keys(), ...after.cells.keys()])) {
    const old = before.cells.get(key);
    const next = after.cells.get(key);
    const unchanged = (!old && !next?.fact && next?.hours === 0 && next.refs.length === 0) || (!next && !old?.fact && old?.hours === 0 && old.refs.length === 0) || (old && next && old.hours === next.hours && equal(old.refs, next.refs) && old.fact?.id === next.fact?.id);
    if (unchanged) continue;
    if (!changedCells.has(key)) fail();
    for (const cell of [old, next]) if (cell) {
      if (!Number.isFinite(cell.hours) || cell.hours < 0 || cell.refs.some(ref => ref?.source !== "time-tracker" || ref.sourceCompanyId !== scope.companyId || ref.sourceProjectId !== scope.projectId || ref.sourceTimezone !== scope.timezone) || round(cell.hours, 8) !== timeTrackerHoursFromSeconds(checkedSum(cell.refs.map(ref => ref.seconds)))) fail();
    }
    if (old?.fact && next?.fact && old.fact.id !== next.fact.id) fail();
  }
  const reviewedDelta = review?.validateTimeTrackerReviewDomain({ entry, beforeState, afterState, before, after, changedCells });
  if (!review) assertDomainMaterialization({ beforeState, afterState, before, after, changedCells });
  for (const [key, value] of Object.entries(counts)) if (entry.receiptSummary[key] !== value) fail();
  if (entry.receiptSummary.parity !== "verified") fail();
  const delta = deltaFromIndexes(beforeState, afterState, changes);
  const hours = reviewedDelta?.deltaHours ?? round(delta.deltaSeconds / 3600, 4);
  const amount = reviewedDelta?.deltaAmount ?? delta.deltaAmount;
  if (delta.deltaSeconds !== counts.deltaSeconds || entry.actualHours !== hours || entry.previewHours !== hours || entry.actualAccruedAmount !== amount || entry.previewAccruedAmount !== amount || entry.actualPaidAmount !== null || entry.previewPaidAmount !== null) fail();
  return { ...delta, deltaAmount: amount, ...(reviewedDelta ? { deltaHours: hours } : {}) };
};

module.exports = { validateTimeTrackerImportTransition, assertTimeTrackerFactsPreserved, getTimeTrackerImportDelta,
  timeTrackerReviewInternals: { fail, text, safe, round, equal, omit, keyFor, referenceEqual, checkedSum, indexState, differences, assignmentTotal } };
