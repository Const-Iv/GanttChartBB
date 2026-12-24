// Versioned proof for the existing import wizard's explicit decisions.
const { collectTimeTrackerGroups, timeTrackerSourceRowId, createTimeTrackerRefValidator, timeTrackerHoursFromSeconds } = require("./timeTrackerImport");
const { createPeriodRateResolver } = require("./lib/periodPricing");
const { changedActiveRates } = require("./lib/resourceRateNormalization");
const { isProjectDateKey, formatProjectDateKey } = require("./lib/projectTimeZone");
const { validateTimeTrackerImportTransition, timeTrackerReviewInternals: h } = require("./timeTrackerImportValidation");
const { fail, text, round, equal, omit, keyFor, referenceEqual, checkedSum, indexState, differences, assignmentTotal } = h;
const location = cell => ({ taskId: cell.taskId, resourceId: cell.resourceId, dateKey: cell.dateKey, ...(cell.category ? { category: cell.category } : {}) });
const inScope = (entry, scope) => entry.ref.sourceCompanyId === scope.companyId && entry.ref.sourceProjectId === scope.projectId && entry.ref.sourceTimezone === scope.timezone && entry.date >= scope.from && entry.date <= scope.to;
const index = (rows, key = "id") => {
  if (!Array.isArray(rows || [])) fail();
  const result = new Map();
  for (const row of rows || []) { if (!row || !text(row[key]) || result.has(row[key])) fail(); result.set(row[key], row); }
  return result;
};
const decisions = (review, before, after) => {
  if (!equal(Object.keys(review).sort(), ["cellDecisions", "resourceDecisions", "taskDecisions", "version"]) || review.version !== 1 || ![review.cellDecisions, review.taskDecisions, review.resourceDecisions].every(Array.isArray)) fail();
  const cells = new Map();
  for (const choice of review.cellDecisions) {
    if (!choice || (choice.taskId !== null && !text(choice.taskId)) || !text(choice.resourceId) || !isProjectDateKey(choice.dateKey) || !["sum", "replace"].includes(choice.policy) || (choice.taskId === null ? !["daily", "weekly", "other"].includes(choice.category) : choice.category !== undefined) || !equal(omit(choice, ["policy"]), location(choice))) fail();
    const key = keyFor(choice);
    if (cells.has(key) || (!before.cells.has(key) && !after.cells.has(key))) fail();
    cells.set(key, choice);
  }
  const tasks = index(review.taskDecisions, "taskId");
  for (const choice of tasks.values()) {
    const team = choice.currentResourceIds;
    if (team !== undefined && (choice.currentResourceId !== undefined || !Array.isArray(team) || !team.length ||
        team.length > 100 || !team.every(text) || new Set(team).size !== team.length)) fail();
    if (!["hours-only", "mark-done", "reopen", "keep-done"].includes(choice.action) || (choice.currentResourceId !== undefined && !text(choice.currentResourceId)) || (choice.adjustActualWindow !== undefined && typeof choice.adjustActualWindow !== "boolean") || Object.keys(choice).some(key => !["taskId", "action", "currentResourceId", "currentResourceIds", "adjustActualWindow"].includes(key))) fail();
  }
  const resources = index(review.resourceDecisions, "resourceId");
  for (const choice of resources.values()) {
    if (Object.keys(choice).some(key => !["resourceId", "rates"].includes(key))) fail();
    if (choice.rates !== undefined && (!Array.isArray(choice.rates) || !choice.rates.length)) fail();
  }
  return { cells, tasks, resources };
};

