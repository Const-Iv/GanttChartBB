import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { reconcileTimeTrackerImport, timeTrackerSourceRowId } = require('../../src/timeTrackerImport');
const { buildTimeTrackerReviewProof } = require('../../src/timeTrackerReviewProof');
const { validateTimeTrackerImportTransition } = require('../../src/timeTrackerImportValidation');
const DAY = '2026-11-10';
const clone = value => structuredClone(value);
const rawReport = (count = 3600, overrides = {}) => {
  const start = Date.parse(`${DAY}T10:00:00Z`) / 1000;
  return { source: 'time-tracker', companyId: 'company', companyTimezone: 'UTC', projectId: 'external', projectName: 'External', from: DAY, to: DAY, countedSeconds: count, complete: true, rows: count ? [{ projectId: 'external', projectName: 'External', memberId: 'member', memberName: 'Иван', memberEmail: 'ivan@example.org', taskId: 'external-task', taskName: 'Task', date: DAY, seconds: count, sources: [{ id: 'segment', sourceId: 'ledger', originalStartSec: start, originalEndSec: start + count, startSec: start, endSec: start + count, seconds: count, timeSource: 'tracked', platformOrigin: 'macos' }] }] : [], ...overrides };
};
const sourceId = timeTrackerSourceRowId({ companyId: 'company', projectId: 'external', memberId: 'member', taskId: 'external-task', date: DAY });
const base = () => ({ tasksData: [{ id: 'task', name: 'Task', work: 1, dependencies: [], status: 'todo', progress: 0, startDate: `${DAY}T12:00:00Z`, duration: 1, actualStart: null, actualFinish: null, assignedResources: ['resource'], groupId: 'group' }], resources: [{ id: 'resource', firstName: 'Иван', hourlyRate: 10, aliases: [] }], groups: [{ id: 'group', name: 'Group' }], resourceRates: [], resourceLoads: [], resourceCalendars: [], assignments: [{ taskId: 'task', resourceId: 'resource', units: 80, actualHours: 0 }], administrativeWorkloadFacts: [] });
const materialize = (before, count = 3600, overrides = {}) => {
  const result = reconcileTimeTrackerImport({ report: rawReport(count), assignments: before.assignments, administrativeWorkloadFacts: [], mappings: [{ groupId: '["member","external-task"]', include: true, resourceId: 'resource', targetTaskId: 'task' }], sourceHash: 'hash', batchId: 'batch', importedAt: '2026-11-11T00:00:00Z', taskIds: ['task'], resourceIds: ['resource'] });
  return { ...clone(before), assignments: result.assignments, ...overrides };
};
const proof = (beforeState, afterState, extra = {}, count = 3600) => buildTimeTrackerReviewProof({ report: rawReport(count), beforeState, afterState, includedSourceRowIds: [sourceId], cellDecisions: [], taskDecisions: [{ taskId: 'task', action: 'hours-only' }], ...extra });
const entryFor = result => ({ kind: 'time-tracker', rowReceipts: result.rowReceipts, receiptSummary: result.receiptSummary, actualHours: result.deltaHours, previewHours: result.deltaHours, actualAccruedAmount: result.deltaAmount, previewAccruedAmount: result.deltaAmount, actualPaidAmount: null, previewPaidAmount: null });
const rejected = action => assert.throws(action, error => error.code === 'IMPORT_RECEIPT_INVALID');
const choice = policy => ({ taskId: 'task', resourceId: 'resource', dateKey: DAY, policy });
const withForeign = (state, kind = 'manual') => {
  state.assignments[0].actualDaily = { [DAY]: 2 };
  state.assignments[0].actualHours = 2;
  state.assignments[0].actualProvenance = { [DAY]: kind === 'manual' ? [] : [{ source: 'time-doctor', sourceRowId: 'td-row', seconds: 7200, batchId: 'old' }] };
  return state;
};
const mixedAfter = (before, policy) => {
  const after = materialize(base());
  const own = after.assignments[0].actualProvenance[DAY];
  after.assignments[0].actualDaily[DAY] = policy === 'sum' ? 3 : 1;
  after.assignments[0].actualHours = policy === 'sum' ? 3 : 1;
  after.assignments[0].actualProvenance[DAY] = [...(policy === 'sum' ? before.assignments[0].actualProvenance[DAY] : []), ...own];
  return after;
};

