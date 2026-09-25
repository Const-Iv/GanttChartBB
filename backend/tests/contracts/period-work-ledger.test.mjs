import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildPeriodWorkLedger, reconcilePeriodWork } = require('../../src/lib/periodWorkLedger');
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require('../../src/periodPlans');
const calendar = { getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys };
const { captureTaskPlanningHistory } = require("../../src/lib/taskPlanningHistory");
const request = { freezeMode: 'status', freezeBoundary: '2026-09-02' };
const source = () => ({
  tasksData: [{ id: 'task', name: 'Work', work: 33.7, status: 'todo', duration: 1,
    startDate: '2026-09-02T00:00:00.000Z', dependencies: [],
    plannedDailyHours: { '2026-06-01': 1.7, '2026-06-02': 32 } }],
  resources: [{ id: 'resource' }],
  assignments: [{ taskId: 'task', resourceId: 'resource', units: 40, actualHours: 0 }],
});

test('server reconstructs the ledger from serialized source and preserves overflow evidence', () => {
  const snapshot = source();
  const before = JSON.stringify(snapshot);
  const ledger = buildPeriodWorkLedger({ snapshot, request, ...calendar });
  assert.equal(ledger.consistent, true);
  assert.equal(ledger.entries[0].remainingHours, 33.7);
  assert.equal(ledger.entries[0].overflowHours, 0);
  assert.equal(ledger.entries[0].accountedHours, 33.7);
  assert.deepEqual(ledger.entries[0].derivedDailyHours, { '2026-09-02': 33.7 });
  assert.equal(JSON.stringify(snapshot), before);
});

test('server rejects a changed volume or assignment independently of client evidence', () => {
  const original = source();
  const candidate = structuredClone(original);
  candidate.tasksData[0].plannedDailyHours = { '2026-09-02': 33.7 };
  assert.equal(reconcilePeriodWork({ source: original, candidate, request, ...calendar }).consistent, true);
  candidate.assignments[0].units = 100;
  candidate.tasksData[0].plannedDailyHours['2026-09-02'] = 1.7;
  const result = reconcilePeriodWork({ source: original, candidate, request, ...calendar });
  assert.equal(result.consistent, false);
  assert.deepEqual(result.violations.map((item) => item.code).sort(), ['assignment_changed', 'remaining_hours_changed']);
});

test('serialized dates retain sparse profiles and historical manual weekends', () => {
  const original = source();
  original.tasksData[0] = { id: 'task', name: 'Work', work: 24, remainingHours: 8, status: 'in-progress', duration: 3,
    startDate: '2026-09-04T00:00:00.000Z',
    plannedDailyHours: { '2026-09-04': 4, '2026-09-05': 4, '2026-09-07': 8, '2026-09-08': 8 } };
  const candidate = structuredClone(original);
  candidate.tasksData[0] = { ...candidate.tasksData[0], startDate: '2026-09-09T00:00:00.000Z', duration: 1,
    planningHistory: captureTaskPlanningHistory(original.tasksData[0], '2026-09-08'),
    plannedDailyHours: { '2026-09-09': 8 } };
  const result = reconcilePeriodWork({ source: original, candidate,
    request: { freezeMode: 'boundary', freezeBoundary: '2026-09-08' }, ...calendar });
  assert.deepEqual(result.violations, []);
});