const validateTimeTrackerReviewDomain = ({ entry, beforeState, afterState, before, after, changedCells }) => {
  const review = entry.receiptSummary.timeTrackerReview;
  const choices = decisions(review, before, after);
  const scope = entry.receiptSummary.timeTrackerScope;
  const touchedTasks = new Set();
  const touchedResources = new Set();
  const includedCells = new Set();
  for (const receipt of entry.rowReceipts) if (["applied", "duplicate"].includes(receipt.status)) {
    const old = before.refs.get(receipt.sourceRowId);
    const next = after.refs.get(receipt.sourceRowId);
    for (const item of [old, next]) if (item) {
      if (!inScope(item, scope)) fail();
      includedCells.add(item.cell.key);
      touchedResources.add(item.cell.resourceId);
      if (item.cell.taskId !== null) touchedTasks.add(item.cell.taskId);
    }
  }
  const rateBefore = createPeriodRateResolver(beforeState);
  const rateAfter = createPeriodRateResolver(afterState);
  let totalHours = 0;
  let foreignDeltaHours = 0;
  let deltaAmount = 0;
  const changed = new Set(changedCells);
  const stats = cell => {
    if (!cell) return { ownSeconds: 0, foreignTT: [], foreignRefs: [], rest: 0 };
    if (!Number.isFinite(cell.hours) || cell.hours < 0) fail();
    const own = cell.refs.filter(ref => ref.source === "time-tracker" && inScope({ ref, date: cell.dateKey }, scope));
    const foreignTT = cell.refs.filter(ref => ref.source === "time-tracker" && !own.includes(ref));
    const foreignRefs = cell.refs.filter(ref => ref.source !== "time-tracker");
    const ownSeconds = checkedSum(own.map(ref => ref.seconds));
    const ttSeconds = checkedSum([...own, ...foreignTT].map(ref => ref.seconds));
    const rest = round(cell.hours - timeTrackerHoursFromSeconds(ttSeconds), 8);
    if (rest < -1e-8) fail();
    return { ownSeconds, foreignTT, foreignRefs, rest };
  };
  for (const [key] of choices.cells) if (!includedCells.has(key)) fail();
  for (const key of new Set([...before.cells.keys(), ...after.cells.keys()])) {
    const old = before.cells.get(key);
    const next = after.cells.get(key);
    if (old?.fact && next?.fact && !equal(omit(old.fact, ["hours", "provenance"]), omit(next.fact, ["hours", "provenance"]))) fail();
    const unchanged = (old && next && old.hours === next.hours && equal(old.refs, next.refs) && old.fact?.id === next.fact?.id)
      || (!old && !next?.fact && next?.hours === 0 && !next.refs.length)
      || (!next && !old?.fact && old?.hours === 0 && !old.refs.length);
    if (unchanged) {
      if (old?.hours && choices.resources.get(old.resourceId)?.rates) {
        const from = rateBefore(old.resourceId, old.dateKey);
        const to = rateAfter(old.resourceId, old.dateKey);
        if (to === null) fail();
        deltaAmount += (to - (from ?? 0)) * old.hours;
      }
      continue;
    }
    const choice = choices.cells.get(key);
    if (!changedCells.has(key) && !(choice?.policy === "replace" && includedCells.has(key))) fail();
    const previous = stats(old);
    const current = stats(next);
    if (!equal(previous.foreignTT, current.foreignTT)) fail();
    const mixed = previous.foreignRefs.length > 0 || Math.abs(previous.rest) > 1e-8 || previous.foreignTT.length > 0;
    const incomingOwn = (next?.refs || []).some(ref => {
      if (ref.source !== "time-tracker" || !inScope({ ref, date: next.dateKey }, scope)) return false;
      const previousEntry = before.refs.get(ref.sourceRowId);
      return !previousEntry || previousEntry.cell.key !== key || ref.seconds > previousEntry.ref.seconds;
    });
    // Withdrawing own source seconds needs no foreign policy when foreign data stays identical.
    if (mixed && incomingOwn && !choice) fail();
    if (choice?.policy === "replace") {
      if (previous.foreignRefs.some(ref => !["time-doctor", "manual"].includes(ref.source)) || current.foreignRefs.length || Math.abs(current.rest) > 1e-8) fail();
    } else if (!equal(previous.foreignRefs, current.foreignRefs) || previous.rest !== current.rest) fail();
    const ownDelta = (current.ownSeconds - previous.ownSeconds) / 3600;
    const foreignDelta = current.rest - previous.rest;
    const delta = ownDelta + foreignDelta;
    totalHours += delta;
    foreignDeltaHours += foreignDelta;
    // Price exact own seconds, avoiding the eight-decimal display rounding.
    for (const [cell, statsForCell, sign, resolver] of [[old, previous, -1, rateBefore], [next, current, 1, rateAfter]]) {
      if (!cell || (!statsForCell.ownSeconds && !statsForCell.rest)) continue;
      const rate = resolver(cell.resourceId, cell.dateKey);
      if (rate === null && !(sign < 0 && choices.resources.get(cell.resourceId)?.rates)) fail();
      if (statsForCell.foreignTT.length && sign === 1) {
        deltaAmount += checkedSum(statsForCell.foreignTT.map(ref => ref.seconds)) / 3600 * (rate - (rateBefore(cell.resourceId, cell.dateKey) ?? 0));
      }
      deltaAmount += sign * (statsForCell.ownSeconds / 3600 + statsForCell.rest) * rate;
    }
    changed.add(key);
  }
  if (!Number.isFinite(totalHours) || !Number.isFinite(deltaAmount) || entry.receiptSummary.foreignDeltaHours !== round(foreignDeltaHours, 8)) fail();
  const oldResources = index(beforeState.resources);
  const newResources = index(afterState.resources);
  const activeChanges = changedActiveRates(beforeState.resourceRates, afterState.resourceRates);
  for (const [id, resource] of oldResources) {
    const next = newResources.get(id);
    const fields = choices.resources.has(id) && touchedResources.has(id) ? ["nickname", "aliases"] : [];
    const active = activeChanges.get(id);
    if (active && choices.resources.get(id)?.rates?.some(rate => equal(rate, active))) {
      if (next?.hourlyRate !== active.hourlyRate) fail();
      fields.push("hourlyRate");
    }
    if (!next || !equal(omit(resource, fields), omit(next, fields))) fail();
  }
  for (const id of choices.resources.keys()) if (!oldResources.has(id) || !touchedResources.has(id)) fail();
  const usedResources = new Set(Array.from(after.refs.values()).map(item => item.cell.resourceId));
  const usedTasks = new Map();
  for (const item of after.refs.values()) if (item.cell.taskId !== null) {
    if (!usedTasks.has(item.cell.taskId)) usedTasks.set(item.cell.taskId, new Set());
    usedTasks.get(item.cell.taskId).add(item.cell.resourceId);
  }
  for (const id of newResources.keys()) if (!oldResources.has(id) && !usedResources.has(id)) fail();
  for (const [section, key] of [["resourceRates", "id"], ["resourceLoads", "id"], ["resourceCalendars", "resourceId"]]) {
    const oldRows = index(beforeState[section], key);
    const newRows = index(afterState[section], key);
    const approvedRates = new Map();
    if (section === "resourceRates") for (const choice of choices.resources.values()) {
      for (const rate of choice.rates || []) {
        if (!rate || approvedRates.has(rate.id) || rate.resourceId !== choice.resourceId ||
            !Number.isFinite(rate.hourlyRate) || rate.hourlyRate < 0 || !equal(rate, newRows.get(rate.id)) ||
            (oldRows.has(rate.id) && !equal(omit(oldRows.get(rate.id), ["hourlyRate"]), omit(rate, ["hourlyRate"])))) fail();
        approvedRates.set(rate.id, rate);
      }
    }
    for (const [id, row] of oldRows) if (!approvedRates.has(id) && !equal(row, newRows.get(id))) fail();
    for (const [id, row] of newRows) if (!oldRows.has(id) && !approvedRates.has(id) && (oldResources.has(row.resourceId) || !newResources.has(row.resourceId) || !usedResources.has(row.resourceId))) fail();
  }
  const oldTasks = index(beforeState.tasksData);
  const newTasks = index(afterState.tasksData);
  const dateFields = ["actualStart", "actualFinish", "startDate", "duration", "breakDates", "manualWorkingDates", "segments"];
  for (const [id, task] of oldTasks) {
    const next = newTasks.get(id);
    const choice = choices.tasks.get(id);
    if (!next) fail();
    const allowed = choice && touchedTasks.has(id) ? ["status", "assignedResources", "actualStart", "actualFinish", ...(choice.adjustActualWindow || choice.action !== "hours-only" ? dateFields : []), ...(choice.action !== "hours-only" ? ["progress"] : [])] : [];
    if (!equal(omit(task, allowed), omit(next, allowed))) fail();
    if (!choice) continue;
    if (!touchedTasks.has(id)) fail();
    if (choice.action === "hours-only" && task.status !== next.status && !(task.status === "todo" && next.status === "in-progress")) fail();
    if (choice.action === "hours-only" && !choice.adjustActualWindow) {
      const actualDates = [...new Set([...after.assignments.values()].filter(assignment => assignment.taskId === id)
        .flatMap(assignment => Object.entries(assignment.actualDaily || {}).filter(([, hours]) => hours > 0).map(([date]) => date)))].sort();
      for (const [field, expected] of [["actualStart", actualDates[0]], ["actualFinish", actualDates.at(-1)]]) {
        if (equal(task[field], next[field])) continue;
        const actual = next[field] == null ? undefined : isProjectDateKey(next[field]) ? next[field] : formatProjectDateKey(next[field]);
        if (actual !== expected) fail();
      }
    }
    if (choice.action === "mark-done" && (next.status !== "done" || next.progress !== 100)) fail();
    if (choice.action === "reopen" && (task.status !== "done" || next.status === "done" || !(next.progress >= 0 && next.progress < 100))) fail();
    if (choice.action === "keep-done" && (task.status !== "done" || next.status !== "done" || next.progress !== task.progress)) fail();
    const assigned = next.assignedResources || [];
    if (!Array.isArray(assigned) || new Set(assigned).size !== assigned.length || assigned.some(resource => !newResources.has(resource) || (!(task.assignedResources || []).includes(resource) && !usedTasks.get(id)?.has(resource)))) fail();
    if (choice.currentResourceIds) {
      if (!equal(assigned, choice.currentResourceIds)) fail();
      for (const resource of assigned) if (!after.assignments.has(JSON.stringify([id, resource]))) fail();
    } else if (choice.currentResourceId) {
      if (!equal(assigned, [choice.currentResourceId]) || !newResources.has(choice.currentResourceId)) fail();
    } else if ((task.assignedResources || []).some(resource => !assigned.includes(resource))) fail();
  }
  for (const id of choices.tasks.keys()) if (!newTasks.has(id) || !touchedTasks.has(id)) fail();
  const newTaskGroups = new Set();
  for (const [id, task] of newTasks) {
    if (usedTasks.has(id) && (task.isParent || [...usedTasks.get(id)].some(resource => !newResources.has(resource)))) fail();
    if (!oldTasks.has(id)) {
      if (task.isParent || !usedTasks.has(id) || (task.assignedResources || []).some(resource => !usedTasks.get(id).has(resource))) fail();
      newTaskGroups.add(task.groupId);
    }
  }
  if ([...usedTasks.keys()].some(id => !newTasks.has(id)) || [...usedResources].some(id => !newResources.has(id))) fail();
  const oldGroups = index(beforeState.groups);
  const newGroups = index(afterState.groups);
  for (const [id, group] of oldGroups) if (!equal(group, newGroups.get(id))) fail();
  for (const id of newGroups.keys()) if (!oldGroups.has(id) && !newTaskGroups.has(id)) fail();
  for (const group of newTaskGroups) if (!newGroups.has(group)) fail();
  for (const section of ["roles", "taskTypes", "workNorms", "epicTemplates", "administrativeWorkloadNorms", "resourcePayments", "serviceExpenses", "reportingPeriods"]) if (!equal(beforeState[section] || [], afterState[section] || [])) fail();
  const plannedUnits = (choice, resourceId) => {
    const team = choice?.currentResourceIds;
    if (!team) return choice?.currentResourceId === resourceId ? 100 : 0;
    const pos = team.indexOf(resourceId);
    return pos < 0 ? 0 : Math.floor(100 / team.length) + Number(pos < 100 % team.length);
  };
  const affectedAssignments = new Set([...changed].map(key => before.cells.get(key) || after.cells.get(key)).filter(cell => cell.taskId !== null).map(cell => JSON.stringify([cell.taskId, cell.resourceId])));
  for (const [key, assignment] of before.assignments) {
    const next = after.assignments.get(key);
    const choice = choices.tasks.get(assignment.taskId);
    if (choice?.currentResourceIds && next?.units !== plannedUnits(choice, assignment.resourceId)) fail();
    const unitsChanged = next && next.units !== assignment.units;
    if (!next || !equal(omit(assignment, ["actualHours", "actualDaily", "actualProvenance", ...((choice?.currentResourceId || choice?.currentResourceIds) ? ["units"] : [])]), omit(next, ["actualHours", "actualDaily", "actualProvenance", ...((choice?.currentResourceId || choice?.currentResourceIds) ? ["units"] : [])]))) fail();
    if (unitsChanged && (!touchedTasks.has(assignment.taskId) || next.units !== plannedUnits(choice, assignment.resourceId))) fail();
    if (affectedAssignments.has(key)) {
      const previousHours = round(assignment.actualHours, 8);
      // Older imports stored the sum of the individually rounded daily entries.
      const previousDailySum = round(Object.values(assignment.actualDaily || {}).reduce((sum, hours) => sum + hours, 0), 8);
      if ((previousHours !== assignmentTotal(assignment) && previousHours !== previousDailySum) || round(next.actualHours, 8) !== assignmentTotal(next)) fail();
    } else if (!equal(omit(assignment, ["units"]), omit(next, ["units"]))) fail();
  }
  for (const [key, assignment] of after.assignments) if (!before.assignments.has(key)) {
    const choice = choices.tasks.get(assignment.taskId);
    const current = plannedUnits(choice, assignment.resourceId) > 0;
    if (assignment.units !== (choice?.currentResourceIds ? plannedUnits(choice, assignment.resourceId) : 100) || (!usedTasks.get(assignment.taskId)?.has(assignment.resourceId) && !current) || round(assignment.actualHours, 8) !== assignmentTotal(assignment)) fail();
  }
  return { deltaHours: round(totalHours, 4), deltaAmount: round(deltaAmount, 2), foreignDeltaHours: round(foreignDeltaHours, 8) };
};