describe('versioned Time Tracker review proof (isolated fixtures)', () => {
  it('adds, corrects, removes and repeats with exact own seconds and USD amount', () => {
    const before = base();
    const first = materialize(before);
    assert.equal(proof(before, first).deltaAmount, 10);
    const repeat = proof(first, clone(first));
    assert.equal(repeat.changed, false);
    assert.equal(repeat.deltaHours, 0);
    assert.equal(repeat.receiptSummary.duplicateRowCount, 1);
    const corrected = materialize(first, 7200);
    assert.equal(proof(first, corrected, {}, 7200).deltaHours, 1);
    const removed = materialize(corrected, 0);
    const removal = proof(corrected, removed, {}, 0);
    assert.equal(removal.deltaHours, -2);
    assert.equal(removal.receiptSummary.removedRowCount, 1);
    assert.equal(removal.deltaAmount, -20);
  });
  for (const kind of ['manual', 'td']) for (const policy of ['sum', 'replace']) it(`honours explicit ${policy} of ${kind} and accounts foreign difference`, () => {
    const before = withForeign(base(), kind);
    const after = mixedAfter(before, policy);
    const result = proof(before, after, { cellDecisions: [choice(policy)] });
    assert.equal(result.receiptSummary.deltaSeconds, 3600);
    assert.equal(result.receiptSummary.foreignDeltaHours, policy === 'sum' ? 0 : -2);
    assert.equal(result.deltaHours, policy === 'sum' ? 1 : -1);
    assert.equal(result.deltaAmount, policy === 'sum' ? 10 : -10);
    rejected(() => proof(before, after));
    const entry = entryFor(result);
    entry.receiptSummary.timeTrackerReview.cellDecisions[0].policy = policy === 'sum' ? 'replace' : 'sum';
    rejected(() => validateTimeTrackerImportTransition({ entry, beforeState: before, afterState: after }));
  });
  it('requires exact team membership, shares and retained personal facts', () => {
    const before=base();
    before.resources.push({...before.resources[0],id:'other'});
    before.assignments.push({taskId:'task',resourceId:'other',units:100,actualHours:1,actualDaily:{'2026-11-09':1}});
    before.tasksData[0].assignedResources.push('other');
    const next=materialize(before);
    next.assignments.forEach(row=>{row.units=50;});
    const extra={taskDecisions:[{taskId:'task',action:'hours-only',currentResourceIds:['resource','other']}]};
    assert.equal(proof(before,next,extra).deltaAmount,10);
    rejected(()=>proof(before,next));
    next.assignments[1].units=0;
    rejected(()=>proof(before,next,extra));
    extra.taskDecisions[0].currentResourceIds=['resource','resource'];
    rejected(()=>proof(before,next,extra));
  });
  it('prices other days affected by an approved dated rate and rejects an undeclared rate', () => {
    const before=base();
    before.assignments[0].actualDaily={'2026-11-09':2};
    before.assignments[0].actualHours=2;
    const after=materialize(before);
    after.resourceRates=[{id:'rate',resourceId:'resource',effectiveDate:'2026-11-08',hourlyRate:15}];
    const approved = {resourceDecisions:[{resourceId:'resource',rates:after.resourceRates}]};
    rejected(()=>proof(before,after,approved));
    after.resources[0].hourlyRate=15;
    const result=proof(before,after,{resourceDecisions:[{resourceId:'resource',rates:after.resourceRates}]});
    assert.equal(result.deltaAmount,25);
    rejected(()=>proof(before,after));
    after.resources[0].hourlyRate=16;
    rejected(()=>proof(before,after,approved));
  });
  it('never promotes future or superseded rates to the card', () => {
    const before = base();
    before.resourceRates = [{id:'current',resourceId:'resource',effectiveDate:'2020-01-01',hourlyRate:10}];
    for (const effectiveDate of ['2010-01-01','2099-01-01']) {
      const after = materialize(before);
      const rate = {id:'edit',resourceId:'resource',effectiveDate,hourlyRate:15};
      after.resourceRates = [...before.resourceRates,rate];
      const approved = {resourceDecisions:[{resourceId:'resource',rates:[rate]}]};
      assert.equal(proof(before,after,approved).deltaAmount,10);
      after.resources[0].hourlyRate = 15;
      rejected(()=>proof(before,after,approved));
    }
  });
  it('supports fractional manual residual and exact dated rates', () => {
    const before = withForeign(base());
    before.assignments[0].actualHours = before.assignments[0].actualDaily[DAY] = 0.12345678;
    before.resourceRates = [{ id: 'rate', resourceId: 'resource', effectiveDate: '2026-01-01', hourlyRate: 12 }];
    const after = mixedAfter(before, 'replace');
    after.resourceRates = clone(before.resourceRates);
    const result = proof(before, after, { cellDecisions: [choice('replace')] });
    assert.equal(result.receiptSummary.foreignDeltaHours, -0.12345678);
    assert.equal(result.deltaHours, 0.8765);
    assert.equal(result.deltaAmount, 10.52);
  });
  it('accepts a legacy sum of rounded days and still requires the exact new total', () => {
    const before = base();
    const oldDaily = { '2026-09-02': 0.48666667, '2026-09-03': 0.00027778 };
    const oldProvenance = Object.fromEntries(Object.keys(oldDaily).map((date, index) => [
      date, [{ source: 'time-doctor', sourceRowId: 'old-' + date, seconds: [1752, 1][index] }],
    ]));
    Object.assign(before.assignments[0], {
      actualHours: 0.48694445, actualDaily: oldDaily, actualProvenance: oldProvenance,
    });
    const after = materialize(base());
    const next = after.assignments[0];
    next.actualDaily = { ...oldDaily, ...next.actualDaily };
    next.actualProvenance = { ...oldProvenance, ...next.actualProvenance };
    next.actualHours = 1.48694444;

    const result = proof(before, after);
    assert.equal(result.receiptSummary.deltaSeconds, 3600);
    assert.equal(result.deltaAmount, 10);
    const inconsistentBefore = clone(before);
    inconsistentBefore.assignments[0].actualHours = 0.48694446;
    rejected(() => proof(inconsistentBefore, after));
    const misroundedAfter = clone(after);
    misroundedAfter.assignments[0].actualHours = 1.48694445;
    rejected(() => proof(before, misroundedAfter));
    const changedOldDay = clone(after);
    changedOldDay.assignments[0].actualDaily['2026-09-02'] += 0.00000001;
    rejected(() => proof(before, changedOldDay));
  });
  it('accounts explicit foreign replacement when own provenance is already identical', () => {
    const before = materialize(base());
    before.assignments[0].actualDaily[DAY] = before.assignments[0].actualHours = 3;
    const after = materialize(base());
    const result = proof(before, after, { cellDecisions: [choice('replace')] });
    assert.equal(result.receiptSummary.duplicateRowCount, 1);
    assert.equal(result.receiptSummary.deltaSeconds, 0);
    assert.equal(result.deltaHours, -2);
    assert.equal(result.changed, true);
  });
  it('permits lifecycle decisions and restricts hours-only dates and progress', () => {
    for (const action of ['mark-done', 'keep-done', 'reopen']) {
      const before = base();
      if (action !== 'mark-done') Object.assign(before.tasksData[0], { status: 'done', progress: 100 });
      const after = materialize(before);
      Object.assign(after.tasksData[0], action === 'reopen' ? { status: 'in-progress', progress: 50 } : { status: 'done', progress: 100 });
      assert.equal(proof(before, after, { taskDecisions: [{ taskId: 'task', action }] }).changed, true);
    }
    const before = base();
    const after = materialize(before);
    after.tasksData[0].duration = 2;
    rejected(() => proof(before, after));
    proof(before, after, { taskDecisions: [{ taskId: 'task', action: 'hours-only', adjustActualWindow: true }] });
    after.tasksData[0].progress = 20;
    rejected(() => proof(before, after, { taskDecisions: [{ taskId: 'task', action: 'hours-only', adjustActualWindow: true }] }));
    const legal = materialize(before);
    legal.tasksData[0].actualStart = `${DAY}T12:00:00Z`;
    proof(before, legal);
    legal.tasksData[0].actualStart = '2020-01-01T12:00:00Z';
    rejected(() => proof(before, legal));
  });
  it('preserves all assignments and their foreign hours during current-assignee changes', () => {
    const before = base();
    before.resources.push({ id: 'previous', hourlyRate: 20 });
    before.tasksData[0].assignedResources = ['previous'];
    before.assignments.push({ taskId: 'task', resourceId: 'previous', units: 100, actualHours: 2, actualDaily: { [DAY]: 2 } });
    const after = materialize(before);
    after.assignments[0].units = 100;
    after.assignments[1].units = 0;
    after.tasksData[0].assignedResources = ['resource'];
    const taskDecisions = [{ taskId: 'task', action: 'hours-only', currentResourceId: 'resource' }];
    proof(before, after, { taskDecisions });
    rejected(() => proof(before, after));
    after.assignments.pop();
    rejected(() => proof(before, after, { taskDecisions }));
  });
  it('permits units100 for genuinely used new assignments', () => {
    const before = base();
    before.assignments = [];
    const after = materialize(before);
    after.assignments[0].units = 100;
    proof(before, after);
    after.assignments[0].units = 0;
    rejected(() => proof(before, after));
  });
  it('permits only explicit nickname/alias updates', () => {
    const before = base();
    const after = materialize(before);
    after.resources[0].nickname = 'ivan';
    rejected(() => proof(before, after));
    proof(before, after, { resourceDecisions: [{ resourceId: 'resource' }] });
    after.resources[0].hourlyRate = 15;
    rejected(() => proof(before, after, { resourceDecisions: [{ resourceId: 'resource' }] }));
  });
  it('rejects forged receipts, summary, dates, slices and excluded row mutations', () => {
    const before = base();
    const after = materialize(before);
    const result = proof(before, after);
    for (const mutate of [e => e.rowReceipts[0].previousSeconds++, e => e.rowReceipts[0].deltaSeconds++, e => e.receiptSummary.deltaSeconds++, e => e.receiptSummary.sourceSeconds++, e => e.receiptSummary.foreignDeltaHours++, e => e.rowReceipts[0].status = 'excluded', e => e.receiptSummary.timeTrackerScope.timezone = 'Europe/Kirov']) {
      const entry = clone(entryFor(result));
      mutate(entry);
      rejected(() => validateTimeTrackerImportTransition({ entry, beforeState: before, afterState: after }));
    }
    rejected(() => proof(before, after, { includedSourceRowIds: [] }));
    const changed = clone(after);
    changed.assignments[0].actualProvenance[DAY][0].sourceSlices[0].seconds++;
    rejected(() => proof(before, changed));
  });
  for (const field of ['name', 'work', 'dependencies']) it(`rejects unrelated task ${field} and rate changes`, () => {
    const before = base();
    const after = materialize(before);
    after.tasksData[0][field] = field === 'dependencies' ? ['other'] : field === 'work' ? 9 : 'Renamed';
    rejected(() => proof(before, after, { taskDecisions: [{ taskId: 'task', action: 'mark-done', adjustActualWindow: true }] }));
  });
  it('rejects hidden cells and foreign Time Tracker mutation even under replace', () => {
    const ownBefore = base();
    const foreign = materialize(base());
    const ref = foreign.assignments[0].actualProvenance[DAY][0];
    ref.sourceCompanyId = 'foreign';
    ref.sourceSlices[0].id = 'foreign-segment';
    ref.sourceRowId = timeTrackerSourceRowId({ companyId: 'foreign', projectId: 'external', memberId: 'member', taskId: 'external-task', date: DAY });
    ownBefore.assignments = foreign.assignments;
    const after = mixedAfter(ownBefore, 'replace');
    rejected(() => proof(ownBefore, after, { cellDecisions: [choice('replace')] }));
    const plain = base();
    const hidden = materialize(plain);
    hidden.assignments[0].actualDaily['2026-11-09'] = 5;
    hidden.assignments[0].actualHours += 5;
    rejected(() => proof(plain, hidden));
  });
  it('rejects an out-of-period own row removal', () => {
    const before = materialize(base());
    const after = clone(before);
    after.assignments[0] = { taskId: 'task', resourceId: 'resource', units: 80, actualHours: 0 };
    rejected(() => proof(before, after, { report: rawReport(0, { from: '2026-11-11', to: '2026-11-11' }), includedSourceRowIds: [] }));
  });
  for (const foreignScope of ['company', 'project', 'timezone']) it(`preserves other ${foreignScope} TT facts under sum and blocks replace deletion`, () => {
    const before = materialize(base());
    const ref = before.assignments[0].actualProvenance[DAY][0];
    if (foreignScope === 'company') ref.sourceCompanyId = 'other-company';
    if (foreignScope === 'project') ref.sourceProjectId = 'other-project';
    if (foreignScope === 'timezone') ref.sourceTimezone = 'Europe/Kirov';
    ref.sourceMemberId = 'other-member';
    ref.sourceSlices[0].id = 'foreign-segment';
    ref.sourceRowId = timeTrackerSourceRowId({ companyId: ref.sourceCompanyId, projectId: ref.sourceProjectId, memberId: ref.sourceMemberId, taskId: ref.sourceTaskId, date: DAY });
    const after = materialize(base());
    after.assignments[0].actualDaily[DAY] = after.assignments[0].actualHours = 2;
    after.assignments[0].actualProvenance[DAY].unshift(clone(ref));
    proof(before, after, { cellDecisions: [choice('sum')] });
    after.assignments[0].actualProvenance[DAY].shift();
    after.assignments[0].actualDaily[DAY] = after.assignments[0].actualHours = 1;
    rejected(() => proof(before, after, { cellDecisions: [choice('replace')] }));
  });
  it('keeps excluded own rows byte-for-byte while a changed report is pending', () => {
    const before = materialize(base());
    const result = proof(before, clone(before), { includedSourceRowIds: [], taskDecisions: [] }, 7200);
    assert.equal(result.changed, false);
    assert.equal(result.receiptSummary.excludedRowCount, 1);
    const mutated = materialize(before, 7200);
    rejected(() => proof(before, mutated, { includedSourceRowIds: [], taskDecisions: [] }, 7200));
  });
  it('requires explicit version for all relaxed rules', () => {
    const before = withForeign(base());
    const after = mixedAfter(before, 'sum');
    const entry = entryFor(proof(before, after, { cellDecisions: [choice('sum')] }));
    delete entry.receiptSummary.timeTrackerReview;
    rejected(() => validateTimeTrackerImportTransition({ entry, beforeState: before, afterState: after }));
  });
  for (const kind of ['manual', 'td']) it(`withdraws or reduces only own TT from mixed ${kind} without a foreign policy`, () => {
    const before = mixedAfter(withForeign(base(), kind), 'sum');
    const foreignRefs = before.assignments[0].actualProvenance[DAY].filter(ref => ref.source !== 'time-tracker');
    const removed = clone(before);
    removed.assignments[0].actualHours = removed.assignments[0].actualDaily[DAY] = 2;
    removed.assignments[0].actualProvenance[DAY] = clone(foreignRefs);
    const result = proof(before, removed, {}, 0);
    assert.equal(result.deltaHours, -1);
    assert.equal(result.receiptSummary.foreignDeltaHours, 0);
    assert.deepEqual(removed.assignments[0].actualProvenance[DAY], foreignRefs);
    const reduced = clone(before);
    reduced.assignments[0].actualHours = reduced.assignments[0].actualDaily[DAY] = 2.5;
    reduced.assignments[0].actualProvenance[DAY] = [...clone(foreignRefs), ...materialize(base(), 1800).assignments[0].actualProvenance[DAY]];
    assert.equal(proof(before, reduced, {}, 1800).deltaHours, -0.5);
    const forged = clone(removed);
    forged.assignments[0].actualHours = forged.assignments[0].actualDaily[DAY] = 1;
    rejected(() => proof(before, forged, {}, 0));
  });
  for (const mixedTarget of [false, true]) it(`moves own TT out of a mixed cell with ${mixedTarget ? 'explicit mixed' : 'empty'} target policy`, () => {
    const before = mixedAfter(withForeign(base(), 'td'), 'sum');
    before.tasksData.push({ ...clone(before.tasksData[0]), id: 'destination', name: 'Destination' });
    before.assignments.push({ taskId: 'destination', resourceId: 'resource', units: 100, actualHours: mixedTarget ? 4 : 0, ...(mixedTarget ? { actualDaily: { [DAY]: 4 } } : {}) });
    const after = clone(before);
    const own = after.assignments[0].actualProvenance[DAY].find(ref => ref.source === 'time-tracker');
    after.assignments[0].actualProvenance[DAY] = after.assignments[0].actualProvenance[DAY].filter(ref => ref.source !== 'time-tracker');
    after.assignments[0].actualHours = after.assignments[0].actualDaily[DAY] = 2;
    after.assignments[1].actualHours = mixedTarget ? 5 : 1;
    after.assignments[1].actualDaily = { [DAY]: mixedTarget ? 5 : 1 };
    after.assignments[1].actualProvenance = { [DAY]: [own] };
    if (mixedTarget) rejected(() => proof(before, after));
    const result = proof(before, after, { cellDecisions: mixedTarget ? [{ ...choice('sum'), taskId: 'destination' }] : [] });
    assert.equal(result.deltaHours, 0);
    assert.equal(result.deltaAmount, 0);
    assert.equal(result.receiptSummary.foreignDeltaHours, 0);
    assert.deepEqual(after.assignments[0].actualProvenance[DAY], before.assignments[0].actualProvenance[DAY].filter(ref => ref.source !== 'time-tracker'));
  });
});