const buildTimeTrackerReviewProof = ({ report, beforeState, afterState, includedSourceRowIds, cellDecisions, taskDecisions, resourceDecisions = [] }) => {
  // This reuses full-report schema, slice, canonical ID and control-total checks.
  collectTimeTrackerGroups({ report, assignments: [], administrativeWorkloadFacts: [] });
  const before = indexState(beforeState);
  const after = indexState(afterState);
  const changes = differences(before, after);
  const scope = { companyId: report.companyId, projectId: report.projectId, from: report.from, to: report.to, timezone: report.companyTimezone };
  if (!Array.isArray(includedSourceRowIds) || includedSourceRowIds.some(id => !text(id)) || new Set(includedSourceRowIds).size !== includedSourceRowIds.length) fail();
  const included = new Set(includedSourceRowIds);
  const incoming = new Map(report.rows.map(row => [timeTrackerSourceRowId({ companyId: report.companyId, projectId: report.projectId, memberId: row.memberId, taskId: row.taskId, date: row.date }), row]));
  const rows = new Set([...incoming.keys(), ...[...before.refs].filter(([, item]) => inScope(item, scope)).map(([id]) => id)]);
  if ([...included].some(id => !rows.has(id))) fail();
  const validator = createTimeTrackerRefValidator();
  const rowReceipts = [...rows].map((id, i) => {
    const row = incoming.get(id);
    const old = before.refs.get(id);
    const next = after.refs.get(id);
    const seconds = row?.seconds || 0;
    const isIncluded = included.has(id);
    if (!isIncluded && changes.has(id)) fail();
    if (isIncluded) {
      if (seconds && (!next || !inScope(next, scope) || next.ref.seconds !== seconds || !equal([...validator.slices(next.ref, next.date).slices].sort(), [...validator.slices({ ...next.ref, sourceSlices: row.sources }, row.date).slices].sort()))) fail();
      if (!seconds && next) fail();
    }
    const status = !isIncluded ? "excluded" : changes.has(id) ? "applied" : "duplicate";
    if (status === "duplicate" && (!old || !next || !referenceEqual(old, next))) fail();
    const target = next || old;
    return { sourceRowId: id, rowNumber: i + 1, taskId: target?.cell.taskId ?? null, resourceId: target?.cell.resourceId ?? null, dateKey: row?.date || old.date, seconds, previousSeconds: old?.ref.seconds || 0, deltaSeconds: status === "applied" ? seconds - (old?.ref.seconds || 0) : 0, status, operation: status !== "applied" ? "skip" : !seconds ? "remove" : old ? "replace" : "append", ...(old ? { previous: location(old.cell) } : {}) };
  });
  const receiptSummary = { sourceRowCount: rowReceipts.length, appliedRowCount: 0, duplicateRowCount: 0, excludedRowCount: 0, blockedRowCount: 0, conflictRowCount: 0, removedRowCount: 0, sourceSeconds: report.countedSeconds, appliedSeconds: 0, deltaSeconds: 0, parity: "verified", timeTrackerScope: scope, timeTrackerReview: { version: 1, cellDecisions, taskDecisions, resourceDecisions }, foreignDeltaHours: 0 };
  for (const receipt of rowReceipts) {
    receiptSummary[`${receipt.status}RowCount`]++;
    if (receipt.status === "applied") {
      receiptSummary.appliedSeconds = checkedSum([receiptSummary.appliedSeconds, receipt.seconds]);
      receiptSummary.deltaSeconds += receipt.deltaSeconds;
      if (!Number.isSafeInteger(receiptSummary.deltaSeconds)) fail();
      if (receipt.operation === "remove") receiptSummary.removedRowCount++;
    }
  }
  const changedCells = new Set();
  for (const { old, next } of changes.values()) for (const item of [old, next]) if (item) changedCells.add(item.cell.key);
  // Derive the foreign component before the guard checks its independently stored value.
  for (const choice of cellDecisions || []) if (choice.policy === "replace") {
    const key = keyFor(choice);
    const residual = cell => cell ? round(cell.hours - timeTrackerHoursFromSeconds(checkedSum(cell.refs.filter(ref => ref.source === "time-tracker").map(ref => ref.seconds))), 8) : 0;
    receiptSummary.foreignDeltaHours = round(receiptSummary.foreignDeltaHours + residual(after.cells.get(key)) - residual(before.cells.get(key)), 8);
  }
  const entry = { kind: "time-tracker", rowReceipts, receiptSummary };
  const delta = validateTimeTrackerReviewDomain({ entry, beforeState, afterState, before, after, changedCells });
  Object.assign(entry, { actualHours: delta.deltaHours, previewHours: delta.deltaHours, actualAccruedAmount: delta.deltaAmount, previewAccruedAmount: delta.deltaAmount, actualPaidAmount: null, previewPaidAmount: null });
  validateTimeTrackerImportTransition({ entry, beforeState, afterState });
  return { rowReceipts, receiptSummary, deltaHours: delta.deltaHours, deltaAmount: delta.deltaAmount, changed: !equal(beforeState, afterState) };
};

module.exports = { buildTimeTrackerReviewProof, validateTimeTrackerReviewDomain };
